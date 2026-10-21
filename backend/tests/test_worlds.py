import json
import hashlib
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi import BackgroundTasks
from fastapi.responses import JSONResponse
from psycopg import sql

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes
from version_test_support import VersionServiceUnitMixin

with auth_dependency_fakes():
    from endpoint import worlds


class WorldImageRegistrationTest(unittest.TestCase):
    def test_empty_cover_is_not_registered_or_uploaded(self):
        for source in (None, "", "  "):
            cursor = FakeCursor()
            with self.subTest(source=source), patch.object(worlds, "store_image") as store:
                self.assertIsNone(worlds.get_or_create_image_hash(cursor, source, 7))
            self.assertEqual(cursor.queries, [])
            store.assert_not_called()

    def test_base64_cover_is_compressed_and_registered_by_content_hash(self):
        cursor = FakeCursor()
        source = "data:image/png;base64,dGVzdA=="
        compressed = b"compressed-webp"
        digest = hashlib.sha256(compressed).hexdigest()
        with patch.object(worlds, "process_and_compress_image", return_value=(compressed, 10, 10)) as compress, \
                patch.object(worlds, "store_image") as store:
            result = worlds.get_or_create_image_hash(cursor, source, 7)
        self.assertEqual(result, digest)
        compress.assert_called_once_with(source)
        store.assert_called_once_with(key=f"images/{digest}.webp", data=compressed, content_type="image/webp")
        self.assertEqual(cursor.queries[0][1], (digest, f"images/{digest}.webp", 7))

    def test_existing_storage_key_reuses_registered_image(self):
        cursor = FakeCursor(fetch_results=[{"image_hash": "existing-hash"}])
        with patch.object(worlds, "store_image") as store:
            result = worlds.get_or_create_image_hash(cursor, "images/cover.webp", 7)
        self.assertEqual(result, "existing-hash")
        self.assertEqual(len(cursor.queries), 1)
        store.assert_not_called()

    def test_new_storage_keys_register_without_reuploading(self):
        for key, digest in ((f"images/{'a' * 64}.webp", "a" * 64),
                            ("images/legacy.webp", hashlib.sha256(b"images/legacy.webp").hexdigest())):
            cursor = FakeCursor(fetch_results=[None])
            with self.subTest(key=key), patch.object(worlds, "store_image") as store:
                result = worlds.get_or_create_image_hash(cursor, key, 7)
            self.assertEqual(result, digest)
            self.assertEqual(cursor.queries[-1][1], (digest, key, 7))
            self.assertIn("ON CONFLICT", cursor.queries[-1][0])
            store.assert_not_called()


