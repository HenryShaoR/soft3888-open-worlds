import hashlib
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


def sha256(value: str) -> str:
    """What the endpoint should be storing instead of the plaintext."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


class HttpsEnabledTest(unittest.TestCase):
    def test_https_enabled_accepts_true_values(self):
        for value in ("1", "true", "yes", "on"):
            with self.subTest(value=value), patch.dict(os.environ, {"HTTPS": value}, clear=True):
                self.assertTrue(auth.https_enabled())

    def test_https_enabled_rejects_false_values(self):
        for value in ("", "0", "false", "no", "off"):
            with self.subTest(value=value), patch.dict(os.environ, {"HTTPS": value}, clear=True):
                self.assertFalse(auth.https_enabled())

    def test_https_enabled_falls_back_to_https_connection(self):
        with patch.dict(os.environ, {"HTTPS_CONNECTION": "1"}, clear=True):
            self.assertTrue(auth.https_enabled())


class FakeRequest:
    def __init__(self, payload: dict[str, Any]):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/login"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace()
        self.cookies: dict[str, str] = {}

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
        request = FakeRequest({"email": "alice@example.com", "password": "Secret123"})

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
        self.assertEqual(request.payload, {"email": "alice@example.com", "password": "Secret123"})
        self.assertEqual(connection.commit_count, 1)
        self.assertEqual(len(cursor.queries), 2)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], ("alice@example.com", sha256("Secret123")))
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
        self.assertEqual(cursor.queries[0][1], ("missing@example.com", sha256("wrong")))
        mock_create_session.assert_not_called()

    async def test_guest_login_creates_guest_session_and_returns_user(self):
        request = FakeRequest({})

        with patch.object(
            auth,
            "create_session",
            return_value="guest-session-123",
        ) as mock_create_session:
            response = await auth.login_guest(
                request=request,
                background_tasks=BackgroundTasks(),
            )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            json.loads(response.body),
            {
                "authenticated": True,
                "guest": True,
                "user": {
                    "user_id": None,
                    "username": "Guest",
                    "email": "guest@openworld.local",
                    "is_guest": True,
                },
            },
        )
        self.assertIn("access_token=guest-session-123", response.headers["set-cookie"])
        mock_create_session.assert_called_once_with(None, "Guest", is_guest=True)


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
                "password": "Secret123",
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
                sha256("Secret123"),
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
                "password": "Secret123",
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
                "password": "Secret123",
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
                "password": "Secret123",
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
                "password": "Secret123",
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


class AuthRegisterVerificationTest(unittest.IsolatedAsyncioTestCase):
    """Registration paths that depend on the emailed verification code."""

    async def call_register(
        self,
        payload: dict[str, Any],
        cursor: FakeCursor,
        *,
        code_valid: bool = True,
    ):
        """Run register with SMTP and the verifier stubbed out.

        ``auth.send_email`` is replaced by a mock, so nothing can reach a real
        SMTP server even if a queued background task were executed.
        """
        connection = FakeConnection(cursor)
        background_tasks = BackgroundTasks()

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "send_email"
        ) as mock_send_email, patch.object(
            auth, "check_code", return_value=code_valid
        ) as mock_check_code, patch.object(
            auth, "consume_code"
        ) as mock_consume_code:
            response = await auth.register(
                request=FakeRequest(payload),
                background_tasks=background_tasks,
            )

        return SimpleNamespace(
            response=response,
            connection=connection,
            cursor=cursor,
            background_tasks=background_tasks,
            send_email=mock_send_email,
            check_code=mock_check_code,
            consume_code=mock_consume_code,
        )

    async def test_register_checks_the_code_before_inserting(self):
        registered_user = {
            "user_id": 5,
            "username": "alice",
            "email": "alice@example.com",
        }
        result = await self.call_register(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "Secret123",
                "phone": "+61 400 000 000",
                "code": "123456",
            },
            FakeCursor(rows=[None, None, registered_user]),
        )

        self.assertEqual(result.response["registered"], True)
        result.check_code.assert_called_once_with("alice@example.com", "123456", "register")
        # Spent only because the row now exists
        result.consume_code.assert_called_once_with("alice@example.com", "register")

    async def test_register_returns_400_when_code_is_invalid(self):
        result = await self.call_register(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "Secret123",
                "phone": "+61 400 000 000",
                "code": "000000",
            },
            FakeCursor(rows=[None, None]),
            code_valid=False,
        )

        self.assertIsInstance(result.response, JSONResponse)
        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "registered": False,
                "field": "code",
                "message": "Invalid or expired verification code",
            },
        )
        self.assertEqual(result.connection.commit_count, 0)
        result.consume_code.assert_not_called()
        # Rejected before the INSERT, and no welcome email queued.
        self.assertEqual(len(result.cursor.queries), 2)
        self.assertEqual(result.background_tasks.tasks, [])

    async def test_register_returns_400_when_code_is_missing(self):
        result = await self.call_register(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "Secret123",
                "phone": "+61 400 000 000",
            },
            FakeCursor(rows=[None, None]),
            code_valid=False,
        )

        self.assertEqual(result.response.status_code, 400)
        result.check_code.assert_called_once_with("alice@example.com", "", "register")

    async def test_register_does_not_consume_the_code_on_duplicate_email(self):
        result = await self.call_register(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "Secret123",
                "phone": "+61 400 000 000",
                "code": "123456",
            },
            FakeCursor(rows=[{"user_id": 10}]),
        )

        self.assertEqual(result.response.status_code, 409)
        result.check_code.assert_not_called()

    async def test_register_queues_welcome_email_without_sending_it(self):
        registered_user = {
            "user_id": 6,
            "username": "alice",
            "email": "alice@example.com",
        }
        result = await self.call_register(
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "Secret123",
                "phone": "+61 400 000 000",
                "code": "123456",
            },
            FakeCursor(rows=[None, None, registered_user]),
        )

        self.assertEqual(len(result.background_tasks.tasks), 1)
        task = result.background_tasks.tasks[0]
        self.assertIs(task.func, result.send_email)
        self.assertEqual(task.args[0], "alice@example.com")
        # Queued only: nothing is delivered while the endpoint runs.
        result.send_email.assert_not_called()


class PasswordRuleTest(unittest.TestCase):
    """8+ characters with at least one uppercase, lowercase and digit."""

    def test_accepts_a_conforming_password(self):
        self.assertIsNone(auth.password_error("Secret123"))

    def test_rejects_a_short_password(self):
        self.assertEqual(
            auth.password_error("Ab1cdef"),
            "Password must be at least 8 characters",
        )

    def test_rejects_a_password_without_uppercase(self):
        self.assertEqual(
            auth.password_error("secret123"),
            "Password must include an uppercase letter",
        )

    def test_rejects_a_password_without_lowercase(self):
        self.assertEqual(
            auth.password_error("SECRET123"),
            "Password must include a lowercase letter",
        )

    def test_rejects_a_password_without_digit(self):
        self.assertEqual(
            auth.password_error("SecretPass"),
            "Password must include a digit",
        )

    def test_accepts_symbols_and_counts_them_towards_length(self):
        self.assertIsNone(auth.password_error("Ab1!@#$%"))


class AuthRegisterPasswordTest(unittest.IsolatedAsyncioTestCase):
    async def call_register(self, password: str, *, reaches_insert: bool = False):
        registered_user = {
            "user_id": 8,
            "username": "alice",
            "email": "alice@example.com",
        }
        rows = [None, None, registered_user] if reaches_insert else [None, None]
        cursor = FakeCursor(rows=rows)
        connection = FakeConnection(cursor)

        with patch.object(auth.database, "get_db", return_value=connection):
            response = await auth.register(
                request=FakeRequest(
                    {
                        "username": "alice",
                        "email": "alice@example.com",
                        "password": password,
                        "phone": "+61 400 000 000",
                        "code": "123456",
                    }
                ),
                background_tasks=BackgroundTasks(),
            )

        return response, cursor

    async def test_register_returns_400_for_a_weak_password(self):
        response, cursor = await self.call_register("secret")

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            json.loads(response.body),
            {
                "registered": False,
                "field": "password",
                "message": "Password must be at least 8 characters",
            },
        )
        # Rejected before any database round trip.
        self.assertEqual(cursor.queries, [])

    async def test_register_accepts_a_conforming_password(self):
        response, cursor = await self.call_register("Secret123", reaches_insert=True)

        self.assertEqual(response["registered"], True)
        self.assertIn("INSERT INTO users", cursor.queries[2][0])


class AuthSendCodeTest(unittest.IsolatedAsyncioTestCase):
    async def call_send_code(
        self,
        payload: dict[str, Any],
        cursor: FakeCursor,
        *,
        cooldown_free: bool = True,
        remaining: int = 0,
        email_limit_free: bool = True,
        email_retry_after: int = 3600,
    ):
        connection = FakeConnection(cursor)
        background_tasks = BackgroundTasks()

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "send_email"
        ) as mock_send_email, patch.object(
            auth, "create_code", return_value="654321"
        ) as mock_create_code, patch.object(
            auth, "start_cooldown", return_value=cooldown_free
        ), patch.object(
            auth, "cooldown_remaining", return_value=remaining
        ), patch.object(
            auth,
            "consume_email_rate_limit",
            return_value=SimpleNamespace(
                allowed=email_limit_free,
                limit=5,
                remaining=4 if email_limit_free else 0,
                retry_after=email_retry_after,
            ),
        ) as mock_email_rate_limit:
            response = await auth.send_code(
                request=FakeRequest(payload),
                background_tasks=background_tasks,
            )

        return SimpleNamespace(
            response=response,
            background_tasks=background_tasks,
            send_email=mock_send_email,
            create_code=mock_create_code,
            email_rate_limit=mock_email_rate_limit,
        )

    async def test_send_code_queues_email_containing_the_code(self):
        result = await self.call_send_code(
            {"email": "alice@example.com"},
            FakeCursor(rows=[None]),
        )

        self.assertEqual(
            result.response,
            {"sent": True, "purpose": "register", "expires_in": 300, "cooldown": 60},
        )
        result.create_code.assert_called_once_with("alice@example.com", "register")
        result.email_rate_limit.assert_called_once_with("alice@example.com")

        self.assertEqual(len(result.background_tasks.tasks), 1)
        task = result.background_tasks.tasks[0]
        self.assertIs(task.func, result.send_email)
        self.assertEqual(task.args[0], "alice@example.com")
        self.assertIn("654321", task.args[2])
        result.send_email.assert_not_called()

    async def test_send_code_trims_whitespace_from_email(self):
        result = await self.call_send_code(
            {"email": "  alice@example.com  "},
            FakeCursor(rows=[None]),
        )

        result.create_code.assert_called_once_with("alice@example.com", "register")
        result.email_rate_limit.assert_called_once_with("alice@example.com")

    async def test_send_code_returns_409_for_registered_email(self):
        result = await self.call_send_code(
            {"email": "alice@example.com"},
            FakeCursor(rows=[{"user_id": 7}]),
        )

        self.assertEqual(result.response.status_code, 409)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "sent": False,
                "field": "email",
                "message": "Email is already registered",
            },
        )
        result.create_code.assert_not_called()
        result.email_rate_limit.assert_not_called()
        self.assertEqual(result.background_tasks.tasks, [])

    async def test_send_code_returns_429_when_email_limit_is_exhausted(self):
        result = await self.call_send_code(
            {"email": "alice@example.com"},
            FakeCursor(rows=[None]),
            email_limit_free=False,
            email_retry_after=2714,
        )

        self.assertEqual(result.response.status_code, 429)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "sent": False,
                "retry_after": 2714,
                "message": "Please wait 2714s before requesting another code",
            },
        )
        result.email_rate_limit.assert_called_once_with("alice@example.com")
        result.create_code.assert_not_called()
        result.send_email.assert_not_called()
        self.assertEqual(result.background_tasks.tasks, [])

    async def test_send_code_returns_429_while_cooling_down(self):
        result = await self.call_send_code(
            {"email": "alice@example.com"},
            FakeCursor(rows=[None]),
            cooldown_free=False,
            remaining=42,
        )

        self.assertEqual(result.response.status_code, 429)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "sent": False,
                "retry_after": 42,
                "message": "Please wait 42s before requesting another code",
            },
        )
        result.create_code.assert_not_called()
        result.email_rate_limit.assert_not_called()
        self.assertEqual(result.background_tasks.tasks, [])


if __name__ == "__main__":
    unittest.main()
