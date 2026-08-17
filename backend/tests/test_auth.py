import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi import BackgroundTasks
from fastapi.responses import JSONResponse


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes


with auth_dependency_fakes():
    from endpoint import auth


class FakeRequest:
    def __init__(self, payload: dict[str, Any]):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/login"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace()

    async def json(self) -> dict[str, Any]:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(
        self,
        user: dict[str, Any] | None = None,
        rows: list[dict[str, Any] | None] | None = None,
    ):
        self.user = user
        self.rows = rows
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if self.rows is not None:
            return self.rows.pop(0)
        return self.user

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


class AuthLoginTest(unittest.IsolatedAsyncioTestCase):
    async def test_login_returns_authenticated_user_for_matching_credentials(self):
        user = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
        }
        cursor = FakeCursor(user)
        connection = FakeConnection(cursor)
        request = FakeRequest({"email": "alice@example.com", "password": "secret"})

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth,
            "create_session",
            return_value="session-123",
        ) as mock_create_session:
            response = await auth.login(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            json.loads(response.body),
            {
                "authenticated": True,
                "user": {
                    "user_id": 1,
                    "username": "alice",
                    "email": "alice@example.com",
                },
            },
        )
        self.assertIn("access_token=session-123", response.headers["set-cookie"])
        self.assertEqual(request.payload, {"email": "alice@example.com", "password": "secret"})
        self.assertEqual(connection.commit_count, 1)
        self.assertEqual(len(cursor.queries), 2)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("alice@example.com", "secret"))
        self.assertIn("UPDATE users", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], (1,))
        mock_create_session.assert_called_once_with(1)

    async def test_login_returns_401_for_invalid_credentials(self):
        cursor = FakeCursor(None)
        connection = FakeConnection(cursor)
        request = FakeRequest({"email": "missing@example.com", "password": "wrong"})

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth,
            "create_session",
        ) as mock_create_session:
            response = await auth.login(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(
            json.loads(response.body),
            {
                "authenticated": False,
                "message": "Invalid email or password",
            },
        )
        self.assertEqual(request.payload, {"email": "missing@example.com", "password": "wrong"})
        self.assertEqual(connection.commit_count, 0)
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("missing@example.com", "wrong"))
        mock_create_session.assert_not_called()


class AuthRegisterTest(unittest.IsolatedAsyncioTestCase):
    async def test_register_creates_user_when_email_is_not_registered(self):
        registered_user = {
            "user_id": 2,
            "username": "alice",
            "email": "alice@example.com",
        }
        cursor = FakeCursor(rows=[None, None, registered_user])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "secret",
                "phone": "+61 400 000 000",
                "first_name": "Alice",
                "last_name": "Story",
            }
        )

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertEqual(
            response,
            {
                "registered": True,
                "user": {
                    "user_id": 2,
                    "username": "alice",
                    "email": "alice@example.com",
                },
            },
        )
        self.assertEqual(connection.commit_count, 1)
        self.assertEqual(len(cursor.queries), 3)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("alice@example.com",))
        self.assertIn("FROM users", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], ("alice",))
        self.assertIn("INSERT INTO users", cursor.queries[2][0])
        self.assertEqual(
            cursor.queries[2][1],
            (
                "alice",
                "alice@example.com",
                "secret",
                "+61 400 000 000",
                "Alice",
                "Story",
            ),
        )

    async def test_register_uses_email_as_username_when_username_is_missing(self):
        registered_user = {
            "user_id": 3,
            "username": "bob@example.com",
            "email": "bob@example.com",
        }
        cursor = FakeCursor(rows=[None, None, registered_user])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            {
                "email": "bob@example.com",
                "password": "secret",
                "phone": "+61 411 111 111",
                "first_name": None,
                "last_name": None,
            }
        )

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertEqual(response["registered"], True)
        self.assertEqual(response["user"]["username"], "bob@example.com")
        self.assertEqual(cursor.queries[2][1][0], "bob@example.com")

    async def test_register_stores_null_when_phone_is_missing(self):
        registered_user = {
            "user_id": 4,
            "username": "chris",
            "email": "chris@example.com",
        }
        cursor = FakeCursor(rows=[None, None, registered_user])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            {
                "username": "chris",
                "email": "chris@example.com",
                "password": "secret",
                "first_name": None,
                "last_name": None,
            }
        )

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertEqual(response["registered"], True)
        self.assertIsNone(cursor.queries[2][1][3])

    async def test_register_returns_409_when_username_is_already_taken(self):
        cursor = FakeCursor(rows=[None, {"user_id": 11}])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            {
                "username": "alice",
                "email": "new-alice@example.com",
                "password": "secret",
                "phone": None,
                "first_name": "Alice",
                "last_name": "Story",
            }
        )

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            json.loads(response.body),
            {
                "registered": False,
                "field": "username",
                "message": "Username is taken",
            },
        )
        self.assertEqual(connection.commit_count, 0)
        self.assertEqual(len(cursor.queries), 2)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("new-alice@example.com",))
        self.assertIn("FROM users", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], ("alice",))

    async def test_register_returns_409_when_email_is_already_registered(self):
        cursor = FakeCursor(rows=[{"user_id": 10}])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "secret",
                "phone": "+61 400 000 000",
                "first_name": "Alice",
                "last_name": "Story",
            }
        )

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            json.loads(response.body),
            {
                "registered": False,
                "field": "email",
                "message": "Email is already registered",
            },
        )
        self.assertEqual(connection.commit_count, 0)
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("alice@example.com",))


if __name__ == "__main__":
    unittest.main()