class FakeRequest:
    def __init__(
        self,
        payload: dict[str, Any] | None = None,
        user_id: int | None = 1,
        query_params: dict[str, str] | None = None,
        path_params: dict[str, Any] | None = None,
    ):
        self._payload = payload or {}
        self.method = "POST" if payload else "GET"
        self.url = "http://testserver/worlds"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="testcreator")
        self.query_params = query_params or {}
        self.path_params = path_params or {}

    async def json(self) -> dict[str, Any]:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(
        self,
        returned_world: dict[str, Any] | None = None,
        returned_worlds: list[dict[str, Any]] | None = None,
        fetch_results: list[dict[str, Any] | None] | None = None,
    ):
        self.returned_world = returned_world
        self.returned_worlds = returned_worlds if returned_worlds is not None else []
        self.fetch_results = list(fetch_results) if fetch_results is not None else None
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        if isinstance(query, sql.Composable):
            sql_text = query.as_string(None)
        else:
            sql_text = str(query)
        self.queries.append((" ".join(sql_text.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if self.fetch_results is not None:
            res = self.fetch_results.pop(0) if self.fetch_results else None
            if res is not None and isinstance(res, dict):
                res.setdefault("revision", 0)
                res.setdefault("is_approved", True)
                res.setdefault("can_view", True)
                res.setdefault("can_edit", True)
                res.setdefault("can_delete", True)
            return res
        if self.returned_world is not None and isinstance(self.returned_world, dict):
            res = dict(self.returned_world)
            res.setdefault("version", 1)
            res.setdefault("revision", 0)
            res.setdefault("is_approved", True)
            res.setdefault("can_view", True)
            res.setdefault("can_edit", True)
            res.setdefault("can_delete", True)
            return res
        return self.returned_world

    def fetchall(self) -> list[dict[str, Any]]:
        if self.fetch_results and isinstance(self.fetch_results[0], list):
            return self.fetch_results.pop(0)
        return self.returned_worlds


    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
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

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class CreateWorldEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_create_world_success_with_genre(self):
        world_meta = {
            "world_id": 101,
            "creator_id": 1,
            "views": 0,
            "created_at": "2026-08-24T00:00:00",
            "updated_at": "2026-08-24T00:00:00",
        }
        version_meta = {
            "version": 1,
            "version_name": "v1.0",
            "notes": "Initial version",
            "edited_at": "2026-08-24T00:00:00",
            "edited_by": 1,
        }
        world_blob = {
            "name": "Aethelgard",
            "image_hash": "hash_abc",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "is_private": False,
        }
        cursor = FakeCursor(fetch_results=[world_meta, version_meta, world_blob])
        connection = FakeConnection(cursor)

        payload = {
            "name": "Aethelgard",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "image_url": "https://example.com/aethelgard.webp",
            "is_private": False,
        }
        request = FakeRequest(payload=payload, user_id=1)

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.create_world(request=request)

        expected_world = {
            "world_id": 101,
            "creator_id": 1,
            "views": 0,
            "created_at": "2026-08-24T00:00:00",
            "updated_at": "2026-08-24T00:00:00",
            "version": 1,
            "version_name": "v1.0",
            "name": "Aethelgard",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "image_hash": "hash_abc",
            "image_url": "https://example.com/aethelgard.webp",
            "is_private": False,
        }

        expected_world["version_context"] = {
            "version": 1, "revision": 0, "is_approved": True, "write_token": '"101:1:0"',
        }
        self.assertEqual(response, {"world": expected_world})
        self.assertEqual(len(cursor.queries), 4)  # images, worlds, versions, worlds_blobs
        self.assertIn("INSERT INTO images", cursor.queries[0][0])
        self.assertIn("INSERT INTO worlds", cursor.queries[1][0])
        self.assertIn("INSERT INTO versions", cursor.queries[2][0])
        self.assertIn("INSERT INTO worlds_blobs", cursor.queries[3][0])
        self.assertEqual(connection.commit_count, 1)

    async def test_create_world_without_image_or_generation_prompt(self):
        for image_fields in ({}, {"image_url": None}):
            with self.subTest(image_fields=image_fields):
                payload = {
                    "name": "Moonsea", "description": "Twin moons above a sea",
                    "genre": "Fantasy", "tags": ["Magic"], "is_private": False,
                    **image_fields,
                }
                cursor = FakeCursor(fetch_results=[
                    {"world_id": 101, "creator_id": 1, "views": 0, "created_at": "today", "updated_at": "today"},
                    {"version": 1, "version_name": "v1.0"},
                    {**payload, "image_hash": None},
                ])
                connection = FakeConnection(cursor)
                with patch.object(worlds.database, "get_db", return_value=connection), \
                        patch.object(worlds, "get_or_create_image_hash") as register_image:
                    response = await worlds.create_world(FakeRequest(payload=payload))
                self.assertEqual(response["world"]["world_id"], 101)
                self.assertIsNone(response["world"]["image_url"])
                self.assertEqual(connection.commit_count, 1)
                register_image.assert_not_called()

    async def test_create_world_missing_required_field(self):
        payload = {
            "name": "Incomplete World",
            # missing description, tags, is_private, etc.
        }
        request = FakeRequest(payload=payload, user_id=1)

        response = await worlds.create_world(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_create_world_returns_401_for_guest_user(self):
        request = FakeRequest(payload={"name": "Guest Draft"}, user_id=None)

        response = await worlds.create_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "You are not logged in"})


class GetWorldEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_get_world_success(self):
        world_row = {
            "world_id": 42,
            "creator_id": 1,
            "views": 10,
            "created_at": "2026-08-21T01:00:00",
            "updated_at": "2026-08-21T01:00:00",
            "version": 1,
            "version_name": "v1.0",
            "version_notes": "Initial version",
            "version_edited_at": "2026-08-21T01:00:00",
            "version_edited_by": 1,
            "name": "Aethelgard",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "image_hash": "hash_123",
            "image_url": "https://example.com/img.jpg",
            "is_private": False,
            "creator_username": "alice",
            "likes": 5,
            "is_liked": False,
        }
        cursor = FakeCursor(returned_world=world_row)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertEqual(response["world"]["views"], 11)
        self.assertEqual(response["world"]["creator_username"], "alice")
        sql_query, params = cursor.queries[0]
        self.assertIn("creator_username", sql_query)
        self.assertIn("LEFT JOIN users", sql_query)
        self.assertIn("INNER JOIN LATERAL", sql_query)
        self.assertEqual(params, (1, 1, 1, 1, 42))

        # The client needs this to offer editing to collaborators, not just the creator
        permission_query, permission_params = cursor.queries[1]
        self.assertIn("check_world_access(%s, %s, 'edit')", permission_query)
        self.assertEqual(permission_params, (42, 1))
        self.assertIs(response["world"]["can_edit"], True)

        update_query, update_params = cursor.queries[2]
        self.assertIn("UPDATE worlds", update_query)
        self.assertIn("SET views = views + 1", update_query)
        self.assertEqual(update_params, (42,))

        # Browsing history feeds tag affinity; worlds_viewers grants access to
        # private worlds and must never be written by simply reading one.
        history_query, history_params = cursor.queries[3]
        self.assertIn("INSERT INTO worlds_view_history", history_query)
        self.assertNotIn("worlds_viewers", history_query)
        self.assertEqual(history_params, (42, 1))

        self.assertEqual(connection.commit_count, 1)

    async def test_get_world_with_version_query_param_int(self):
        world_row = {
            "world_id": 42,
            "creator_id": 1,
            "views": 5,
            "created_at": "2026-08-21T01:00:00",
            "updated_at": "2026-08-21T01:00:00",
            "version": 1,
            "version_name": "v1.0",
            "name": "Aethelgard v1.0",
            "description": "# Old Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy"],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
            "creator_username": "alice",
            "likes": 2,
            "is_liked": False,
        }
        cursor = FakeCursor(returned_world=world_row)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"}, query_params={"version": "1"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertEqual(response["world"]["name"], "Aethelgard v1.0")
        sql_query, params = cursor.queries[0]
        self.assertIn("v.version = %s", sql_query)
        self.assertEqual(params, (1, 1, 1, 1, 42))

    async def test_get_world_with_version_query_param_string(self):
        world_row = {
            "world_id": 42,
            "creator_id": 1,
            "views": 5,
            "created_at": "2026-08-21T01:00:00",
            "updated_at": "2026-08-21T01:00:00",
            "version": 1,
            "version_name": "v1.0",
            "name": "Aethelgard v1.0",
            "description": "# Old Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy"],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
            "creator_username": "alice",
            "likes": 2,
            "is_liked": False,
        }
        cursor = FakeCursor(returned_world=world_row)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"}, query_params={"version": "v1.0"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertEqual(response["world"]["name"], "Aethelgard v1.0")
        sql_query, params = cursor.queries[0]
        self.assertIn("v.version = %s", sql_query)
        self.assertEqual(params, (1, 1, 1, 1, 42))

    async def test_get_world_missing_or_invalid_id(self):
        request_missing = FakeRequest(user_id=1, path_params={})
        response = await worlds.get_world(request=request_missing)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Missing/invalid world ID"})

        request_invalid = FakeRequest(user_id=1, path_params={"world_id": "invalid_id"})
        response = await worlds.get_world(request=request_invalid)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Missing/invalid world ID"})

    async def test_get_world_not_found(self):
        cursor = FakeCursor(returned_world=None)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "999"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(json.loads(response.body), {"error": "Unable to find the world"})

    async def test_get_world_forbidden_for_other_user(self):
        world_row = {
            "world_id": 42,
            "name": "Secret World",
            "creator_id": 99,
            "is_private": True,
            "views": 0,
            "can_view": False,
        }
        cursor = FakeCursor(fetch_results=[world_row])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            json.loads(response.body),
            {"error": "You are not authorized to access this world"},
        )

    async def test_get_world_allows_guest_to_access_public_world(self):
        world_row = {
            "world_id": 42,
            "name": "Public World",
            "creator_id": 99,
            "is_private": False,
            "views": 5,
        }
        cursor = FakeCursor(returned_world=world_row)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=None, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertEqual(response["world"]["views"], 6)
        self.assertEqual(response["world"]["name"], "Public World")

    async def test_get_world_forbids_guest_from_private_world(self):
        world_row = {
            "world_id": 42,
            "name": "Private World",
            "creator_id": 99,
            "is_private": True,
            "can_view": False,
        }
        cursor = FakeCursor(fetch_results=[world_row])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=None, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            json.loads(response.body),
            {"error": "You are not authorized to access this world"},
        )


class GetWorldVersionsEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_get_world_versions_success(self):
        versions_rows = [
            {
                "version": 2,
                "version_name": "v2.0",
                "notes": "Added new factions",
                "edited_at": "2026-08-24T02:00:00",
                "edited_by": 1,
                "edited_by_username": "alice",
                "snapshot_name": "Aethelgard v2.0",
                "snapshot_description": "Expanded lore",
                "snapshot_genre": "Fantasy",
                "snapshot_tags": ["Fantasy", "Magic"],
                "image_hash": "hash_2",
                "image_url": "https://example.com/v2.png",
            },
            {
                "version": 1,
                "version_name": "v1.0",
                "notes": "Initial release",
                "edited_at": "2026-08-21T01:00:00",
                "edited_by": 1,
                "edited_by_username": "alice",
                "snapshot_name": "Aethelgard v1.0",
                "snapshot_description": "Initial lore",
                "snapshot_genre": "Fantasy",
                "snapshot_tags": ["Fantasy"],
                "image_hash": None,
                "image_url": None,
            },
        ]
        cursor = FakeCursor(fetch_results=[{"can_view": True}], returned_worlds=versions_rows)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_versions(request=request)

        self.assertIn("versions", response)
        self.assertEqual(len(response["versions"]), 2)
        self.assertEqual(response["versions"][0]["version_name"], "v2.0")
        self.assertEqual(response["versions"][1]["version_name"], "v1.0")

    async def test_get_world_versions_not_found(self):
        cursor = FakeCursor(fetch_results=[None])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "999"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_versions(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(json.loads(response.body), {"error": "Unable to find the world"})

    async def test_get_world_versions_private_forbidden(self):
        cursor = FakeCursor(fetch_results=[{"can_view": False}])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_versions(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(json.loads(response.body), {"error": "You are not authorized to access this world"})

    async def test_get_world_versions_missing_or_invalid_id(self):
        request_missing = FakeRequest(user_id=1, path_params={})
        response = await worlds.get_world_versions(request=request_missing)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Missing/invalid world ID"})


class GetWorldsEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_similar_world_lookup_requires_access_to_source_world(self):
        cursor = FakeCursor(fetch_results=[None])
        with patch.object(worlds.database, "get_db", return_value=FakeConnection(cursor)):
            response = await worlds.get_worlds(request=FakeRequest(user_id=7, query_params={"similar_to": "42"}))
        self.assertEqual(response.status_code, 404)
        self.assertEqual(len(cursor.queries), 1)
        self.assertEqual(cursor.queries[0][1], (42, 7))
        self.assertIn("check_world_access", cursor.queries[0][0])

    async def test_similar_world_lookup_normalizes_source_tags(self):
        for tags, expected in ((None, "[]"), ('["magic"]', '["magic"]'), (["magic"], '["magic"]')):
            cursor = FakeCursor(fetch_results=[{"genre": None, "tags": tags}, []])
            with self.subTest(tags=tags), patch.object(worlds.database, "get_db", return_value=FakeConnection(cursor)):
                response = await worlds.get_worlds(request=FakeRequest(query_params={"similar_to": "42"}))
            self.assertEqual(response["worlds"], [])
            self.assertIn(expected, cursor.queries[-1][1])
            self.assertIn("world_similarity", cursor.queries[-1][0])

    async def test_similarity_order_requires_source_and_invalid_order_is_rejected(self):
        for params in ({"order_by": '["similarity"]'}, {"order": "sideways"}):
            with self.subTest(params=params), patch.object(worlds.database, "get_db") as db:
                response = await worlds.get_worlds(request=FakeRequest(query_params=params))
            self.assertEqual(response.status_code, 400)
            db.assert_not_called()

    async def test_get_worlds_default_parameters(self):
        worlds_rows = [
            {
                "world_id": 1,
                "name": "Neo-Tokyo",
                "creator_id": 1,
                "username": "testcreator",
                "description": "Cyberpunk city",
                "tags": ["Cyberpunk"],
                "genre": "Sci-Fi",
                "image_hash": "hash_city",
                "image_url": "https://example.com/city.png",
                "is_private": False,
                "created_at": "2026-08-21T01:00:00",
                "updated_at": "2026-08-21T01:00:00",
                "views": 42,
                "likes": 5,
                "version": 1,
                "version_name": "v1.0",
                "relevance": 0,
            }
        ]
        cursor = FakeCursor(returned_worlds=worlds_rows)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, query_params={})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": worlds_rows})
        self.assertEqual(len(cursor.queries), 1)
        sql_query, params = cursor.queries[0]

        self.assertIn("SELECT w.creator_id", sql_query)
        self.assertIn("FROM worlds w", sql_query)
        self.assertIn("relevance", sql_query)
        self.assertIn("similarity(wb.name", sql_query)
        self.assertIn("ORDER BY relevance DESC, likes DESC", sql_query)
        self.assertIn("LIMIT %s OFFSET %s", sql_query)

        expected_params = (
            1,       # requester user_id for is_liked
            1,       # requester user_id for last_viewed_at
            "",      # relevance keyword check
            "",      # similarity name
            "",      # similarity tags
            1,       # requester user_id for can_view
            -1,      # creator_id default (-1)
            -1,      # creator_id default (-1)
            "",      # keyword check %s = ''
            "",      # name ILIKE keyword
            "",      # tag ILIKE keyword
            "",      # genre default %s = ''
            "",      # genre default %s
            "[]",    # tags JSON default
            "[]",    # tags JSON default
            "[]",    # tags JSON matched against genre
            10,      # max_results default
            0,       # offset default
        )
        self.assertEqual(params, expected_params)

    async def test_get_worlds_with_all_filters(self):
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        query_params = {
            "creator_id": "7",
            "name": "Eldoria",
            "genre": "Fantasy",
            "tags": '["Magic", "High Magic"]',
            "order_by": '["views", "likes"]',
            "order": "asc",
            "offset": "20",
            "max_results": "50",
        }
        request = FakeRequest(user_id=3, query_params=query_params)

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        self.assertEqual(len(cursor.queries), 1)
        sql_query, params = cursor.queries[0]

        self.assertIn("ORDER BY w.views ASC, likes ASC", sql_query)

        expected_params = (
            3,
            3,
            "Eldoria",
            "Eldoria",
            "Eldoria",
            3,
            7,
            7,
            "Eldoria",
            "Eldoria",
            "Eldoria",
            "Fantasy",
            "Fantasy",
            '["Magic", "High Magic"]',
            '["Magic", "High Magic"]',
            '["Magic", "High Magic"]',
            50,
            20,
        )
        self.assertEqual(params, expected_params)

    async def test_get_worlds_for_one_creator_stays_access_gated(self):
        """The exact call the creator profile page makes for a creator's realms."""
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        query_params = {
            "creator_id": "7",
            "order_by": '["updated_at"]',
            "order": "desc",
            "max_results": "120",
        }
        request = FakeRequest(user_id=3, query_params=query_params)

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        sql_query, params = cursor.queries[0]

        self.assertIn("ORDER BY w.updated_at DESC", sql_query)
        # A stranger browsing a creator's page must never be handed their
        # private realms, so the listing stays behind check_world_access.
        self.assertIn("WHERE check_world_access(w.world_id, %s, 'view')", sql_query)
        self.assertIn("AND (%s = -1 OR w.creator_id = %s)", sql_query)

        expected_params = (
            3,       # viewer, for is_liked
            3,       # viewer, for last_viewed_at
            "",      # relevance keyword check
            "",      # similarity name
            "",      # similarity tags
            3,       # viewer, for check_world_access
            7,       # creator_id sentinel check
            7,       # creator_id filter
            "",      # keyword check
            "",      # name ILIKE keyword
            "",      # tag ILIKE keyword
            "",      # genre check
            "",      # genre filter
            "[]",    # tags JSON
            "[]",    # tags JSON
            "[]",    # tags JSON matched against genre
            120,     # max_results
            0,       # offset default
        )
        self.assertEqual(params, expected_params)

    async def test_get_worlds_order_by_allowed_fields(self):
        allowed_fields = [
            "relevance",
            "likes",
            "views",
            "created_at",
            "updated_at",
            "name",
            "last_viewed_at",
        ]
        for field in allowed_fields:
            cursor = FakeCursor(returned_worlds=[])
            connection = FakeConnection(cursor)
            request = FakeRequest(
                user_id=1,
                query_params={"order_by": json.dumps([field]), "order": "desc"},
            )

            with patch.object(worlds.database, "get_db", return_value=connection):
                response = await worlds.get_worlds(request=request)

            self.assertEqual(response, {"worlds": []})
            self.assertEqual(len(cursor.queries), 1)
            sql_query, _ = cursor.queries[0]
            self.assertIn("ORDER BY", sql_query)

    async def test_get_worlds_order_by_relevance_explicit(self):
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            query_params={"name": "Cyber", "order_by": '["relevance"]', "order": "desc"},
        )

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        self.assertEqual(len(cursor.queries), 1)
        sql_query, params = cursor.queries[0]
        self.assertIn("ORDER BY relevance DESC", sql_query)
        self.assertEqual(params[2], "Cyber")
        self.assertEqual(params[3], "Cyber")
        self.assertEqual(params[4], "Cyber")

    async def test_get_worlds_can_filter_to_current_users_likes(self):
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=7,
            query_params={"liked": "true", "order_by": '["updated_at"]'},
        )

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        sql_query, params = cursor.queries[0]
        self.assertIn("FROM worlds_likes own_like", sql_query)
        self.assertIn("own_like.user_id = %s", sql_query)
        self.assertEqual(params[0:2], (7, 7))
        self.assertEqual(params[8], 7)

    async def test_get_worlds_can_filter_to_last_seven_days(self):
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=9, query_params={"recent": "true"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        sql_query, params = cursor.queries[0]
        self.assertIn("FROM worlds_view_history own_history", sql_query)
        self.assertIn("CURRENT_TIMESTAMP - INTERVAL '7 days'", sql_query)
        self.assertIn("ORDER BY last_viewed_at DESC", sql_query)
        self.assertEqual(params[0:2], (9, 9))
        self.assertEqual(params[8], 9)

    async def test_get_worlds_rejects_invalid_collection_filters(self):
        liked_response = await worlds.get_worlds(
            request=FakeRequest(user_id=1, query_params={"liked": "yes"}),
        )
        recent_response = await worlds.get_worlds(
            request=FakeRequest(user_id=1, query_params={"recent": "last-week"}),
        )

        self.assertEqual(liked_response.status_code, 400)
        self.assertEqual(recent_response.status_code, 400)
        self.assertEqual(json.loads(liked_response.body), {"error": "Invalid liked value"})
        self.assertEqual(json.loads(recent_response.body), {"error": "Invalid recent value"})

    async def test_get_worlds_invalid_creator_id(self):
        request = FakeRequest(user_id=1, query_params={"creator_id": "invalid"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_get_worlds_invalid_tags_json(self):
        request = FakeRequest(user_id=1, query_params={"tags": "{not a list}"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_get_worlds_tags_not_a_list(self):
        request = FakeRequest(user_id=1, query_params={"tags": '{"tag": "magic"}'})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Invalid tags format"})

    async def test_get_worlds_invalid_order_by_json(self):
        request = FakeRequest(user_id=1, query_params={"order_by": "unparseable json"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_get_worlds_order_by_not_a_list(self):
        request = FakeRequest(user_id=1, query_params={"order_by": '"likes"'})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Invalid order_by format"})

    async def test_get_worlds_order_by_invalid_field(self):
        request = FakeRequest(
            user_id=1,
            query_params={"order_by": '["unauthorized_column"]'},
        )
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            json.loads(response.body),
            {"error": "Invalid order_by field: unauthorized_column"},
        )

    async def test_get_worlds_invalid_order_direction(self):
        request = FakeRequest(user_id=1, query_params={"order": "sideways"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Invalid order value"})

    async def test_get_worlds_invalid_offset(self):
        request = FakeRequest(user_id=1, query_params={"offset": "not_an_int"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_get_worlds_invalid_max_results(self):
        request = FakeRequest(user_id=1, query_params={"max_results": "not_an_int"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)

    async def test_get_worlds_editable_filter(self):
        cursor = FakeCursor(returned_worlds=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, query_params={"editable": "true"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_worlds(request=request)

        self.assertEqual(response, {"worlds": []})
        self.assertEqual(len(cursor.queries), 1)
        sql_query, params = cursor.queries[0]
        self.assertIn("check_world_access(w.world_id, %s, 'edit')", sql_query)
        self.assertIn(1, params)

    async def test_get_worlds_invalid_editable(self):
        request = FakeRequest(user_id=1, query_params={"editable": "invalid"})
        response = await worlds.get_worlds(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Invalid editable value"})


class DeleteWorldEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_delete_world_success(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 1, "can_delete": True}, []])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.delete_world(request=request)

        self.assertEqual(response, {"success": True})
        self.assertEqual(len(cursor.queries), 3)

        select_query, select_params = cursor.queries[0]
        self.assertIn("SELECT check_world_access", select_query)
        self.assertEqual(select_params, (1, 42))

        images_query, _ = cursor.queries[1]
        self.assertIn("WITH world_images AS", images_query)

        delete_query, delete_params = cursor.queries[2]
        self.assertIn("DELETE FROM worlds", delete_query)
        self.assertEqual(delete_params, (42,))
        self.assertEqual(connection.commit_count, 1)

    async def test_delete_world_releases_orphan_images(self):
        orphan_image = {"image_hash": "hash_only_used_by_this_world", "s3_key": "images/hash1.webp"}
        cursor = FakeCursor(fetch_results=[
            {"creator_id": 1, "can_delete": True},
            [orphan_image],
        ])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection), \
             patch.object(worlds, "delete_image") as mock_delete_image:
            response = await worlds.delete_world(request=request)

        self.assertEqual(response, {"success": True})
        self.assertEqual(len(cursor.queries), 4)

        delete_imgs_query, delete_imgs_params = cursor.queries[3]
        self.assertIn("DELETE FROM images", delete_imgs_query)
        self.assertEqual(delete_imgs_params, (["hash_only_used_by_this_world"],))
        mock_delete_image.assert_called_once_with("images/hash1.webp")


    async def test_delete_world_returns_401_for_guest_user(self):
        request = FakeRequest(user_id=None, path_params={"world_id": "42"})
        response = await worlds.delete_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "You are not logged in"})

    async def test_delete_world_missing_or_invalid_id(self):
        request_missing = FakeRequest(user_id=1, path_params={})
        response_missing = await worlds.delete_world(request=request_missing)
        self.assertIsInstance(response_missing, JSONResponse)
        self.assertEqual(response_missing.status_code, 400)
        self.assertEqual(json.loads(response_missing.body), {"error": "Missing/invalid world ID"})

        request_invalid = FakeRequest(user_id=1, path_params={"world_id": "invalid_id"})
        response_invalid = await worlds.delete_world(request=request_invalid)
        self.assertIsInstance(response_invalid, JSONResponse)
        self.assertEqual(response_invalid.status_code, 400)
        self.assertEqual(json.loads(response_invalid.body), {"error": "Missing/invalid world ID"})

    async def test_delete_world_not_found(self):
        cursor = FakeCursor(returned_world=None)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "999"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.delete_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(json.loads(response.body), {"error": "Unable to find the world"})
        self.assertEqual(len(cursor.queries), 1)
        self.assertEqual(connection.commit_count, 0)

    async def test_delete_world_forbidden_for_non_creator(self):
        cursor = FakeCursor(fetch_results=[{"can_delete": False}])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.delete_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            json.loads(response.body),
            {"error": "You are not authorized to delete this world"},
        )
        self.assertEqual(len(cursor.queries), 1)
        self.assertEqual(connection.commit_count, 0)


class PatchWorldEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_patch_world_partial_success_updates_current_version_in_place(self):
        world_meta = {"creator_id": 1, "created_at": "2026-08-24T00:00:00", "views": 5}
        current_state = {
            "version": 1,
            "version_name": "v1.0",
            "name": "Old Realm",
            "description": "Old Lore",
            "genre": "Fantasy",
            "tags": ["Cyberpunk"],
            "image_hash": None,
            "image_url": "https://example.com/img.jpg",
            "is_private": False,
        }
        new_blob_row = {
            "name": "Updated Realm",
            "image_hash": None,
            "description": "Old Lore",
            "genre": "Sci-Fi",
            "tags": ["Cyberpunk"],
            "is_private": False,
        }
        updated_meta = {"world_id": 42, "creator_id": 1, "views": 5, "updated_at": "2026-08-24T01:00:00"}

        cursor = FakeCursor(fetch_results=[world_meta, current_state, current_state, new_blob_row, updated_meta])
        connection = FakeConnection(cursor)
        payload = {"name": "Updated Realm", "genre": "Sci-Fi"}
        request = FakeRequest(payload=payload, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertEqual(response["world"]["name"], "Updated Realm")
        self.assertEqual(response["world"]["genre"], "Sci-Fi")
        self.assertEqual(response["world"]["version"], 1)
        self.assertEqual(response["world"]["version_name"], "v1.0")
        self.assertEqual(connection.commit_count, 1)

    async def test_patch_world_updates_notes_on_current_version_in_place(self):
        world_meta = {"creator_id": 1, "created_at": "2026-08-24T00:00:00", "views": 5}
        current_state = {
            "version": 1,
            "version_name": "v1.0",
            "notes": "Old notes",
            "name": "Aethelgard",
            "description": "Lore",
            "genre": "Fantasy",
            "tags": [],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
        }
        updated_ver_row = {"version": 1, "version_name": "v1.0", "notes": "Refined existing changelog", "edited_at": "2026-08-24T01:00:00", "edited_by": 1}
        new_blob_row = {
            "name": "Aethelgard",
            "image_hash": None,
            "description": "Lore",
            "genre": "Fantasy",
            "tags": [],
            "is_private": False,
        }
        updated_meta = {"world_id": 42, "creator_id": 1, "views": 5, "updated_at": "2026-08-24T01:00:00"}

        cursor = FakeCursor(fetch_results=[world_meta, current_state, updated_ver_row, new_blob_row, updated_meta])
        connection = FakeConnection(cursor)
        payload = {"notes": "Refined existing changelog"}
        request = FakeRequest(payload=payload, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertEqual(response["world"]["version"], 1)
        self.assertEqual(response["world"]["notes"], "Refined existing changelog")
        self.assertEqual(connection.commit_count, 1)

    async def test_patch_world_with_explicit_new_version_name(self):
        world_meta = {"creator_id": 1, "created_at": "2026-08-24T00:00:00", "views": 5}
        current_state = {
            "version": 1,
            "version_name": "v1.0",
            "name": "Old Name",
            "description": "Old Lore",
            "genre": "Old Genre",
            "tags": [],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
        }
        new_ver = {"version": 2, "version_name": "v2.0", "notes": "Major update", "edited_at": "2026-08-24T01:00:00", "edited_by": 1}
        new_blob = {
            "name": "New Name",
            "image_hash": "hash_new",
            "description": "New Lore",
            "genre": "Fantasy",
            "tags": ["Magic"],
            "is_private": True,
        }
        img_row = {"image_url": "https://example.com/new.jpg"}
        updated_meta = {"world_id": 42, "creator_id": 1, "views": 5, "updated_at": "2026-08-24T01:00:00"}

        cursor = FakeCursor(fetch_results=[world_meta, current_state, None, new_ver, new_blob, img_row, updated_meta])
        connection = FakeConnection(cursor)
        payload = {
            "name": "New Name",
            "description": "New Lore",
            "genre": "Fantasy",
            "tags": ["Magic"],
            "image_url": "https://example.com/new.jpg",
            "is_private": True,
            "version_name": "v2.0",
            "notes": "Major update",
        }
        request = FakeRequest(payload=payload, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertEqual(response["world"]["name"], "New Name")
        self.assertEqual(response["world"]["version"], 2)
        self.assertEqual(response["world"]["version_name"], "v2.0")
        self.assertEqual(response["world"]["is_private"], True)
        self.assertEqual(connection.commit_count, 1)

    async def test_patch_world_with_conflicting_version_name_returns_409(self):
        world_meta = {"creator_id": 1, "created_at": "2026-08-24T00:00:00", "views": 5}
        current_state = {
            "version": 2,
            "version_name": "v2.0",
            "name": "Old Name",
            "description": "Old Lore",
            "genre": "Fantasy",
            "tags": [],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
        }
        # v1.0 already exists as an older version (version 1 != current version 2)
        older_ver = {"version": 1, "version_name": "v1.0", "notes": "Initial", "edited_at": "2026-08-21T00:00:00", "edited_by": 1}

        cursor = FakeCursor(fetch_results=[world_meta, current_state, older_ver])
        connection = FakeConnection(cursor)
        payload = {
            "name": "New Name",
            "version_name": "v1.0",
        }
        request = FakeRequest(payload=payload, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(json.loads(response.body), {
            "error": "Release name already exists",
            "code": "NAME_EXISTS",
        })

    async def test_patch_world_empty_payload_returns_current_world(self):
        world_meta = {"creator_id": 1, "created_at": "2026-08-24T00:00:00", "views": 5}
        current_state = {
            "version": 1,
            "version_name": "v1.0",
            "name": "Current Realm",
            "description": "Lore",
            "genre": "Fantasy",
            "tags": [],
            "image_hash": None,
            "image_url": None,
            "is_private": False,
        }
        meta_with_user = {
            "world_id": 42,
            "creator_id": 1,
            "views": 5,
            "creator_username": "testcreator",
        }
        cursor = FakeCursor(fetch_results=[world_meta, current_state, meta_with_user])
        connection = FakeConnection(cursor)
        request = FakeRequest(payload={}, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertEqual(response["world"]["name"], "Current Realm")
        self.assertEqual(response["world"]["creator_username"], "testcreator")
        self.assertEqual(connection.commit_count, 0)

    async def test_patch_world_returns_401_for_guest_user(self):
        request = FakeRequest(payload={"name": "New"}, user_id=None, path_params={"world_id": "42"})
        response = await worlds.patch_world(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "You are not logged in"})

    async def test_patch_world_missing_or_invalid_id(self):
        request = FakeRequest(payload={"name": "New"}, user_id=1, path_params={"world_id": "bad"})
        response = await worlds.patch_world(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Missing/invalid world ID"})

    async def test_patch_world_invalid_field_types(self):
        req_tags = FakeRequest(payload={"tags": "not-a-list"}, user_id=1, path_params={"world_id": "42"})
        resp_tags = await worlds.patch_world(request=req_tags)
        self.assertEqual(resp_tags.status_code, 400)
        self.assertEqual(json.loads(resp_tags.body), {"error": "Tags must be a list"})

        req_priv = FakeRequest(payload={"is_private": "yes"}, user_id=1, path_params={"world_id": "42"})
        resp_priv = await worlds.patch_world(request=req_priv)
        self.assertEqual(resp_priv.status_code, 400)
        self.assertEqual(json.loads(resp_priv.body), {"error": "is_private must be a boolean"})

        req_name = FakeRequest(payload={"name": "   "}, user_id=1, path_params={"world_id": "42"})
        resp_name = await worlds.patch_world(request=req_name)
        self.assertEqual(resp_name.status_code, 400)
        self.assertEqual(json.loads(resp_name.body), {"error": "name cannot be empty"})

        req_img = FakeRequest(payload={"image_url": 12345}, user_id=1, path_params={"world_id": "42"})
        resp_img = await worlds.patch_world(request=req_img)
        self.assertEqual(resp_img.status_code, 400)
        self.assertEqual(json.loads(resp_img.body), {"error": "image_url must be a string or null"})

    async def test_patch_world_not_found(self):
        cursor = FakeCursor(returned_world=None)
        connection = FakeConnection(cursor)
        request = FakeRequest(payload={"name": "New"}, user_id=1, path_params={"world_id": "999"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(json.loads(response.body), {"error": "Unable to find the world"})

    async def test_patch_world_forbidden_for_non_creator(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 99, "can_edit": False}])
        connection = FakeConnection(cursor)
        request = FakeRequest(payload={"name": "New"}, user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.patch_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(json.loads(response.body), {"error": "You are not authorized to edit this world"})


class ToggleLikeWorldEndpointTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_toggle_like_world_returns_401_for_guest_user(self):
        request = FakeRequest(user_id=None, path_params={"world_id": "42"})
        response = await worlds.toggle_like_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "You are not logged in"})

    async def test_toggle_like_world_missing_or_invalid_id(self):
        request = FakeRequest(user_id=1, path_params={"world_id": "invalid"})
        response = await worlds.toggle_like_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body), {"error": "Missing/invalid world ID"})

    async def test_toggle_like_world_not_found(self):
        cursor = FakeCursor(returned_world=None)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.toggle_like_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(json.loads(response.body), {"error": "World not found"})

    async def test_toggle_like_world_forbidden_for_private_world_non_creator(self):
        cursor = FakeCursor(fetch_results=[{"can_view": False}])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.toggle_like_world(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(json.loads(response.body), {"error": "Unauthorized"})

    async def test_toggle_like_world_adds_like_when_not_previously_liked(self):
        cursor = FakeCursor(
            fetch_results=[
                {"can_view": True},
                None,
                {"count": 1},
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.toggle_like_world(request=request)

        self.assertEqual(response, {"liked": True, "likes": 1})
        self.assertEqual(connection.commit_count, 1)
        insert_query, insert_params = cursor.queries[2]
        self.assertIn("INSERT INTO worlds_likes", insert_query)
        self.assertEqual(insert_params, (42, 1))

    async def test_toggle_like_world_removes_like_when_already_liked(self):
        cursor = FakeCursor(
            fetch_results=[
                {"can_view": True},
                {"?column?": 1},
                {"count": 0},
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.toggle_like_world(request=request)

        self.assertEqual(response, {"liked": False, "likes": 0})
        self.assertEqual(connection.commit_count, 1)
        delete_query, delete_params = cursor.queries[2]
        self.assertIn("DELETE FROM worlds_likes", delete_query)
        self.assertEqual(delete_params, (42, 1))


class WorldAccessEndpointsTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = worlds

    async def test_get_world_access_success(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 1},
                [{"user_id": 2, "username": "bob", "role": "collaborator"}],
                [{"notification_id": 5, "role": "viewer", "user_id": 3, "username": "carol", "created_at": "2026-09-01"}],
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_access(request=request)

        self.assertEqual(len(response["members"]), 1)
        self.assertEqual(response["members"][0]["username"], "bob")
        self.assertEqual(len(response["pending"]), 1)
        self.assertEqual(response["pending"][0]["username"], "carol")

    async def test_get_world_access_forbidden_non_owner(self):
        cursor = FakeCursor(fetch_results=[{"creator_id": 999}])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_access(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)

    async def test_get_world_access_not_found(self):
        cursor = FakeCursor(fetch_results=[None])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.get_world_access(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)

    async def test_share_world_access_success(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 1, "world_name": "Aethelgard"},
                {"user_id": 2, "email": "bob@example.com"},
                None,
                None,
                {"username": "alice"},
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"username": "bob", "role": "collaborator"},
        )
        background_tasks = BackgroundTasks()

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.share_world_access(request=request, background_tasks=background_tasks)

        self.assertEqual(response, {"shared": True, "username": "bob", "role": "collaborator"})
        self.assertEqual(connection.commit_count, 1)
        self.assertEqual(len(background_tasks.tasks), 1)

    async def test_share_world_access_self_share_rejected(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 1, "world_name": "Aethelgard"},
                {"user_id": 1, "email": "alice@example.com"},
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"username": "alice", "role": "collaborator"},
        )
        background_tasks = BackgroundTasks()

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.share_world_access(request=request, background_tasks=background_tasks)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertIn("cannot share access with yourself", json.loads(response.body)["error"])

    async def test_share_world_access_target_user_not_found(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 1, "world_name": "Aethelgard"},
                None,
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42"},
            payload={"username": "nonexistent", "role": "collaborator"},
        )
        background_tasks = BackgroundTasks()

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.share_world_access(request=request, background_tasks=background_tasks)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)

    async def test_revoke_world_access_success_collaborator(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 1, "world_name": "Aethelgard"},
                {"username": "alice"},
                {"user_id": 2, "username": "bob", "email": "bob@example.com"},
                {"?column?": 1},
                None,
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42", "target_user_id": "2"},
        )
        background_tasks = BackgroundTasks()

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.revoke_world_access(request=request, background_tasks=background_tasks)

        self.assertEqual(response, {"revoked": True, "user_id": 2, "username": "bob"})
        self.assertEqual(connection.commit_count, 1)
        self.assertEqual(len(background_tasks.tasks), 1)

    async def test_revoke_world_access_cannot_revoke_owner(self):
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42", "target_user_id": "1"},
        )
        background_tasks = BackgroundTasks()

        response = await worlds.revoke_world_access(request=request, background_tasks=background_tasks)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Cannot revoke access from the owner", json.loads(response.body)["error"])

    async def test_revoke_world_access_forbidden_non_owner(self):
        cursor = FakeCursor(
            fetch_results=[
                {"creator_id": 999, "world_name": "Aethelgard"},
            ]
        )
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=1,
            path_params={"world_id": "42", "target_user_id": "2"},
        )
        background_tasks = BackgroundTasks()

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.revoke_world_access(request=request, background_tasks=background_tasks)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
