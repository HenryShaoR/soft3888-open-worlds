import json
import os
import sys
import unittest
from unittest.mock import patch

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes
from version_test_support import VersionServiceUnitMixin

with auth_dependency_fakes():
    from endpoint import worlds
    from tests.test_worlds import FakeRequest, FakeCursor, FakeConnection


class ComputeWorldDiffTest(unittest.TestCase):
    def test_no_pending_version_returns_small_result_without_queries(self):
        cursor = FakeCursor()
        with patch.object(worlds, "get_pending_version", return_value=None):
            self.assertEqual(worlds.compute_world_diff(cursor, 42), {"has_pending": False})
        self.assertEqual(cursor.queries, [])

    def test_diff_reports_world_entity_image_and_relationship_changes(self):
        entity_rows = [
            {"entity_id": 1, "name": "Added", "description": "new", "tags": None,
             "entity_type": "character", "glyph_shape": "circle", "glyph_color": "red",
             "is_active": True, "p_active": False},
            {"entity_id": 2, "name": "Removed", "description": "gone", "tags": [],
             "entity_type": "place", "glyph_shape": "square", "glyph_color": "blue",
             "is_active": False, "p_active": True, "p_name": "Old Removed", "p_entity_type": "location"},
            {"entity_id": 3, "name": "Changed", "description": "new description", "tags": ["new"],
             "entity_type": "character", "glyph_shape": "star", "glyph_color": "green",
             "is_active": True, "p_active": True, "p_name": "Before", "p_description": "old description",
             "p_tags": ["old"], "p_entity_type": "character", "p_glyph_shape": "circle",
             "p_glyph_color": "green"},
            {"entity_id": 4, "name": "Unchanged", "description": "same", "tags": [],
             "entity_type": "object", "glyph_shape": "circle", "glyph_color": "gray",
             "is_active": True, "p_active": True, "p_name": "Unchanged", "p_description": "same",
             "p_tags": [], "p_entity_type": "object", "p_glyph_shape": "circle", "p_glyph_color": "gray"},
            {"entity_id": 5, "name": "Inactive", "description": "same", "tags": [],
             "entity_type": "object", "glyph_shape": "circle", "glyph_color": "gray",
             "is_active": False, "p_active": False},
        ]
        relation_rows = [
            {"relation_id": 10, "relation_type": "owns", "directed": True, "color": "red",
             "is_active": True, "p_active": False, "entity_1": 1, "entity_2": 2,
             "e1_name": "One", "e2_name": "Two", "p_relation_type": None},
            {"relation_id": 11, "relation_type": "connects", "directed": False, "color": "blue",
             "is_active": False, "p_active": True, "entity_1": 2, "entity_2": 3,
             "e1_name": "Two", "e2_name": "Three", "p_relation_type": "connects"},
            {"relation_id": 12, "relation_type": "leads", "directed": True, "color": "green",
             "is_active": True, "p_active": True, "entity_1": 3, "entity_2": 4,
             "e1_name": "Three", "e2_name": "Four", "p_relation_type": "knows",
             "p_directed": False, "p_color": "gray"},
            {"relation_id": 13, "relation_type": "knows", "directed": True, "color": "gray",
             "is_active": True, "p_active": True, "entity_1": 4, "entity_2": 5,
             "e1_name": "Four", "e2_name": "Five", "p_relation_type": "knows",
             "p_directed": True, "p_color": "gray"},
            {"relation_id": 14, "relation_type": "", "directed": False, "color": "gray",
             "is_active": True, "p_active": False, "entity_1": 5, "entity_2": 6,
             "e1_name": None, "e2_name": "Six", "p_relation_type": "legacy"},
        ]
        cursor = FakeCursor(fetch_results=[
            {"name": "New World", "p_name": "Old World", "description": "same", "p_description": "same",
             "genre": "fantasy", "p_genre": "fantasy", "tags": ["new"], "p_tags": ["old"],
             "is_private": False, "p_is_private": False, "image_hash": "new-image", "p_image_hash": "old-image"},
            entity_rows,
            relation_rows,
        ])
        pending = {"version": 2, "version_name": "Pending Review", "revision": 7, "is_approved": False}
        image_sets = {(1, 2): ["added-image"], (3, 1): ["old-image"], (3, 2): ["new-image"],
                      (4, 1): [], (4, 2): []}

        with patch.object(worlds, "get_pending_version", return_value=pending), \
             patch.object(worlds, "get_latest_approved_version", return_value={"version": 1}), \
             patch.object(worlds, "image_hashes", side_effect=lambda _cur, entity_id, version: image_sets[(entity_id, version)]):
            result = worlds.compute_world_diff(cursor, 42)

        self.assertTrue(result["has_pending"])
        self.assertTrue(result["has_changes"])
        self.assertTrue(result["world_changed"])
        self.assertEqual(result["world"]["name"], {"base": "Old World", "pending": "New World"})
        self.assertEqual(result["world"]["tags"], {"base": ["old"], "pending": ["new"]})
        self.assertEqual(result["entities"]["added"][0]["tags"], [])
        self.assertEqual(result["entities"]["added"][0]["images"], ["added-image"])
        self.assertEqual(result["entities"]["deleted"][0]["name"], "Old Removed")
        self.assertEqual(result["entities"]["deleted"][0]["entity_type"], "location")
        changed_entity = result["entities"]["modified"][0]
        self.assertEqual(changed_entity["changes"]["name"], {"base": "Before", "pending": "Changed"})
        self.assertEqual(changed_entity["changes"]["images"], {"base": ["old-image"], "pending": ["new-image"]})
        self.assertEqual(len(result["entities"]["modified"]), 1)  # unchanged entity omitted
        self.assertEqual(len(result["relations"]["added"]), 2)
        self.assertEqual(result["relations"]["added"][1]["relation_type"], "legacy")
        self.assertEqual(result["relations"]["deleted"][0]["relation_id"], 11)
        self.assertEqual(result["relations"]["modified"][0]["changes"]["directed"], {"base": False, "pending": True})
        self.assertEqual(len(result["relations"]["modified"]), 1)  # unchanged relation omitted

    def test_empty_pending_snapshot_uses_version_zero_and_reports_no_changes(self):
        cursor = FakeCursor(fetch_results=[None, [], []])
        pending = {"version": 1, "version_name": "Pending Review", "revision": 1,
                   "is_approved": False, "notes": "", "edited_at": None, "edited_by": None}
        with patch.object(worlds, "get_pending_version", return_value=pending), \
             patch.object(worlds, "get_latest_approved_version", return_value=None):
            result = worlds.compute_world_diff(cursor, 5)
        self.assertEqual(result["base_version"], 0)
        self.assertEqual(result["world"], {})
        self.assertFalse(result["has_changes"])
        self.assertFalse(result["world_changed"])


class VersionDiffEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_get_diff_requires_auth(self):
        req = FakeRequest(user_id=None, path_params={"world_id": "42"})
        res = await worlds.get_world_diff_endpoint(request=req)
        self.assertEqual(res.status_code, 401)

    async def test_get_diff_requires_edit_access(self):
        cursor = FakeCursor(fetch_results=[{"can_edit": False}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=2, path_params={"world_id": "42"})
        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.get_world_diff_endpoint(request=req)
        self.assertEqual(res.status_code, 403)

    async def test_get_diff_success(self):
        cursor = FakeCursor(fetch_results=[{"can_edit": True}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        fake_diff = {
            "has_pending": True,
            "base_version": 1,
            "pending_version": 2,
            "world_changed": True,
            "entities": {"added": [], "modified": [], "deleted": []},
            "relations": {"added": [], "modified": [], "deleted": []},
        }

        with patch.object(worlds.database, "get_db", return_value=conn), \
             patch.object(worlds, "compute_world_diff", return_value=fake_diff):
            res = await worlds.get_world_diff_endpoint(request=req)

        self.assertEqual(res, fake_diff)


class VersionApproveEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_approve_forbidden_for_non_creator(self):
        # World creator is 1, requester is 2
        cursor = FakeCursor(fetch_results=[{"creator_id": 1}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=2, path_params={"world_id": "42"}, payload={})

        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.approve_pending_version_endpoint(request=req)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(json.loads(res.body), {"error": "Only the world owner can approve pending versions"})

    async def test_approve_forbidden_for_collaborator(self):
        # Even if requester is a collaborator with edit permissions, non-creator is blocked
        cursor = FakeCursor(fetch_results=[{"creator_id": 10}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id="25", path_params={"world_id": "42"}, payload={"version_name": "v2.0"})

        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.approve_pending_version_endpoint(request=req)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(json.loads(res.body), {"error": "Only the world owner can approve pending versions"})

    async def test_approve_no_pending_version_is_404(self):
        # World creator is 1, requester is 1, but no pending version found
        cursor = FakeCursor(fetch_results=[{"creator_id": 1}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"}, payload={})

        with patch.object(worlds.database, "get_db", return_value=conn), \
             patch.object(worlds, "get_pending_version", return_value=None):
            res = await worlds.approve_pending_version_endpoint(request=req)
        self.assertEqual(res.status_code, 404)
        self.assertEqual(json.loads(res.body), {"error": "No pending version found to approve"})

    async def test_approve_success(self):
        approved_row = {
            "version": 3,
            "version_name": "v1.1",
            "notes": "Approved collaborator changes",
            "edited_at": "2026-10-13",
            "edited_by": 1,
            "is_approved": True,
        }
        cursor = FakeCursor(fetch_results=[
            {"creator_id": 1},  # world check
            None,                # graph validation
            None,                # duplicate version name check (returns None -> no conflict)
            approved_row,        # RETURNING on UPDATE
        ])
        conn = FakeConnection(cursor)
        req = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"version_name": "v1.1", "notes": "Approved collaborator changes"},
        )

        fake_pending = {"version": 3, "version_name": "Pending Review", "notes": ""}

        with patch.object(worlds.database, "get_db", return_value=conn), \
             patch.object(worlds, "get_pending_version", return_value=fake_pending), \
             patch.object(worlds, "compute_world_diff", return_value={"has_changes": True}), \
             patch.object(worlds, "delete_cache_pattern"):
            res = await worlds.approve_pending_version_endpoint(request=req)

        self.assertEqual(res["approved"], True)
        self.assertEqual(res["version"], approved_row)
        self.assertEqual(conn.commit_count, 1)


class VersionDiscardEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_discard_forbidden_for_non_creator(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 1}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=2, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.discard_pending_version_endpoint(request=req)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(json.loads(res.body), {"error": "Only the world owner can discard pending versions"})

    async def test_discard_no_pending_version_is_404(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 1}, None])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.discard_pending_version_endpoint(request=req)
        self.assertEqual(res.status_code, 404)

    async def test_discard_success(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 1}, {"version": 3}, {"version": 1}, {"version": 1}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=conn), \
             patch.object(worlds, "delete_cache_pattern"):
            res = await worlds.discard_pending_version_endpoint(request=req)

        self.assertEqual(res["discarded"], True)
        self.assertEqual(conn.commit_count, 1)


class OwnerPendingModificationTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_owner_patch_world_rejects_version_name_when_pending_exists(self):
        cursor = FakeCursor(fetch_results=[
            {"creator_id": 1, "can_edit": True},
            {"version": 1, "version_name": "v1.0", "name": "Realm"},
        ])
        cursor.pending_version = {"version": 2, "version_name": "Pending Review", "notes": ""}
        conn = FakeConnection(cursor)
        req = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"name": "New Name", "version_name": "v1.1"},
        )
        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.patch_world(request=req)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(json.loads(res.body)["code"], "PENDING_EXISTS")

    async def test_owner_revert_blocked_when_pending_exists(self):
        cursor = FakeCursor(fetch_results=[
            {"allowed": True},
            {"creator_id": 1},
        ])
        cursor.pending_version = {"version": 2, "version_name": "Pending Review", "notes": ""}
        conn = FakeConnection(cursor)
        req = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"target_version": 1},
        )
        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.revert_world_version(request=req)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(json.loads(res.body)["code"], "PENDING_EXISTS")

    async def test_collaborator_revert_blocked(self):
        cursor = FakeCursor(fetch_results=[{"allowed": True}])
        cursor.world_creator = {"creator_id": 1}
        conn = FakeConnection(cursor)
        req = FakeRequest(
            user_id=2,  # Collaborator
            path_params={"world_id": "42"},
            payload={"target_version": 1},
        )
        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.revert_world_version(request=req)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(json.loads(res.body)["code"], "OWNER_REQUIRED")

    async def test_revert_pending_draft_blocked(self):
        cursor = FakeCursor(fetch_results=[{"allowed": True}])
        cursor.world_creator = {"creator_id": 1}
        conn = FakeConnection(cursor)
        req = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"target_version": "pending"},
        )
        with patch.object(worlds.database, "get_db", return_value=conn):
            res = await worlds.revert_world_version(request=req)
        self.assertEqual(res.status_code, 400)
        self.assertIn("Cannot revert to a pending draft", json.loads(res.body)["error"])


if __name__ == "__main__":
    unittest.main()

