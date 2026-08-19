import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi.responses import JSONResponse

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import worlds


class FakeRequest:
    def __init__(self, payload: dict[str, Any], user_id: int = 1):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/worlds/new"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="testcreator")

    async def json(self) -> dict[str, Any]:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, returned_world: dict[str, Any] | None = None):
        self.returned_world = returned_world
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        return self.returned_world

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


class CreateWorldEndpointTest(unittest.IsolatedAsyncioTestCase):
    async def test_create_world_success_with_genre(self):
        created_row = {
            "world_id": 101,
            "name": "Aethelgard",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "image_url": "data:image/webp;base64,abc",
            "is_private": False,
            "creator_id": 1,
            "views": 0,
        }
        cursor = FakeCursor(created_row)
        connection = FakeConnection(cursor)

        payload = {
            "name": "Aethelgard",
            "description": "# Lore",
            "genre": "Fantasy",
            "tags": ["Fantasy", "Magic"],
            "image_url": "data:image/webp;base64,abc",
            "is_private": False,
        }
        request = FakeRequest(payload=payload, user_id=1)

        with patch.object(worlds.database, "get_db", return_value=connection):
            response = await worlds.create_world(request=request)

        self.assertEqual(response, {"world": created_row})
        self.assertEqual(len(cursor.queries), 1)
        sql, params = cursor.queries[0]
        self.assertIn("INSERT INTO worlds", sql)
        self.assertIn("genre", sql)
        self.assertEqual(params[0], "Aethelgard")
        self.assertEqual(params[1], "# Lore")
        self.assertEqual(params[2], "Fantasy")
        self.assertEqual(connection.commit_count, 1)

    async def test_create_world_missing_required_field(self):
        payload = {
            "name": "Incomplete World",
            # missing description, tags, is_private, etc.
        }
        request = FakeRequest(payload=payload, user_id=1)

        response = await worlds.create_world(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
