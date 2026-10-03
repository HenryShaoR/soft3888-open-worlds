"""Optional integration coverage against an isolated PostgreSQL schema.

Set OPENWORLD_TEST_DATABASE_URL to a disposable/local test database. These tests
create and drop a unique schema; they never use the application's DATABASE_URL.
"""
import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
import sys
import unittest
import uuid
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

import psycopg
from psycopg.rows import dict_row
from psycopg import sql

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from test_comments import comments, FakeRequest


@unittest.skipUnless(os.getenv("OPENWORLD_TEST_DATABASE_URL"), "Requires a dedicated PostgreSQL test database")
class CommentsDatabaseTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.conn = psycopg.connect(os.environ["OPENWORLD_TEST_DATABASE_URL"], row_factory=dict_row)
        self.schema = "test_comments_" + uuid.uuid4().hex
        self.conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
        schema_sql = (Path(TESTS_DIR) / ".." / "database" / "schema.sql").read_text()
        self.conn.execute(schema_sql)
        # Schema is re-applied in this project; ensure the constraint is idempotent.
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

    def request(self, user_id=None, comment_id=1, content="Hello"):
        return FakeRequest(user_id=user_id or self.author, world_id=str(self.world), comment_id=str(comment_id), payload={"content": content})

    async def create(self):
        response = await comments.create_comment(self.request())
        return response["comment"]["comment_id"]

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

    async def test_likes_are_unique_personal_and_cascade_on_deletion(self):
        comment_id = await self.create()
        for _ in range(2):
            result = await comments.like_comment(self.request(self.author, comment_id))
            self.assertEqual(result, {"like_count": 1, "liked_by_current_user": True})
        result = await comments.like_comment(self.request(self.other, comment_id))
        self.assertEqual(result["like_count"], 2)
        for user, liked in ((self.author, True), (self.owner, False)):
            feed = await comments.get_world_comments(self.request(user))
            self.assertEqual(feed["comments"][0]["like_count"], 2)
            self.assertEqual(feed["comments"][0]["liked_by_current_user"], liked)
        for _ in range(2):
            result = await comments.unlike_comment(self.request(self.author, comment_id))
            self.assertEqual(result, {"like_count": 1, "liked_by_current_user": False})
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.other,))
        self.conn.commit()
        self.assertEqual((await comments.like_comment(self.request(self.author, comment_id)))["like_count"], 1)
        await comments.delete_comment(self.request(self.author, comment_id))
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM comments_likes").fetchone()["count"], 0)

    def stored_count(self, comment_id):
        return self.conn.execute("SELECT like_count FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()["like_count"]

    async def test_stored_count_defaults_and_tracks_likes_without_marking_edited(self):
        comment_id = await self.create()
        before = self.conn.execute("SELECT updated_at FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()["updated_at"]
        self.assertEqual(self.stored_count(comment_id), 0)
        for _ in range(2):
            await comments.like_comment(self.request(self.author, comment_id))
            self.assertEqual(self.stored_count(comment_id), 1)
        await comments.like_comment(self.request(self.other, comment_id))
        self.assertEqual(self.stored_count(comment_id), 2)
        for _ in range(2):
            await comments.unlike_comment(self.request(self.author, comment_id))
            self.assertEqual(self.stored_count(comment_id), 1)
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.other,))
        self.conn.commit()
        self.assertEqual(self.stored_count(comment_id), 0)
        after = self.conn.execute("SELECT updated_at FROM worlds_comments WHERE comment_id = %s", (comment_id,)).fetchone()["updated_at"]
        self.assertEqual(before, after)
        with self.assertRaises(psycopg.errors.CheckViolation):
            with self.conn.transaction():
                self.conn.execute("UPDATE worlds_comments SET like_count = -1 WHERE comment_id = %s", (comment_id,))

    async def test_schema_upgrade_backfills_existing_likes_and_is_idempotent(self):
        comment_id = await self.create()
        await comments.like_comment(self.request(self.author, comment_id))
        self.conn.execute("DROP TRIGGER trg_comment_like_count ON comments_likes")
        self.conn.execute("ALTER TABLE worlds_comments DROP COLUMN like_count")
        self.conn.execute("INSERT INTO comments_likes (comment_id, user_id) VALUES (%s, %s)", (comment_id, self.other))
        self.conn.commit()
        schema_sql = (Path(TESTS_DIR) / ".." / "database" / "schema.sql").read_text()
        for _ in range(2):
            self.conn.execute(schema_sql)
            self.conn.commit()
            self.assertEqual(self.stored_count(comment_id), 2)
        await comments.unlike_comment(self.request(self.other, comment_id))
        self.assertEqual(self.stored_count(comment_id), 1)

    async def test_concurrent_duplicate_likes_have_one_row_and_consistent_counts(self):
        comment_id = await self.create()

        @contextmanager
        def independent_connection():
            with psycopg.connect(os.environ["OPENWORLD_TEST_DATABASE_URL"], row_factory=dict_row) as conn:
                conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
                yield conn

        def like():
            return asyncio.run(comments.like_comment(self.request(self.author, comment_id)))

        with patch.object(comments.database, "get_db", independent_connection):
            with ThreadPoolExecutor(max_workers=2) as executor:
                results = list(executor.map(lambda _: like(), range(2)))
        self.assertEqual(results, [{"like_count": 1, "liked_by_current_user": True}] * 2)
        self.assertEqual(self.stored_count(comment_id), 1)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) AS count FROM comments_likes").fetchone()["count"], 1)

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

    async def test_deleting_parent_does_not_delete_another_authors_legacy_reply(self):
        parent = await self.create()
        child = self.conn.execute(
            "INSERT INTO worlds_comments (world_id, user_id, parent_comment, comment) "
            "VALUES (%s, %s, %s, 'Reply') RETURNING comment_id",
            (self.world, self.other, parent),
        ).fetchone()["comment_id"]
        self.conn.commit()
        await comments.delete_comment(self.request(self.author, parent))
        row = self.conn.execute("SELECT user_id, parent_comment FROM worlds_comments WHERE comment_id = %s", (child,)).fetchone()
        self.assertEqual(row["user_id"], self.other)
        self.assertIsNone(row["parent_comment"])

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

    async def test_content_constraint_and_deletion_relationships(self):
        with self.assertRaises(psycopg.errors.CheckViolation):
            with self.conn.transaction():
                self.conn.execute("INSERT INTO worlds_comments (world_id, user_id, comment) VALUES (%s, %s, %s)", (self.world, self.author, " \n\t"))
        await self.create()
        self.conn.execute("DELETE FROM users WHERE user_id = %s", (self.author,))
        self.conn.commit()
        response = await comments.get_world_comments(self.request(self.owner))
        self.assertEqual(response["comments"][0]["author"], {"user_id": None, "username": "Deleted user"})
        self.conn.execute("DELETE FROM worlds WHERE world_id = %s", (self.world,))
        self.assertEqual(self.conn.execute("SELECT count(*) AS count FROM worlds_comments").fetchone()["count"], 0)
