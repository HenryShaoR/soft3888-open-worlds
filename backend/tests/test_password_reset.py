import hashlib
import importlib
import json
import os
import sys
import types
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from typing import Any, Iterator
from unittest.mock import patch

from fastapi import BackgroundTasks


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
        self.url = "http://testserver/forgot-password"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace()

    async def json(self) -> dict[str, Any]:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, rows: list[dict[str, Any] | None] | None = None):
        self.rows = rows if rows is not None else [None]
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if not self.rows:
            return None
        return self.rows.pop(0)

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


SENT_MESSAGE = "A reset link is on its way."
NOT_REGISTERED_MESSAGE = "This email is not registered"


class ForgotPasswordTest(unittest.IsolatedAsyncioTestCase):
    async def _call(
        self,
        payload: dict[str, Any],
        rows: list[dict[str, Any] | None] | None = None,
        cooldown_allows: bool = True,
    ):
        cursor = FakeCursor(rows)
        connection = FakeConnection(cursor)
        scheduled: list[tuple[Any, ...]] = []

        background_tasks = BackgroundTasks()

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "start_reset_cooldown", return_value=cooldown_allows
        ), patch.object(
            auth, "create_reset_token", return_value="token-123"
        ) as create_token, patch.object(
            auth, "send_reset_email"
        ) as send_email:
            response = await auth.forgot_password(
                request=FakeRequest(payload),
                background_tasks=background_tasks,
            )

        for task in background_tasks.tasks:
            scheduled.append((task.func, task.args, task.kwargs))

        return response, cursor, create_token, send_email, scheduled

    async def test_unregistered_email_is_reported_as_not_registered(self):
        response, _, create_token, send_email, scheduled = await self._call(
            {"email": "nobody@example.com"}, rows=[None]
        )

        self.assertEqual(response.status_code, 404)
        body = json.loads(response.body)
        self.assertEqual(body["requested"], False)
        self.assertEqual(body["field"], "email")
        self.assertEqual(body["message"], NOT_REGISTERED_MESSAGE)
        create_token.assert_not_called()
        send_email.assert_not_called()
        self.assertEqual(scheduled, [])

    async def test_known_email_schedules_a_reset_email_with_a_token(self):
        user = {"user_id": 7, "email": "alice@example.com"}
        response, _, create_token, _, scheduled = await self._call(
            {"email": "alice@example.com"}, rows=[user]
        )

        self.assertEqual(response["requested"], True)
        self.assertEqual(response["message"], SENT_MESSAGE)
        create_token.assert_called_once_with(7)
        self.assertEqual(len(scheduled), 1)
        _, args, _ = scheduled[0]
        self.assertEqual(args, ("alice@example.com", "token-123"))

    async def test_active_cooldown_reports_success_without_a_second_email(self):
        response, cursor, create_token, send_email, scheduled = await self._call(
            {"email": "alice@example.com"},
            rows=[{"user_id": 7, "email": "alice@example.com"}],
            cooldown_allows=False,
        )

        # Still a success as far as the user is concerned, but nothing new goes out.
        self.assertEqual(response["requested"], True)
        self.assertIn("recently", response["message"])
        create_token.assert_not_called()
        send_email.assert_not_called()
        self.assertEqual(scheduled, [])
        # The lookup has to happen first, otherwise a cooldown would mask a 404.
        self.assertEqual(len(cursor.queries), 1)

    async def test_cooldown_does_not_turn_an_unregistered_email_into_a_success(self):
        response, _, _, _, _ = await self._call(
            {"email": "nobody@example.com"}, rows=[None], cooldown_allows=False
        )

        self.assertEqual(response.status_code, 404)

    async def test_blank_email_is_rejected_without_a_lookup(self):
        response, cursor, _, send_email, _ = await self._call({"email": "   "})

        self.assertEqual(response.status_code, 404)
        self.assertEqual(cursor.queries, [])
        send_email.assert_not_called()

    async def test_missing_email_key_does_not_raise(self):
        response, cursor, _, _, _ = await self._call({})

        self.assertEqual(response.status_code, 404)
        self.assertEqual(cursor.queries, [])


