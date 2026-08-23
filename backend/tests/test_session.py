import asyncio
import inspect
import os
import sys
import unittest
from typing import Any
from unittest.mock import MagicMock, patch

# Ensure backend directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint
from utils.session import (
    GUEST_USERNAME,
    SESSION_EXPIRATION,
    create_session,
    extend_session,
    get_session,
    get_user_id,
    invalidate_session,
    require_session,
    use_session_id,
)


def tearDownModule():
    """Ensure database connection pool threads are cleanly closed after tests."""
    try:
        database.pool.close()
    except Exception:
        pass


class FakeRedis:
    """In-memory Redis fake for deterministic unit tests."""

    def __init__(self):
        self.store: dict[str, Any] = {}
        self.expirations: dict[str, int] = {}

    def set(self, key: str, value: Any, ex: int | None = None) -> bool:
        self.store[key] = value
        if ex is not None:
            self.expirations[key] = ex
        return True

    def get(self, key: str) -> bytes | None:
        val = self.store.get(key)
        if val is None:
            return None
        if isinstance(val, (int, str)):
            return str(val).encode("utf-8")
        if isinstance(val, bytes):
            return val
        return str(val).encode("utf-8")

    def delete(self, key: str) -> int:
        if key in self.store:
            del self.store[key]
            self.expirations.pop(key, None)
            return 1
        return 0

    def expire(self, key: str, seconds: int) -> bool:
        if key in self.store:
            self.expirations[key] = seconds
            return True
        return False


