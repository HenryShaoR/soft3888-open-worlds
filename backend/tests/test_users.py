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
    from endpoint import users


class FakeRequest:
    def __init__(self, user_id: int | None, is_guest: bool = False):
        self.method = "GET"
        self.url = "http://testserver/users/me"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, is_guest=is_guest)

    async def body(self) -> bytes:
        return b""


class FakeCursor:
    def __init__(self, user: dict[str, Any] | None):
        self.user = user
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        return self.user

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class FakeConnection:
    def __init__(self, cursor: FakeCursor):
        self.cursor_instance = cursor

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class UsersMeTest(unittest.IsolatedAsyncioTestCase):
    async def test_users_me_returns_current_user_details(self):
        user = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
            "phone": None,
            "first_name": "Alice",
            "last_name": "Story",
            "is_active": True,
            "last_login_at": None,
            "created_at": None,
            "updated_at": None,
        }
        cursor = FakeCursor(user)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.get_current_user(request=request)

        self.assertEqual(response, {"user": user})
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], (1,))

    async def test_users_me_returns_401_when_session_user_is_missing(self):
        cursor = FakeCursor(None)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.get_current_user(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "Invalid session user"})

    async def test_users_me_returns_guest_user_without_database_lookup(self):
        request = FakeRequest(user_id=None, is_guest=True)

        response = await users.get_current_user(request=request)

        self.assertEqual(
            response,
            {
                "user": {
                    "user_id": None,
                    "username": "Guest",
                    "email": "guest@openworld.local",
                    "is_guest": True,
                },
            },
        )


if __name__ == "__main__":
    unittest.main()