class ResetPasswordTest(unittest.IsolatedAsyncioTestCase):
    async def _call(
        self,
        payload: dict[str, Any],
        user_id: int | None = None,
        rows: list[dict[str, Any] | None] | None = None,
    ):
        cursor = FakeCursor(rows)
        connection = FakeConnection(cursor)

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "consume_reset_token", return_value=user_id
        ) as consume:
            response = await auth.reset_password(request=FakeRequest(payload))

        return response, cursor, connection, consume

    async def test_missing_token_is_rejected_without_consuming_anything(self):
        response, cursor, _, consume = await self._call({"password": "longenough1"})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(cursor.queries, [])
        consume.assert_not_called()

    async def test_short_password_is_rejected_before_the_token_is_burned(self):
        response, cursor, _, consume = await self._call(
            {"token": "token-123", "password": "short"}
        )

        self.assertEqual(response.status_code, 400)
        body = json.loads(response.body)
        self.assertEqual(body["field"], "password")
        # The token must survive a validation failure, otherwise a typo would
        # force the user to request a brand new link.
        consume.assert_not_called()
        self.assertEqual(cursor.queries, [])

    async def test_expired_token_is_rejected(self):
        response, cursor, _, consume = await self._call(
            {"token": "token-123", "password": "longenough1"}, user_id=None
        )

        self.assertEqual(response.status_code, 400)
        consume.assert_called_once_with("token-123")
        self.assertEqual(cursor.queries, [])

    async def test_valid_token_updates_the_password(self):
        response, cursor, connection, _ = await self._call(
            {"token": "token-123", "password": "longenough1"},
            user_id=7,
            rows=[{"user_id": 7}],
        )

        self.assertEqual(response["reset"], True)
        self.assertEqual(len(cursor.queries), 1)
        query, params = cursor.queries[0]
        self.assertIn("UPDATE users", query)
        # The reset stores the digest, matching what /login compares against
        self.assertEqual(
            params,
            (hashlib.sha256(b"longenough1").hexdigest(), 7),
        )
        self.assertEqual(connection.commit_count, 1)

    async def test_token_pointing_at_a_deleted_user_is_rejected(self):
        response, _, _, _ = await self._call(
            {"token": "token-123", "password": "longenough1"},
            user_id=7,
            rows=[None],
        )

        self.assertEqual(response.status_code, 400)


class RecordingRedis:
    """Minimal stand-in for the Redis client, tracking values and TTLs."""

    def __init__(self) -> None:
        self.store: dict[str, Any] = {}
        self.expirations: dict[str, int | None] = {}

    def set(self, key: str, value: Any, ex: int | None = None, nx: bool = False) -> Any:
        if nx and key in self.store:
            return None
        self.store[key] = value
        self.expirations[key] = ex
        return True

    def getdel(self, key: str) -> Any:
        self.expirations.pop(key, None)
        return self.store.pop(key, None)


@contextmanager
def real_password_reset(redis_stub: RecordingRedis) -> Iterator[Any]:
    """Imports the real utils.password_reset with Redis and email stubbed out."""
    fake_database_package = types.ModuleType("database")
    fake_database_redis = types.ModuleType("database.redis")
    fake_database_redis.redis = redis_stub
    fake_database_package.redis = fake_database_redis

    fake_utils_email = types.ModuleType("utils.email")
    fake_utils_email.send_email = lambda *args, **kwargs: None

    overrides = {
        "database": fake_database_package,
        "database.redis": fake_database_redis,
        "utils.email": fake_utils_email,
    }

    with patch.dict(sys.modules, overrides):
        sys.modules.pop("utils.password_reset", None)
        try:
            yield importlib.import_module("utils.password_reset")
        finally:
            sys.modules.pop("utils.password_reset", None)


class ResetTokenTest(unittest.TestCase):
    def test_raw_token_is_never_stored_in_redis(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            token = password_reset.create_reset_token(7)

        stored_keys = list(redis_stub.store)
        self.assertEqual(len(stored_keys), 1)
        self.assertNotIn(token, stored_keys[0])
        self.assertTrue(stored_keys[0].startswith("pwreset:"))

    def test_token_carries_the_expected_expiry(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            password_reset.create_reset_token(7)
            expected = password_reset.RESET_TOKEN_EXPIRATION

        self.assertEqual(list(redis_stub.expirations.values()), [expected])

    def test_token_resolves_to_the_user_then_stops_working(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            token = password_reset.create_reset_token(7)

            self.assertEqual(password_reset.consume_reset_token(token), 7)
            self.assertIsNone(password_reset.consume_reset_token(token))

        self.assertEqual(redis_stub.store, {})

    def test_unknown_and_blank_tokens_resolve_to_none(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            self.assertIsNone(password_reset.consume_reset_token("not-a-token"))
            self.assertIsNone(password_reset.consume_reset_token(""))

    def test_cooldown_allows_the_first_request_only(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            self.assertTrue(password_reset.start_cooldown("alice@example.com"))
            self.assertFalse(password_reset.start_cooldown("alice@example.com"))
            # Different address, so it gets its own window.
            self.assertTrue(password_reset.start_cooldown("bob@example.com"))

    def test_cooldown_ignores_case_and_padding(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            self.assertTrue(password_reset.start_cooldown("alice@example.com"))
            self.assertFalse(password_reset.start_cooldown("  ALICE@Example.com  "))

    def test_reset_url_uses_the_configured_frontend(self):
        redis_stub = RecordingRedis()

        with real_password_reset(redis_stub) as password_reset:
            with patch.dict(os.environ, {"FRONTEND_URL": "https://openworld.test/"}):
                url = password_reset.build_reset_url("token-123")

        self.assertEqual(url, "https://openworld.test/reset-password?token=token-123")


if __name__ == "__main__":
    unittest.main()
