import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes
from version_test_support import VersionServiceUnitMixin

with auth_dependency_fakes():
    from endpoint import worlds


class FakeRequest:
    def __init__(self, payload: Any = None, user_id: int = 1, world_id: str = "1"):
        self._payload = payload
        self.method = "POST"
        self.url = f"http://testserver/worlds/{world_id}/revert"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester")
        self.query_params = {}
        self.path_params = {"world_id": world_id}

    async def json(self) -> Any:
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, results: list[Any] | None = None):
        self.results = list(results) if results else []
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(str(query).split()), params))

    def fetchone(self) -> Any:
        return self.results.pop(0) if self.results else None

    def fetchall(self) -> Any:
        return self.results.pop(0) if self.results else []

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, *args: Any) -> None:
        pass


class FakeConnection:
    def __init__(self, cursor: FakeCursor):
        self.cursor_instance = cursor
        self.commit_count = 0

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def commit(self) -> None:
        self.commit_count += 1

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, *args: Any) -> None:
        pass


class TestRevertWorldVersion(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def _call(
        self,
        payload: Any = None,
        results: list[Any] | None = None,
        user_id: int = 1,
        world_id: str = "1",
    ):
        cursor = FakeCursor(results)
        conn = FakeConnection(cursor)
        req = FakeRequest(payload=payload, user_id=user_id, world_id=world_id)

        with patch.object(worlds.database, "get_db", return_value=conn), \
             patch.object(worlds, "delete_cache_pattern") as mock_cache:
            resp = await worlds.revert_world_version(req)

        return SimpleNamespace(
            response=resp,
            cursor=cursor,
            conn=conn,
            cache=mock_cache,
        )

    async def test_unauthenticated_returns_401(self):
        result = await self._call(payload={"target_version": 1}, user_id=0)
        self.assertEqual(result.response.status_code, 401)

    async def test_invalid_world_id_returns_400(self):
        result = await self._call(payload={"target_version": 1}, world_id="invalid")
        self.assertEqual(result.response.status_code, 400)

    async def test_missing_target_version_returns_400(self):
        result = await self._call(payload={})
        self.assertEqual(result.response.status_code, 400)
        body = json.loads(result.response.body)
        self.assertEqual(body["field"], "target_version")

    async def test_forbidden_for_unauthorized_user(self):
        result = await self._call(
            payload={"target_version": 1},
            results=[{"allowed": False}],
        )
        self.assertEqual(result.response.status_code, 403)

    async def test_world_with_no_versions_returns_409(self):
        result = await self._call(
            payload={"target_version": 1},
            results=[{"allowed": True}, None],
        )
        self.assertEqual(result.response.status_code, 409)

    async def test_target_version_not_found_returns_404(self):
        latest = {"version": 5, "version_name": "v2.0"}
        result = await self._call(
            payload={"target_version": 999},
            results=[{"allowed": True}, latest, None],
        )
        self.assertEqual(result.response.status_code, 404)

    async def test_reverting_to_current_latest_version_returns_400(self):
        latest = {"version": 5, "version_name": "v2.0"}
        target = {"version": 5, "version_name": "v2.0", "notes": "Notes", "version_number": 2}
        result = await self._call(
            payload={"target_version": 5},
            results=[{"allowed": True}, latest, target],
        )
        self.assertEqual(result.response.status_code, 400)
        body = json.loads(result.response.body)
        self.assertIn("Cannot revert to the current latest version", body["error"])

    async def test_revert_auto_generates_version_name_and_notes(self):
        latest = {"version": 5, "version_name": "v2.0"}
        target = {"version": 2, "version_name": "v1.0", "notes": "Init", "version_number": 1}
        # Check name collision -> None (not taken)
        name_check = None
        new_version = {
            "version": 6,
            "version_name": "Revert to v1.0",
            "notes": "Reverted to historical version v1.0 (snapshot #1).",
            "edited_at": "2026-09-12T10:00:00Z",
            "edited_by": 1,
        }
        # h_world_blob and l_world_blob identical
        world_blob = {
            "name": "Midgard",
            "image_hash": "abc",
            "description": "Desc",
            "genre": "Fantasy",
            "tags": ["epic"],
            "is_private": False,
        }
        # entities diff empty, relations diff empty
        results = [
            {"allowed": True},
            latest,
            target,
            name_check,   # check base_name
            name_check,   # verify clean_version_name doesn't exist
            new_version,  # INSERT version RETURNING
            world_blob,   # h_world_blob
            world_blob,   # l_world_blob
            [],           # entities diff
            [],           # relations diff
        ]
        result = await self._call(payload={"target_version": 2}, results=results)
        self.assertEqual(result.response.status_code, 201)
        body = json.loads(result.response.body)
        self.assertEqual(body["version_name"], "Revert to v1.0")
        self.assertEqual(body["world_blob_created"], False)
        self.assertEqual(result.conn.commit_count, 1)
        self.assertEqual(result.cache.call_count, 2)

    async def test_revert_creates_world_blob_when_details_changed(self):
        latest = {"version": 5, "version_name": "v2.0"}
        target = {"version": 2, "version_name": "v1.0", "notes": "Init", "version_number": 1}
        name_check = None
        new_version = {
            "version": 6,
            "version_name": "v3.0",
            "notes": "Custom Notes",
            "edited_at": "2026-09-12T10:00:00Z",
            "edited_by": 1,
        }
        h_world_blob = {
            "name": "Old Midgard",
            "image_hash": "abc",
            "description": "Old lore",
            "genre": "Fantasy",
            "tags": ["old"],
            "is_private": False,
        }
        l_world_blob = {
            "name": "New Midgard",
            "image_hash": "def",
            "description": "New lore",
            "genre": "Sci-Fi",
            "tags": ["cyberpunk"],
            "is_private": True,
        }
        results = [
            {"allowed": True},
            latest,
            target,
            name_check,   # verify custom_version_name doesn't exist
            new_version,  # INSERT version
            h_world_blob,
            l_world_blob,
            [],           # entities diff
            [],           # relations diff
        ]
        result = await self._call(
            payload={"target_version": 2, "version_name": "v3.0", "notes": "Custom Notes"},
            results=results,
        )
        self.assertEqual(result.response.status_code, 201)
        body = json.loads(result.response.body)
        self.assertEqual(body["world_blob_created"], True)

        # Verify INSERT INTO worlds_blobs was executed
        wb_inserts = [q for q, _ in result.cursor.queries if "INSERT INTO worlds_blobs" in q]
        self.assertEqual(len(wb_inserts), 1)

    async def test_revert_restores_modified_entities_and_deactivates_newer_ones(self):
        latest = {"version": 5, "version_name": "v2.0"}
        target = {"version": 2, "version_name": "v1.0", "notes": "Init", "version_number": 1}
        name_check = None
        new_version = {
            "version": 6,
            "version_name": "Revert to v1.0",
            "notes": "Reverted",
            "edited_at": "2026-09-12T10:00:00Z",
            "edited_by": 1,
        }
        h_world_blob = {
            "name": "Midgard",
            "image_hash": None,
            "description": "Desc",
            "genre": "Fantasy",
            "tags": [],
            "is_private": False,
        }
        l_world_blob = h_world_blob

        # Entity 10: existed at target (v1), but modified at v3 (latest)
        ent10 = {
            "entity_id": 10,
            "h_name": "Thor",
            "h_description": "God of Thunder",
            "h_tags": ["god"],
            "h_entity_type": "character",
            "h_glyph_shape": "circle",
            "h_glyph_color": 16711680,
            "h_is_active": True,
            "h_blob_version": 1,
            "l_name": "Thor Odinson",
            "l_description": "God of Hammers",
            "l_tags": ["hero"],
            "l_entity_type": "character",
            "l_glyph_shape": "circle",
            "l_glyph_color": 16711680,
            "l_is_active": True,
            "l_blob_version": 3,
        }
        # Entity 20: created at v4 (after target v2)
        ent20 = {
            "entity_id": 20,
            "h_name": None,
            "h_description": None,
            "h_tags": None,
            "h_entity_type": None,
            "h_glyph_shape": None,
            "h_glyph_color": None,
            "h_is_active": None,
            "h_blob_version": None,
            "l_name": "Loki Variant",
            "l_description": "New character",
            "l_tags": ["trickster"],
            "l_entity_type": "character",
            "l_glyph_shape": "square",
            "l_glyph_color": 65280,
            "l_is_active": True,
            "l_blob_version": 4,
        }
        # Entity 30: unchanged since target v1
        ent30 = {
            "entity_id": 30,
            "h_name": "Odin",
            "h_description": "Allfather",
            "h_tags": ["king"],
            "h_entity_type": "character",
            "h_glyph_shape": "star",
            "h_glyph_color": 16776960,
            "h_is_active": True,
            "h_blob_version": 1,
            "l_name": "Odin",
            "l_description": "Allfather",
            "l_tags": ["king"],
            "l_entity_type": "character",
            "l_glyph_shape": "star",
            "l_glyph_color": 16776960,
            "l_is_active": True,
            "l_blob_version": 1,
        }

        results = [
            {"allowed": True},
            latest,
            target,
            name_check,
            name_check,
            new_version,
            h_world_blob,
            l_world_blob,
            [ent10, ent20, ent30],
            [],  # relations diff
        ]
        result = await self._call(payload={"target_version": 2}, results=results)
        self.assertEqual(result.response.status_code, 201)
        body = json.loads(result.response.body)
        self.assertEqual(body["created_entities_count"], 1)     # Thor restored
        self.assertEqual(body["deactivated_entities_count"], 1) # Loki deactivated

        # Check queries executed
        eb_inserts = [
            (q, params) for q, params in result.cursor.queries
            if "INSERT INTO entities_blobs" in q
        ]
        self.assertEqual(len(eb_inserts), 2)
        # First was ent10 restored with is_active = TRUE
        self.assertEqual(eb_inserts[0][1][0], 10)
        self.assertEqual(eb_inserts[0][1][2], "Thor")
        # Second was ent20 deactivated with is_active = FALSE
        self.assertEqual(eb_inserts[1][1][0], 20)
        self.assertEqual(eb_inserts[1][1][2], "Loki Variant")

        # Verify entities diff query uses valid view aliases and column names
        entity_diff_queries = [
            q for q, _ in result.cursor.queries
            if "FROM latest_entities le" in q
        ]
        self.assertEqual(len(entity_diff_queries), 1)
        self.assertNotIn("l_eb.", entity_diff_queries[0])
        self.assertNotIn("SELECT e.entity_id", entity_diff_queries[0])
        self.assertIn("SELECT le.entity_id", entity_diff_queries[0])
        self.assertIn("le.blob_version AS l_blob_version", entity_diff_queries[0])

    async def test_revert_custom_name_conflict_returns_409(self):
        latest = {"version": 5, "version_name": "v2.0"}
        target = {"version": 2, "version_name": "v1.0", "notes": "Init", "version_number": 1}
        name_exists = {"1": 1}
        results = [
            {"allowed": True},
            latest,
            target,
            name_exists, # Name already exists
        ]
        result = await self._call(
            payload={"target_version": 2, "version_name": "v1.0"},
            results=results,
        )
        self.assertEqual(result.response.status_code, 409)
        body = json.loads(result.response.body)
        self.assertEqual(body["field"], "version_name")


if __name__ == "__main__":
    unittest.main()
