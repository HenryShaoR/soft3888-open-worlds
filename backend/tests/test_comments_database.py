"""Integration coverage against an isolated PostgreSQL schema.

Run with make test (or make test-backend), which provisions PostgreSQL and sets
OPENWORLD_TEST_DATABASE_URL automatically. The application database is never used.
"""
import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
import sys
import unittest
import uuid
from contextlib import contextmanager
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

import psycopg
from psycopg.rows import dict_row
from psycopg import sql

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from test_comments import comments, FakeRequest


DATABASE_DIR = Path(__file__).resolve().parents[1] / "database"

class CommentsDatabaseTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        if not os.getenv("OPENWORLD_TEST_DATABASE_URL"):
            raise RuntimeError("Run make test or make test-backend to provision the test database automatically")

    def setUp(self):
        self.conn = psycopg.connect(os.environ["OPENWORLD_TEST_DATABASE_URL"], row_factory=dict_row)
        self.schema = "test_comments_" + uuid.uuid4().hex
        self.conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
        schema_sql = (DATABASE_DIR / "schema.sql").read_text()
        self.conn.execute(schema_sql)
        # Fresh-install definitions remain safe to reapply.
        self.conn.execute(schema_sql)
        self.owner, self.author, self.other = [self.conn.execute(
            "INSERT INTO users (username, email, password) VALUES (%s, %s, 'test') RETURNING user_id",
            (name, name + "@example.com"),
        ).fetchone()["user_id"] for name in ("owner", "author", "other")]
        self.world = self.conn.execute("INSERT INTO worlds (creator_id) VALUES (%s) RETURNING world_id", (self.owner,)).fetchone()["world_id"]
        version = self.conn.execute("INSERT INTO versions (world_id, version_name) VALUES (%s, 'v1') RETURNING version", (self.world,)).fetchone()["version"]
        self.conn.execute("INSERT INTO worlds_blobs (world_id, version, name, description, genre, is_private) VALUES (%s, %s, 'Test', '', 'Fantasy', FALSE)", (self.world, version))
        self.conn.commit()
        self.db_patch = patch.object(comments.database, "get_db", self.get_db)
        self.cache_patch = patch.object(comments, "delete_cache_pattern")
        self.db_patch.start()
        self.cache_patch.start()

    @contextmanager
    def get_db(self):
        try:
            yield self.conn
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    def tearDown(self):
        self.db_patch.stop()
        self.cache_patch.stop()
        self.conn.rollback()
        self.conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema)))
        self.conn.commit()
        self.conn.close()

    def apply_migration(self, name):
        self.conn.execute((DATABASE_DIR / "migrations" / name).read_text())
        self.conn.commit()

    def concurrent_toggles(self, comment_id, users):
        ready = Barrier(len(users))

        @contextmanager
        def independent_connection():
            with psycopg.connect(os.environ["OPENWORLD_TEST_DATABASE_URL"], row_factory=dict_row) as conn:
                conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
                ready.wait(timeout=10)
                yield conn

        def toggle(user_id):
            return asyncio.run(comments.toggle_comment_like(self.request(user_id, comment_id)))

        with patch.object(comments.database, "get_db", independent_connection):
            with ThreadPoolExecutor(max_workers=len(users)) as executor:
                return list(executor.map(toggle, users))

    def request(self, user_id=None, comment_id=1, content="Hello", reply_to=None):
        return FakeRequest(user_id=user_id or self.author, world_id=str(self.world), comment_id=str(comment_id), payload={"content": content, "reply_to": reply_to})

    async def create(self):
        response = await comments.create_comment(self.request())
        return response["comment"]["comment_id"]

    async def test_migrations_match_fresh_comment_schema(self):
        def schema_definition():
            columns = self.conn.execute("""
                SELECT table_name, column_name, data_type, is_nullable, column_default, is_identity
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name IN ('worlds_comments', 'comments_likes')
                ORDER BY table_name, column_name
            """).fetchall()
            constraints = self.conn.execute("""
                SELECT conrelid::regclass::text AS table_name, conname, pg_get_constraintdef(oid) AS definition
                FROM pg_constraint
                WHERE conrelid IN ('worlds_comments'::regclass, 'comments_likes'::regclass)
                ORDER BY table_name, conname
            """).fetchall()
            indexes = self.conn.execute("""
                SELECT tablename, indexname, indexdef FROM pg_indexes
                WHERE schemaname = current_schema()
                  AND tablename IN ('worlds_comments', 'comments_likes')
                ORDER BY tablename, indexname
            """).fetchall()
            return columns, constraints, indexes

        expected = schema_definition()
        self.conn.execute("""
            DROP TABLE comments_likes, worlds_comments CASCADE;
            CREATE TABLE worlds_comments (
                comment_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                world_id BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
                parent_comment BIGINT REFERENCES worlds_comments(comment_id) ON DELETE CASCADE,
                user_id BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
                comment TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX idx_worlds_comments_world_id ON worlds_comments(world_id, created_at);
            CREATE INDEX idx_worlds_comments_parent ON worlds_comments(parent_comment);
            CREATE INDEX idx_worlds_comments_user_id ON worlds_comments(user_id);
        """)
        self.conn.commit()
        for _ in range(2):
            for migration in sorted((DATABASE_DIR / "migrations").glob("*.sql")):
                self.apply_migration(migration.name)
            self.assertEqual(schema_definition(), expected)
            self.conn.commit()

    async def test_multiple_comments_crud_and_order(self):
        first, second = await self.create(), await self.create()
        response = await comments.get_world_comments(self.request())
        self.assertEqual([c["comment_id"] for c in response["comments"]], [first, second])
        edited = await comments.edit_comment(self.request(comment_id=first, content="Updated"))
        self.assertEqual(edited["comment"]["content"], "Updated")
        self.assertGreater(edited["comment"]["updated_at"], edited["comment"]["created_at"])
        await comments.delete_comment(self.request(comment_id=first))
        response = await comments.get_world_comments(self.request())
        self.assertEqual([c["comment_id"] for c in response["comments"]], [second])

    async def test_posts_and_replies_use_latest_world_version_ignoring_client_version(self):
        parent = await self.create()
        latest = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'v2') RETURNING version", (self.world,),
        ).fetchone()["version"]
        other_world = self.conn.execute("INSERT INTO worlds (creator_id) VALUES (%s) RETURNING world_id", (self.owner,)).fetchone()["world_id"]
        self.conn.execute("INSERT INTO versions (world_id, version_name) VALUES (%s, 'Other world')", (other_world,))
        self.conn.commit()
        for reply_to in (None, parent):
            request = self.request(reply_to=reply_to)
            request.payload.update(version=1, created_version=1, updated_version=1)
            response = (await comments.create_comment(request))["comment"]
            self.assertEqual(response["created_version"], latest)
            self.assertEqual(response["updated_version"], latest)
            self.assertEqual(response["created_version_name"], "v2")
            self.assertEqual(response["updated_version_name"], "v2")
        feed = (await comments.get_world_comments(self.request()))["comments"]
        self.assertEqual(feed[0]["created_version_name"], "v1")
        self.assertEqual([row["created_version_name"] for row in feed[1:]], ["v2", "v2"])

    async def test_edit_tracks_latest_version_but_preserves_posting_version(self):
        comment_id = await self.create()
        original = (await comments.get_world_comments(self.request()))["comments"][0]
        latest = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'v2') RETURNING version", (self.world,),
        ).fetchone()["version"]
        self.conn.commit()
        request = self.request(comment_id=comment_id, content="Edited on latest")
        request.payload.update(version=original["created_version"], created_version=999, updated_version=999)
        edited = (await comments.edit_comment(request))["comment"]
        self.assertEqual(edited["created_version"], original["created_version"])
        self.assertEqual(edited["created_version_name"], "v1")
        self.assertEqual(edited["updated_version"], latest)
        self.assertEqual(edited["updated_version_name"], "v2")
        self.conn.execute("INSERT INTO versions (world_id, version_name) VALUES (%s, 'v3')", (self.world,))
        self.conn.commit()
        await comments.toggle_comment_like(self.request(comment_id=comment_id))
        after = (await comments.get_world_comments(self.request()))["comments"][0]
        self.assertEqual(after["created_version"], original["created_version"])
        self.assertEqual(after["updated_version"], latest)
        self.assertEqual(after["updated_at"], edited["updated_at"])

    async def test_version_migration_adds_missing_columns_and_defaults_to_current_version(self):
        comment_id = await self.create()
        original = (await comments.get_world_comments(self.request()))["comments"][0]
        latest = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'v2') RETURNING version", (self.world,),
        ).fetchone()["version"]
        self.conn.execute("ALTER TABLE worlds_comments DROP COLUMN created_version, DROP COLUMN updated_version")
        self.conn.commit()
        migration = "004_comment_versions.sql"
        self.apply_migration(migration)
        legacy = (await comments.get_world_comments(self.request()))["comments"][0]
        self.assertEqual(legacy["created_version"], latest)
        self.assertEqual(legacy["updated_version"], latest)
        self.assertEqual(legacy["created_version_name"], "v2")
        self.assertEqual(legacy["created_at"], original["created_at"])
        self.assertEqual(legacy["updated_at"], original["updated_at"])
        newer = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'v3') RETURNING version", (self.world,),
        ).fetchone()["version"]
        self.conn.commit()
        self.apply_migration(migration)
        unchanged = (await comments.get_world_comments(self.request()))["comments"][0]
        self.assertEqual(unchanged["created_version"], latest)
        self.assertEqual(unchanged["updated_version"], latest)
        edited = (await comments.edit_comment(self.request(comment_id=comment_id, content="Edited legacy comment")))["comment"]
        self.assertEqual(edited["created_version"], latest)
        self.assertEqual(edited["updated_version"], newer)

    async def test_version_backfill_is_world_specific_and_preserves_partial_metadata(self):
        first, second = await self.create(), await self.create()
        original = (await comments.get_world_comments(self.request()))["comments"][0]["created_version"]
        latest = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'v2') RETURNING version", (self.world,),
        ).fetchone()["version"]
        other_world = self.conn.execute("INSERT INTO worlds (creator_id) VALUES (%s) RETURNING world_id", (self.owner,)).fetchone()["world_id"]
        other_version = self.conn.execute(
            "INSERT INTO versions (world_id, version_name) VALUES (%s, 'Other') RETURNING version", (other_world,),
        ).fetchone()["version"]
        third = self.conn.execute(
            "INSERT INTO worlds_comments (world_id, comment) VALUES (%s, 'Legacy') RETURNING comment_id", (other_world,),
        ).fetchone()["comment_id"]
        self.conn.execute("UPDATE worlds_comments SET updated_version = NULL WHERE comment_id = %s", (first,))
        self.conn.execute("UPDATE worlds_comments SET created_version = NULL WHERE comment_id = %s", (second,))
        self.conn.commit()
        migration = "004_comment_versions.sql"
        self.apply_migration(migration)
        rows = self.conn.execute(
            "SELECT comment_id, created_version, updated_version FROM worlds_comments ORDER BY comment_id",
        ).fetchall()
        self.assertEqual(rows, [
            {"comment_id": first, "created_version": original, "updated_version": latest},
            {"comment_id": second, "created_version": latest, "updated_version": original},
            {"comment_id": third, "created_version": other_version, "updated_version": other_version},
        ])

    async def test_deleting_recorded_version_preserves_comment(self):
        comment_id = await self.create()
        # Without a released privacy snapshot, only members may read the world.
        self.conn.execute("INSERT INTO worlds_viewers (world_id,user_id) VALUES (%s,%s)", (self.world,self.author))
        self.conn.execute("DELETE FROM versions WHERE world_id = %s", (self.world,))
        self.conn.commit()
        result = (await comments.get_world_comments(self.request()))["comments"][0]
        self.assertEqual(result["comment_id"], comment_id)
        self.assertIsNone(result["created_version"])
        self.assertIsNone(result["updated_version"])
        response = await comments.create_comment(self.request())
        self.assertEqual(response.status_code, 409)
        response = await comments.edit_comment(self.request(comment_id=comment_id, content="Cannot save"))
        self.assertEqual(response.status_code, 409)
        stored = self.conn.execute("SELECT comment FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()
        self.assertEqual(stored["comment"], "Hello")

    async def test_likes_are_unique_personal_and_cascade_on_deletion(self):
        comment_id = await self.create()
        for count, liked in ((1, True), (0, False), (1, True)):
            result = await comments.toggle_comment_like(self.request(self.author, comment_id))
            self.assertEqual(result, {"like_count": count, "liked_by_current_user": liked})
        result = await comments.toggle_comment_like(self.request(self.other, comment_id))
        self.assertEqual(result["like_count"], 2)
        for user, liked in ((self.author, True), (self.owner, False)):
            feed = await comments.get_world_comments(self.request(user))
            self.assertEqual(feed["comments"][0]["like_count"], 2)
            self.assertEqual(feed["comments"][0]["liked_by_current_user"], liked)
        result = await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(result, {"like_count": 1, "liked_by_current_user": False})
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.other,))
        self.conn.commit()
        self.assertEqual((await comments.toggle_comment_like(self.request(self.author, comment_id)))["like_count"], 1)
        await comments.delete_comment(self.request(self.author, comment_id))
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM comments_likes").fetchone()["count"], 0)

    def like_count(self, comment_id):
        return self.conn.execute(
            "SELECT " + comments._LIKE_FIELDS + " FROM worlds_comments c WHERE c.comment_id = %s",
            (self.author, comment_id),
        ).fetchone()["like_count"]

    async def test_like_count_defaults_and_tracks_likes_without_marking_edited(self):
        comment_id = await self.create()
        before = self.conn.execute("SELECT updated_at FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()["updated_at"]
        self.assertEqual(self.like_count(comment_id), 0)
        await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(self.like_count(comment_id), 1)
        await comments.toggle_comment_like(self.request(self.other, comment_id))
        self.assertEqual(self.like_count(comment_id), 2)
        await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(self.like_count(comment_id), 1)
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.other,))
        self.conn.commit()
        self.assertEqual(self.like_count(comment_id), 0)
        after = self.conn.execute("SELECT updated_at FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()["updated_at"]
        self.assertEqual(before, after)

    async def test_migration_preserves_existing_likes_and_is_idempotent(self):
        comment_id = await self.create()
        await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.conn.execute("INSERT INTO comments_likes (comment_id, user_id) VALUES (%s, %s)", (comment_id, self.other))
        self.conn.commit()
        migration = "001_world_comments.sql"
        for _ in range(2):
            self.apply_migration(migration)
            self.assertEqual(self.like_count(comment_id), 2)
        await comments.toggle_comment_like(self.request(self.other, comment_id))
        self.assertEqual(self.like_count(comment_id), 1)

    async def test_migration_removes_legacy_trigger_and_cached_count(self):
        comment_id = await self.create()
        self.assertEqual(self.conn.execute(
            "SELECT COUNT(*) AS count FROM pg_trigger "
            "WHERE tgrelid = 'comments_likes'::regclass AND NOT tgisinternal",
        ).fetchone()["count"], 0)
        # Recreate the previous installation to exercise the upgrade path.
        self.conn.execute("""
            ALTER TABLE worlds_comments ADD COLUMN like_count BIGINT NOT NULL DEFAULT 0;
            CREATE FUNCTION maintain_comment_like_count() RETURNS TRIGGER LANGUAGE plpgsql AS $$
            BEGIN
                IF TG_OP = 'INSERT' THEN
                    UPDATE worlds_comments SET like_count = like_count + 1
                    WHERE comment_id = NEW.comment_id;
                ELSE
                    UPDATE worlds_comments SET like_count = like_count - 1
                    WHERE comment_id = OLD.comment_id;
                END IF;
                RETURN NULL;
            END; $$;
            CREATE TRIGGER trg_comment_like_count AFTER INSERT OR DELETE ON comments_likes
            FOR EACH ROW EXECUTE FUNCTION maintain_comment_like_count();
        """)
        self.conn.commit()
        await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(self.conn.execute(
            "SELECT like_count FROM worlds_comments WHERE comment_id = %s", (comment_id,),
        ).fetchone()["like_count"], 1)
        self.conn.commit()
        for _ in range(2):
            for name in ("001_world_comments.sql", "002_remove_comment_like_trigger.sql"):
                self.apply_migration(name)
        self.assertEqual(self.conn.execute(
            "SELECT COUNT(*) AS count FROM pg_trigger "
            "WHERE tgrelid = 'comments_likes'::regclass AND NOT tgisinternal",
        ).fetchone()["count"], 0)
        self.assertIsNone(self.conn.execute(
            "SELECT to_regprocedure('maintain_comment_like_count()') AS function",
        ).fetchone()["function"])
        self.assertEqual(self.conn.execute(
            "SELECT COUNT(*) AS count FROM information_schema.columns "
            "WHERE table_schema = current_schema() AND table_name = 'worlds_comments' AND column_name = 'like_count'",
        ).fetchone()["count"], 0)
        feed = await comments.get_world_comments(self.request(self.author))
        self.assertEqual(feed["comments"][0]["like_count"], 1)
        self.assertTrue(feed["comments"][0]["liked_by_current_user"])
        self.assertEqual(await comments.toggle_comment_like(self.request(self.author, comment_id)),
                         {"like_count": 0, "liked_by_current_user": False})

    async def test_concurrent_toggles_restore_original_state_with_consistent_counts(self):
        comment_id = await self.create()

        results = self.concurrent_toggles(comment_id, (self.author, self.author))
        self.assertCountEqual(results, [
            {"like_count": 1, "liked_by_current_user": True},
            {"like_count": 0, "liked_by_current_user": False},
        ])
        self.assertEqual(self.like_count(comment_id), 0)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM comments_likes").fetchone()["count"], 0)

    async def test_concurrent_users_keep_independent_likes(self):
        comment_id = await self.create()
        results = self.concurrent_toggles(comment_id, (self.author, self.other))
        self.assertCountEqual(results, [
            {"like_count": 1, "liked_by_current_user": True},
            {"like_count": 2, "liked_by_current_user": True},
        ])
        self.assertEqual(self.like_count(comment_id), 2)
        for user in (self.author, self.other):
            feed = await comments.get_world_comments(self.request(user))
            self.assertTrue(feed["comments"][0]["liked_by_current_user"])
        result = await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(result, {"like_count": 1, "liked_by_current_user": False})
        self.assertEqual(self.conn.execute(
            "SELECT user_id FROM comments_likes WHERE comment_id = %s", (comment_id,),
        ).fetchall(), [{"user_id": self.other}])

    async def test_revoked_viewer_cannot_toggle_an_existing_like(self):
        comment_id = await self.create()
        self.conn.execute("UPDATE worlds_blobs SET is_private = TRUE WHERE world_id = %s", (self.world,))
        self.conn.execute("INSERT INTO worlds_viewers VALUES (%s, %s)", (self.world, self.other))
        self.conn.commit()
        await comments.toggle_comment_like(self.request(self.other, comment_id))
        self.conn.execute("DELETE FROM worlds_viewers WHERE world_id = %s AND user_id = %s", (self.world, self.other))
        self.conn.commit()
        response = await comments.toggle_comment_like(self.request(self.other, comment_id))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.like_count(comment_id), 1)
        self.assertEqual(self.conn.execute(
            "SELECT user_id FROM comments_likes WHERE comment_id = %s", (comment_id,),
        ).fetchall(), [{"user_id": self.other}])

    async def test_failed_toggle_rolls_back_like_and_count(self):
        comment_id = await self.create()
        # Response construction fails after mutation but before commit.
        with patch.object(comments, "CommentLikeResponse", side_effect=RuntimeError("forced toggle failure")):
            with self.assertRaisesRegex(RuntimeError, "forced toggle failure"):
                await comments.toggle_comment_like(self.request(self.author, comment_id))
        self.assertEqual(self.like_count(comment_id), 0)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM comments_likes").fetchone()["count"], 0)
        self.assertEqual(await comments.toggle_comment_like(self.request(self.author, comment_id)),
                         {"like_count": 1, "liked_by_current_user": True})

    async def test_toggle_only_changes_the_target_comments_likes(self):
        first, second = await self.create(), await self.create()
        await comments.toggle_comment_like(self.request(self.author, first))
        await comments.toggle_comment_like(self.request(self.author, second))
        await comments.toggle_comment_like(self.request(self.author, first))
        feed = await comments.get_world_comments(self.request(self.author))
        self.assertEqual([(row["comment_id"], row["like_count"], row["liked_by_current_user"])
                          for row in feed["comments"]], [(first, 0, False), (second, 1, True)])

    async def test_permissions_with_real_relationships(self):
        comment_id = await self.create()
        for user_id in (self.owner, self.other):
            response = await comments.edit_comment(self.request(user_id, comment_id, "Forbidden"))
            self.assertEqual(response.status_code, 403)
        response = await comments.delete_comment(self.request(self.other, comment_id))
        self.assertEqual(response.status_code, 403)
        response = await comments.delete_comment(self.request(self.owner, comment_id))
        self.assertEqual(response, {"success": True})
        response = await comments.delete_comment(self.request(self.owner, comment_id))
        self.assertEqual(response.status_code, 404)

    async def test_deleting_parent_does_not_delete_another_authors_reply(self):
        parent = await self.create()
        child = self.conn.execute(
            "INSERT INTO worlds_comments (world_id, user_id, reply_to, comment) "
            "VALUES (%s, %s, %s, 'Reply') RETURNING comment_id",
            (self.world, self.other, parent),
        ).fetchone()["comment_id"]
        self.conn.commit()
        await comments.delete_comment(self.request(self.author, parent))
        row = self.conn.execute("SELECT user_id, reply_to FROM worlds_comments WHERE comment_id = %s", (child,)).fetchone()
        self.assertEqual(row["user_id"], self.other)
        self.assertIsNone(row["reply_to"])

    async def test_replies_use_existing_permissions_likes_and_survive_parent_deletion(self):
        parent = await self.create()
        reply = (await comments.create_comment(self.request(self.other, reply_to=parent)))["comment"]
        nested = (await comments.create_comment(self.request(self.author, reply_to=reply["comment_id"])))["comment"]
        sibling = (await comments.create_comment(self.request(self.author, reply_to=parent)))["comment"]
        self.assertEqual(reply["reply_to"], parent)
        self.assertEqual(nested["reply_to"], reply["comment_id"])
        self.assertEqual(sibling["reply_to"], parent)
        forbidden = await comments.edit_comment(self.request(self.author, reply["comment_id"], "Forbidden"))
        self.assertEqual(forbidden.status_code, 403)
        forbidden = await comments.delete_comment(self.request(self.author, reply["comment_id"]))
        self.assertEqual(forbidden.status_code, 403)
        edited = await comments.edit_comment(self.request(self.other, reply["comment_id"], "Updated"))
        self.assertEqual(edited["comment"]["content"], "Updated")
        self.assertEqual(edited["comment"]["reply_to"], parent)
        self.assertEqual((await comments.toggle_comment_like(self.request(self.author, reply["comment_id"])))["like_count"], 1)
        self.assertEqual((await comments.toggle_comment_like(self.request(self.author, reply["comment_id"])))["like_count"], 0)
        await comments.delete_comment(self.request(self.author, parent))
        feed = {c["comment_id"]: c for c in (await comments.get_world_comments(self.request()))["comments"]}
        self.assertIsNone(feed[reply["comment_id"]]["reply_to"])
        self.assertIsNone(feed[sibling["comment_id"]]["reply_to"])
        self.assertEqual(feed[nested["comment_id"]]["reply_to"], reply["comment_id"])
        await comments.delete_comment(self.request(self.owner, reply["comment_id"]))
        self.assertIsNone(self.conn.execute("SELECT reply_to FROM worlds_comments WHERE comment_id = %s", (nested["comment_id"],)).fetchone()["reply_to"])

    async def test_reply_parent_must_exist_in_the_same_world(self):
        parent = await self.create()
        missing = await comments.create_comment(self.request(reply_to=9223372036854775807))
        self.assertEqual(missing.status_code, 404)
        other_world = self.conn.execute("INSERT INTO worlds (creator_id) VALUES (%s) RETURNING world_id", (self.owner,)).fetchone()["world_id"]
        self.conn.execute("UPDATE worlds_comments SET world_id = %s WHERE comment_id = %s", (other_world, parent))
        self.conn.commit()
        forbidden = await comments.create_comment(self.request(reply_to=parent))
        self.assertEqual(forbidden.status_code, 400)

    async def test_legacy_parent_migration_preserves_relationships_and_changes_delete_behavior(self):
        parent = await self.create()
        child = (await comments.create_comment(self.request(self.other, reply_to=parent)))["comment"]["comment_id"]
        self.conn.execute("ALTER TABLE worlds_comments DROP CONSTRAINT worlds_comments_reply_to_fkey")
        self.conn.execute("ALTER TABLE worlds_comments RENAME COLUMN reply_to TO parent_comment")
        self.conn.execute("ALTER TABLE worlds_comments ADD CONSTRAINT worlds_comments_parent_comment_fkey FOREIGN KEY (parent_comment) REFERENCES worlds_comments(comment_id) ON DELETE CASCADE")
        self.conn.commit()
        migration = "001_world_comments.sql"
        for _ in range(2):
            self.apply_migration(migration)
        self.assertEqual(self.conn.execute("SELECT reply_to FROM worlds_comments WHERE comment_id = %s", (child,)).fetchone()["reply_to"], parent)
        # The database guarantees reply preservation even outside the API.
        self.conn.execute("DELETE FROM worlds_comments WHERE comment_id = %s", (parent,))
        self.conn.commit()
        self.assertIsNone(self.conn.execute("SELECT reply_to FROM worlds_comments WHERE comment_id = %s", (child,)).fetchone()["reply_to"])

    async def test_private_world_access_and_viewer_comments(self):
        self.conn.execute("UPDATE worlds_blobs SET is_private = TRUE WHERE world_id = %s", (self.world,))
        self.conn.commit()
        for endpoint in (comments.get_world_comments, comments.create_comment):
            response = await endpoint(self.request(self.author))
            self.assertEqual(response.status_code, 403)
        self.conn.execute("INSERT INTO worlds_viewers VALUES (%s, %s)", (self.world, self.author))
        self.conn.commit()
        comment_id = await self.create()
        response = await comments.get_world_comments(self.request(self.author))
        self.assertEqual(response["comments"][0]["comment_id"], comment_id)

    async def test_nonempty_content_is_enforced_by_application_only(self):
        comment_id = await self.create()
        for content in ("", " \n\t", "\u2003\u00a0"):
            with self.subTest(content=repr(content)):
                for handler in (comments.create_comment, comments.edit_comment):
                    response = await handler(self.request(comment_id=comment_id, content=content))
                    self.assertEqual(response.status_code, 400)
                self.assertEqual(self.conn.execute(
                    "SELECT comment FROM worlds_comments WHERE comment_id = %s", (comment_id,),
                ).fetchone()["comment"], "Hello")
                # Direct SQL accepts blank content; endpoint validation owns this rule.
                inserted = self.conn.execute(
                    "INSERT INTO worlds_comments (world_id, user_id, comment) VALUES (%s, %s, %s) RETURNING comment",
                    (self.world, self.author, content),
                ).fetchone()
                self.assertEqual(inserted["comment"], content)
                self.conn.commit()
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM worlds_comments").fetchone()["count"], 4)

    async def test_migration_removes_legacy_content_check_and_is_idempotent(self):
        comment_id = await self.create()
        self.conn.execute("""
            ALTER TABLE worlds_comments ADD CONSTRAINT chk_worlds_comments_content
            CHECK (comment ~ '[^[:space:]]')
        """)
        self.conn.commit()
        migration = "003_remove_comment_content_check.sql"
        for _ in range(2):
            self.apply_migration(migration)
        self.assertEqual(self.conn.execute(
            "SELECT comment FROM worlds_comments WHERE comment_id = %s", (comment_id,),
        ).fetchone()["comment"], "Hello")
        self.conn.execute("UPDATE worlds_comments SET comment = '' WHERE comment_id = %s", (comment_id,))
        self.conn.commit()
        response = await comments.edit_comment(self.request(comment_id=comment_id, content=" "))
        self.assertEqual(response.status_code, 400)
        response = await comments.edit_comment(self.request(comment_id=comment_id, content=" Repaired "))
        self.assertEqual(response["comment"]["content"], "Repaired")

    async def test_user_and_world_deletion_relationships(self):
        await self.create()
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.author,))
        self.conn.commit()
        response = await comments.get_world_comments(self.request(self.owner))
        self.assertEqual(response["comments"][0]["author"], {"user_id": None, "username": "Deleted user"})
        self.conn.execute("DELETE FROM worlds WHERE world_id = %s", (self.world,))
        self.assertEqual(self.conn.execute("SELECT count(*) AS count FROM worlds_comments").fetchone()["count"], 0)