class SpyDatabase:
    """Spy database to capture insert_api_log calls in integration tests."""

    def __init__(self):
        self.queries: list[dict[str, Any]] = []

    def get_db(self):
        return self

    def cursor(self):
        return self

    def execute(self, query: str, params: tuple | None = None):
        self.queries.append({"query": query, "params": params})

    def commit(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class TestSessionHelpers(unittest.TestCase):
    """Tests for individual session management functions."""

    def setUp(self):
        self.fake_redis = FakeRedis()
        self.patcher = patch("utils.session.redis", self.fake_redis)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    def test_create_session_and_get_user_id(self):
        user_id = 42
        session_id = create_session(user_id)

        self.assertIsInstance(session_id, str)
        self.assertEqual(len(session_id), 36)  # UUID4 string format

        # Retrieve user_id using the returned plain session_id
        retrieved_user_id = get_user_id(session_id)
        self.assertEqual(retrieved_user_id, 42)

    def test_create_session_stores_username(self):
        session_id = create_session(42, "alice")

        session_data = get_session(session_id)

        self.assertEqual(
            session_data,
            {
                "user_id": 42,
                "username": "alice",
            },
        )

    def test_create_session_stores_guest_session(self):
        session_id = create_session(None, GUEST_USERNAME, is_guest=True)

        session_data = get_session(session_id)

        self.assertEqual(
            session_data,
            {
                "user_id": None,
                "username": GUEST_USERNAME,
                "is_guest": True,
            },
        )
        self.assertIsNone(get_user_id(session_id))

    def test_get_session_accepts_legacy_integer_session(self):
        session_id = "legacy-session-id"
        hashed_key = use_session_id(lambda key: key)(session_id)
        self.fake_redis.set(hashed_key, 42)

        self.assertEqual(get_session(session_id), {"user_id": 42})

    def test_get_user_id_nonexistent_session(self):
        self.assertIsNone(get_user_id("non-existent-session-id"))

    def test_extend_session(self):
        session_id = create_session(100)
        self.assertTrue(extend_session(session_id))
        self.assertFalse(extend_session("unknown-session"))

    def test_invalidate_session(self):
        session_id = create_session(200)
        self.assertEqual(get_user_id(session_id), 200)

        self.assertTrue(invalidate_session(session_id))
        self.assertIsNone(get_user_id(session_id))
        self.assertFalse(invalidate_session(session_id))

    def test_use_session_id_decorator(self):
        @use_session_id
        def custom_fn(key: str, suffix: str = ""):
            return f"{key}:{suffix}"

        res = custom_fn("my-token", suffix="test")
        self.assertTrue(res.startswith("session:"))
        self.assertTrue(res.endswith(":test"))


class TestRequireSessionDecorator(unittest.IsolatedAsyncioTestCase):
    """Integration and unit tests for @require_session decorator."""

    def setUp(self):
        self.fake_redis = FakeRedis()
        self.redis_patcher = patch("utils.session.redis", self.fake_redis)
        self.redis_patcher.start()

        self.spy_db = SpyDatabase()
        self.db_patcher = patch("utils.logger.database.get_db", side_effect=self.spy_db.get_db)
        self.db_patcher.start()

    def tearDown(self):
        self.redis_patcher.stop()
        self.db_patcher.stop()

    async def _call_asgi(
        self,
        app_instance: FastAPI,
        method: str,
        path: str,
        body: bytes = b"",
        cookies: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
        client_ip: str = "127.0.0.1",
    ) -> tuple[int | None, bytes]:
        req_headers = dict(headers or {})
        if cookies:
            cookie_header = "; ".join(f"{k}={v}" for k, v in cookies.items())
            req_headers["cookie"] = cookie_header

        headers_list = [
            (k.encode("latin-1"), v.encode("latin-1")) for k, v in req_headers.items()
        ]

        scope = {
            "type": "http",
            "method": method,
            "path": path,
            "headers": headers_list,
            "query_string": b"",
            "client": (client_ip, 12345),
            "server": ("127.0.0.1", 8000),
            "scheme": "http",
        }

        received_status = None
        received_body = b""

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(msg):
            nonlocal received_status, received_body
            if msg["type"] == "http.response.start":
                received_status = msg["status"]
            elif msg["type"] == "http.response.body":
                received_body += msg.get("body", b"")

        try:
            await app_instance(scope, receive, send)
        except Exception:
            pass

        return received_status, received_body

    async def test_require_session_with_valid_cookie(self):
        session_id = create_session(123)
        app = FastAPI()

        @app.get("/profile")
        @require_session
        async def profile(request: Request):
            return {
                "user_id": request.state.user_id,
            }

        status, body = await self._call_asgi(
            app, "GET", "/profile", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"user_id":123', body)

    async def test_require_session_with_guest_cookie_sets_guest_state(self):
        session_id = create_session(None, GUEST_USERNAME, is_guest=True)
        app = FastAPI()

        @app.get("/guest-profile")
        @require_session
        async def guest_profile(request: Request):
            return {
                "user_id": request.state.user_id,
                "username": request.state.username,
                "is_guest": request.state.is_guest,
            }

        status, body = await self._call_asgi(
            app, "GET", "/guest-profile", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"user_id":null', body)
        self.assertIn(b'"username":"Guest"', body)
        self.assertIn(b'"is_guest":true', body)

    async def test_require_session_without_request_param_in_endpoint(self):
        session_id = create_session(777)
        app = FastAPI()

        @app.get("/no-param-endpoint")
        @require_session
        async def no_param_endpoint():
            return {"status": "ok"}

        status, body = await self._call_asgi(
            app, "GET", "/no-param-endpoint", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"status":"ok"', body)

    async def test_require_session_missing_cookie_returns_401(self):
        app = FastAPI()

        @app.get("/protected")
        @require_session
        async def protected(request: Request):
            return {"secret": "data"}

        status, body = await self._call_asgi(app, "GET", "/protected")

        self.assertEqual(status, 401)
        self.assertIn(b'"error":"Missing Access Token"', body)

    async def test_require_session_invalid_cookie_returns_401(self):
        app = FastAPI()

        @app.get("/protected")
        @require_session
        async def protected(request: Request):
            return {"secret": "data"}

        status, body = await self._call_asgi(
            app, "GET", "/protected", cookies={"access_token": "non-existent-token"}
        )

        self.assertEqual(status, 401)
        self.assertIn(b'"error":"Invalid Access Token"', body)

    async def test_require_session_sync_endpoint(self):
        session_id = create_session(55)
        app = FastAPI()

        @app.get("/sync-endpoint")
        @require_session
        def sync_endpoint(request: Request):
            return {"state_user_id": request.state.user_id}

        status, body = await self._call_asgi(
            app, "GET", "/sync-endpoint", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"state_user_id":55', body)

    async def test_direct_call_without_request_returns_400(self):
        @require_session
        async def my_endpoint():
            return {"ok": True}

        # Calling wrapper directly without passing a Request object
        res = await my_endpoint()
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.body, b'{"error":"Missing Request"}')

    async def test_direct_call_with_positional_request(self):
        session_id = create_session(88)
        req = MagicMock(spec=Request)
        req.cookies = {"access_token": session_id}

        @require_session
        async def my_endpoint(request: Request):
            return {"user_id": request.state.user_id}

        res = await my_endpoint(req)
        self.assertEqual(res, {"user_id": 88})

    async def test_stacking_with_log_endpoint_outer(self):
        """Test @log_endpoint on outer layer, @require_session on inner layer."""
        session_id = create_session(456)
        app = FastAPI()

        @app.get("/logged-profile")
        @log_endpoint
        @require_session
        async def logged_profile(request: Request):
            return {"status": "ok", "user": request.state.user_id}

        status, body = await self._call_asgi(
            app, "GET", "/logged-profile", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"user":456', body)

        # Ensure logger captured the user_id
        self.assertEqual(len(self.spy_db.queries), 1)
        params = self.spy_db.queries[0]["params"]
        self.assertEqual(params[0], 456)  # user_id
        self.assertEqual(params[5], 200)  # status_code

    async def test_stacking_with_log_endpoint_inner(self):
        """Test @require_session on outer layer, @log_endpoint on inner layer."""
        session_id = create_session(789)
        app = FastAPI()

        @app.get("/logged-profile-alt")
        @require_session
        @log_endpoint
        async def logged_profile_alt(request: Request):
            return {"status": "ok", "user": request.state.user_id}

        status, body = await self._call_asgi(
            app, "GET", "/logged-profile-alt", cookies={"access_token": session_id}
        )

        self.assertEqual(status, 200)
        self.assertIn(b'"user":789', body)

        # Ensure logger captured the user_id
        self.assertEqual(len(self.spy_db.queries), 1)
        params = self.spy_db.queries[0]["params"]
        self.assertEqual(params[0], 789)  # user_id
        self.assertEqual(params[5], 200)  # status_code

    async def test_stacking_with_log_endpoint_unauthorized_records_log(self):
        """Test @log_endpoint outer records 401 when unauthorized."""
        app = FastAPI()

        @app.get("/logged-unauthorized")
        @log_endpoint
        @require_session
        async def logged_unauthorized(request: Request):
            return {"secret": "never_reached"}

        status, body = await self._call_asgi(app, "GET", "/logged-unauthorized")

        self.assertEqual(status, 401)
        self.assertEqual(len(self.spy_db.queries), 1)
        params = self.spy_db.queries[0]["params"]
        self.assertIsNone(params[0])  # user_id is None
        self.assertEqual(params[5], 401)  # status_code is 401


if __name__ == "__main__":
    unittest.main()
