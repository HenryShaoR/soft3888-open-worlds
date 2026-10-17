"""Real PostgreSQL regression tests; opt in with OPENWORLD_TEST_DSN.

Creates and drops a unique schema, never uses the application's DATABASE_URL.
External services are stubbed; endpoint SQL and transaction boundaries are real.
"""
import asyncio
import json
import os
from pathlib import Path
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).parent))
from util import auth_dependency_fakes
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

with auth_dependency_fakes():
    from endpoint import worlds, entities, relations
    from services import versions
    from services.snapshots import image_hashes

DSN = os.getenv("OPENWORLD_TEST_DSN") or os.getenv("OPENWORLD_TEST_DATABASE_URL")


class Request:
    def __init__(self, user=1, token=None, payload=None, query=None, **path):
        self.state = SimpleNamespace(user_id=user)
        self.path_params = {"world_id": "1", **{k: str(v) for k, v in path.items()}}
        self.query_params = query or {}
        self.headers = {"If-Match": token} if token else {}
        self.payload = payload or {}

    async def json(self):
        return self.payload


@unittest.skipUnless(DSN, "Set OPENWORLD_TEST_DSN to run PostgreSQL integration tests")
class LinearVersionsIntegrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = "version_tests_" + uuid4().hex
        with psycopg.connect(DSN, client_encoding="utf8", autocommit=True) as conn:
            conn.execute(f'CREATE SCHEMA "{cls.schema}"')
            conn.execute(f'SET search_path TO "{cls.schema}", public')
            conn.execute((Path(__file__).parents[1] / "database/schema.sql").read_text())

    @classmethod
    def tearDownClass(cls):
        with psycopg.connect(DSN, client_encoding="utf8", autocommit=True) as conn:
            conn.execute(f'DROP SCHEMA "{cls.schema}" CASCADE')

    @contextmanager
    def connect(self):
        with psycopg.connect(DSN, client_encoding="utf8", row_factory=dict_row, options=f'-c search_path={self.schema},public') as conn:
            yield conn

    def setUp(self):
        self.patches = [patch.object(m.database, "get_db", self.connect) for m in (worlds, entities, relations, versions)]
        self.patches += [patch.object(worlds.database, "to_jsonb", Jsonb)]
        self.patches += [patch.object(m, name, lambda *a, **k: None)
                         for m in (worlds, entities, relations)
                         for name in ("delete_cache_pattern", "set_cache") if hasattr(m, name)]
        for p in self.patches:
            p.start()
        self.addCleanup(lambda: [p.stop() for p in reversed(self.patches)])
        with self.connect() as conn:
            conn.execute("TRUNCATE users RESTART IDENTITY CASCADE")
            conn.execute("INSERT INTO users (username,email,password) VALUES ('owner','o@test','x'),('collab','c@test','x'),('viewer','v@test','x')")
            conn.execute("INSERT INTO worlds (creator_id) VALUES (1)")
            conn.execute("INSERT INTO worlds_collaborators VALUES (1,2)")
            conn.execute("INSERT INTO versions (world_id,version_name,edited_by) VALUES (1,'v1',1)")
            conn.execute("INSERT INTO worlds_blobs (world_id,version,name,description,genre,is_private) VALUES (1,1,'Released','description','fantasy',FALSE)")

    def call(self, endpoint, request):
        return asyncio.run(endpoint(request=request))

    def token(self):
        with self.connect() as conn:
            return versions.context(1, versions.head(conn.cursor(), 1))["write_token"]

    def error(self, result, status, code=None):
        self.assertEqual(result.status_code, status, getattr(result, "body", None))
        if code:
            self.assertEqual(json.loads(result.body)["code"], code)

    def create(self, name, user=1, **extra):
        return self.call(entities.create_entity, Request(user=user, token=self.token(), payload={"name": name, "entity_type": "character", "description": "A person", "tags": [], "images": [], **extra}))

    def draft(self):
        result = self.call(worlds.patch_world, Request(user=2, token=self.token(), payload={"description": "draft text"}))
        self.assertIsInstance(result, dict, getattr(result, "body", None))
        return result["world"]["version"]

    def test_owner_amend_and_release_and_collaborator_draft(self):
        result = self.call(worlds.patch_world, Request(token=self.token(), payload={"name": "Amended"}))
        self.assertEqual(result["world"]["version"], 1)
        result = self.call(worlds.patch_world, Request(token=self.token(), payload={"version_name": "v2", "name": "Second"}))
        self.assertGreater(result["world"]["version"], 1)
        draft = self.draft()
        self.error(self.call(worlds.patch_world, Request(token=self.token(), payload={"version_name": "v3"})), 409, "PENDING_EXISTS")
        self.call(worlds.patch_world, Request(token=self.token(), payload={"name": "Owner draft edit"}))
        public = self.call(worlds.get_world, Request(user=None))
        self.assertEqual(public["world"]["name"], "Second")
        approved = self.call(worlds.approve_pending_version_endpoint, Request(token=self.token(), payload={"version_name": "v3"}))
        self.assertEqual(approved["version"]["version"], draft)
        self.assertEqual(self.call(worlds.get_world, Request(user=None))["world"]["name"], "Owner draft edit")

    def test_preview_is_read_only_and_draft_selectors_are_private(self):
        self.error(self.call(worlds.get_world, Request(user=2, query={"version": "pending"})), 404)
        with self.connect() as conn:
            self.assertIsNone(versions.get_pending_version(conn.cursor(), 1))
        draft = self.draft()
        with self.connect() as conn:
            name = versions.get_pending_version(conn.cursor(), 1)["version_name"]
        for selector in ("pending", str(draft), name):
            for user in (None, 3):
                self.error(self.call(worlds.get_world, Request(user=user, query={"version": selector})), 403)
        self.error(self.call(worlds.get_world, Request(query={"version": "9999"})), 404)

    def test_stale_edits_review_and_closed_draft(self):
        self.draft()
        reviewed = self.token()
        self.call(worlds.patch_world, Request(user=2, token=reviewed, payload={"name": "Changed again"}))
        self.error(self.call(worlds.approve_pending_version_endpoint, Request(token=reviewed)), 409, "VERSION_CHANGED")
        current = self.token()
        self.call(worlds.approve_pending_version_endpoint, Request(token=current))
        self.error(self.call(worlds.patch_world, Request(user=2, token=current, payload={"name": "Late save"})), 409)
        with self.connect() as conn:
            self.assertIsNone(versions.get_pending_version(conn.cursor(), 1))

    def test_discard_cleans_new_entity_and_stale_release_token(self):
        old_release_token = self.token()
        created = self.create("Unpublished", user=2)
        entity_id = created["entity"]["entity_id"]
        self.call(worlds.discard_pending_version_endpoint, Request(token=self.token()))
        with self.connect() as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM entities WHERE entity_id=%s", (entity_id,)).fetchone())
            self.assertEqual(conn.execute("SELECT COUNT(*) AS n FROM versions").fetchone()["n"], 1)
        self.error(self.call(worlds.patch_world, Request(token=old_release_token, payload={"name":"Old form"})), 409)

    def test_revert_owner_only_and_blocked_by_pending(self):
        self.call(worlds.patch_world, Request(token=self.token(), payload={"version_name":"v2","name":"Second"}))
        self.error(self.call(worlds.revert_world_version, Request(user=2,token=self.token(),payload={"target_version":1})),403)
        self.draft()
        self.error(self.call(worlds.revert_world_version, Request(token=self.token(),payload={"target_version":1})),409,"PENDING_EXISTS")
        self.call(worlds.discard_pending_version_endpoint, Request(token=self.token()))
        result=self.call(worlds.revert_world_version, Request(token=self.token(),payload={"target_version":1}))
        self.assertEqual(result.status_code,201, result.body)
        self.assertEqual(self.call(worlds.get_world,Request())["world"]["name"],"Released")

    def test_images_removed_diff_approved_and_reverted(self):
        e=self.create("Person", images=["https://example.test/a.png"])["entity"]["entity_id"]
        self.call(worlds.patch_world,Request(token=self.token(),payload={"version_name":"v2"}))
        changed=self.call(entities.update_entity,Request(user=2,token=self.token(),entity_id=e,payload={"images":[],"entity_type":"location"}))
        self.assertEqual(changed["entity"]["images"],[])
        diff=self.call(worlds.get_world_diff_endpoint,Request())
        self.assertIn("images",diff["entities"]["modified"][0]["changes"])
        self.assertIn("entity_type",diff["entities"]["modified"][0]["changes"])
        self.call(worlds.approve_pending_version_endpoint,Request(token=self.token()))
        self.assertEqual(self.call(entities.get_entity,Request(entity_id=e))["entity"]["images"],[])
        result=self.call(worlds.revert_world_version,Request(token=self.token(),payload={"target_version":1}))
        self.assertEqual(result.status_code,201,result.body)
        self.assertEqual(len(self.call(entities.get_entity,Request(entity_id=e))["entity"]["images"]),1)

    def test_draft_relations_and_entity_delete(self):
        a=self.create("A")["entity"]["entity_id"]
        b=self.create("B",user=2)["entity"]["entity_id"]
        edge=self.call(relations.create_relation,Request(user=2,token=self.token(),payload={"entity_1":a,"entity_2":b,"relation_type":"friend","directed":False,"color":123}))
        self.assertIsInstance(edge,dict,getattr(edge,"body",None))
        relation_id=edge["relation"]["relation_id"]
        self.error(self.call(relations.get_relation,Request(user=None,relation_id=relation_id)),404)
        self.call(entities.delete_entity,Request(user=2,token=self.token(),entity_id=b))
        with self.connect() as conn:
            self.assertFalse(conn.execute("SELECT is_active FROM entities_relations_blobs WHERE relation_id=%s ORDER BY version DESC LIMIT 1",(relation_id,)).fetchone()["is_active"])

    def test_failed_mutation_rolls_back_new_draft(self):
        self.error(self.call(entities.update_entity,Request(user=2,token=self.token(),entity_id=999,payload={"name":"Missing"})),403)
        self.error(self.call(relations.create_relation,Request(user=2,token=self.token(),payload={"entity_1":998,"entity_2":999,"relation_type":"x","directed":False,"color":0})),404)
        with self.connect() as conn:
            self.assertIsNone(versions.get_pending_version(conn.cursor(),1))

    def test_draft_privacy_does_not_change_release_access(self):
        self.draft()
        self.call(worlds.patch_world,Request(token=self.token(),payload={"is_private":True}))
        self.assertIsInstance(self.call(worlds.get_world,Request(user=None)),dict)
        self.call(worlds.approve_pending_version_endpoint,Request(token=self.token()))
        self.error(self.call(worlds.get_world,Request(user=None)),403)

    def test_first_edit_race_has_one_winner(self):
        token=self.token()
        barrier=threading.Barrier(2)
        def edit(name):
            barrier.wait(timeout=5)
            return self.call(worlds.patch_world,Request(user=2,token=token,payload={"name":name}))
        with ThreadPoolExecutor(2) as executor:
            results=list(executor.map(edit,["First","Second"]))
        self.assertEqual(sum(isinstance(r,dict) for r in results),1)
        self.error(next(r for r in results if not isinstance(r,dict)),409)
        with self.connect() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) AS n FROM versions WHERE NOT is_approved").fetchone()["n"],1)

    def test_missing_precondition_and_nonowner_lifecycle(self):
        self.error(self.call(worlds.patch_world,Request(payload={"name":"Missing token"})),428)
        self.draft()
        for fn in (worlds.approve_pending_version_endpoint,worlds.discard_pending_version_endpoint):
            self.error(self.call(fn,Request(user=2,token=self.token())),403)

    def test_entity_history_does_not_leak_pending(self):
        e=self.create("Published")["entity"]["entity_id"]
        self.call(entities.update_entity,Request(user=2,token=self.token(),entity_id=e,payload={"description":"secret draft"}))
        result=self.call(entities.list_entity_versions,Request(user=None,entity_id=e))
        self.assertNotIn("secret draft",json.dumps(result,default=str))
        self.error(self.call(entities.get_entity,Request(user=None,entity_id=e,query={"version":"pending"})),403)

    def race(self, operations):
        token = self.token()
        barrier = threading.Barrier(len(operations))
        def run(operation):
            endpoint, user, payload = operation
            barrier.wait(timeout=5)
            return self.call(endpoint, Request(user=user, token=token, payload=payload))
        with ThreadPoolExecutor(len(operations)) as executor:
            results = list(executor.map(run, operations))
        self.assertEqual(sum(isinstance(r, dict) for r in results), 1)
        self.error(next(r for r in results if not isinstance(r, dict)), 409)
        return results

    def test_approval_and_save_race(self):
        self.draft()
        self.race([(worlds.approve_pending_version_endpoint, 1, {}),
                   (worlds.patch_world, 2, {"description": "Racing edit"})])
        with self.connect() as conn:
            current = versions.head(conn.cursor(), 1)
            description = conn.execute("SELECT description FROM worlds_blobs WHERE world_id=1 ORDER BY version DESC LIMIT 1").fetchone()["description"]
            self.assertEqual(description, "draft text" if current["is_approved"] else "Racing edit")

    def test_approval_and_discard_race(self):
        self.draft()
        self.race([(worlds.approve_pending_version_endpoint, 1, {}),
                   (worlds.discard_pending_version_endpoint, 1, {})])
        with self.connect() as conn:
            self.assertIsNone(versions.get_pending_version(conn.cursor(), 1))

    def test_owner_release_and_first_collaborator_save_race(self):
        self.race([(worlds.patch_world, 1, {"version_name": "v2"}),
                   (worlds.patch_world, 2, {"name": "Shared draft"})])
        with self.connect() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) AS n FROM versions").fetchone()["n"], 2)

    def test_revoked_collaborator_cannot_read_or_write_draft(self):
        draft = self.draft()
        token = self.token()
        with self.connect() as conn:
            conn.execute("SELECT world_id FROM worlds WHERE world_id=1 FOR UPDATE")
            conn.execute("DELETE FROM worlds_collaborators WHERE world_id=1 AND user_id=2")
        self.error(self.call(worlds.get_world, Request(user=2, query={"version":str(draft)})), 403)
        self.error(self.call(worlds.patch_world, Request(user=2,token=token,payload={"name":"Revoked edit"})), 403)

    def test_reverting_deactivates_entities_added_after_target(self):
        self.call(worlds.patch_world,Request(token=self.token(),payload={"version_name":"v2"}))
        e=self.create("Later entity")["entity"]["entity_id"]
        result=self.call(worlds.revert_world_version,Request(token=self.token(),payload={"target_version":1}))
        self.assertEqual(result.status_code,201,result.body)
        self.error(self.call(entities.get_entity,Request(entity_id=e)),404)
        self.assertIsInstance(self.call(entities.get_entity,Request(entity_id=e,query={"version":"2"})),dict)

    def test_create_then_delete_is_empty_diff(self):
        e=self.create("Temporary",user=2)["entity"]["entity_id"]
        self.call(entities.delete_entity,Request(token=self.token(),entity_id=e))
        self.assertFalse(self.call(worlds.get_world_diff_endpoint,Request())["has_changes"])
        self.error(self.call(worlds.approve_pending_version_endpoint,Request(token=self.token())),409,"EMPTY_DRAFT")

    def test_relation_type_diff(self):
        a=self.create("A")["entity"]["entity_id"]
        b=self.create("B")["entity"]["entity_id"]
        r=self.call(relations.create_relation,Request(token=self.token(),payload={"entity_1":a,"entity_2":b,"relation_type":"friend","color":0,"directed":False}))["relation"]["relation_id"]
        self.call(relations.update_relation,Request(user=2,token=self.token(),relation_id=r,payload={"relation_type":"enemy"}))
        changes=self.call(worlds.get_world_diff_endpoint,Request())["relations"]["modified"][0]["changes"]
        self.assertEqual(changes["relation_type"],{"base":"friend","pending":"enemy"})

    def test_cross_world_version_id_and_bad_release_name(self):
        with self.connect() as conn:
            conn.execute("INSERT INTO worlds (creator_id) VALUES (1)")
            other=conn.execute("INSERT INTO versions (world_id,version_name) VALUES (2,'other') RETURNING version").fetchone()["version"]
        self.error(self.call(worlds.get_world,Request(query={"version":str(other)})),404)
        self.error(self.call(worlds.patch_world,Request(token=self.token(),payload={"version_name":{"bad":"type"}})),400)

    def test_migration_preserves_legacy_images_and_can_be_reapplied(self):
        e=self.create("Images",images=["https://example.test/one.png"])["entity"]["entity_id"]
        self.call(worlds.patch_world,Request(token=self.token(),payload={"version_name":"v2"}))
        self.call(entities.update_entity,Request(token=self.token(),entity_id=e,payload={"images":["https://example.test/two.png"]}))
        migration=(Path(__file__).parents[1]/"database/migrations/006_linear_version_history.sql").read_text()
        with self.connect() as conn:
            expected = [r["image_hash"] for r in conn.execute("SELECT image_hash FROM entities_images WHERE entity_id=%s ORDER BY entity_image_id", (e,)).fetchall()]
            conn.execute("DROP TABLE entity_image_sets")
            conn.execute("ALTER TABLE versions DROP COLUMN revision, DROP COLUMN approved_by, DROP COLUMN approved_at")
            conn.commit()
            conn.execute(migration)
            self.assertEqual(image_hashes(conn.cursor(),e,2),expected)
        # A later empty replacement must remain empty on migration rerun.
        self.call(entities.update_entity,Request(token=self.token(),entity_id=e,payload={"images":[]}))
        with self.connect() as conn:
            conn.execute(migration)
            self.assertEqual(image_hashes(conn.cursor(),e,2),[])



if __name__ == "__main__":
    unittest.main()
