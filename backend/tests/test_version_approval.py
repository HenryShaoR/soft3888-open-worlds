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

