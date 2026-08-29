import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import call, patch

from fastapi import Depends, FastAPI


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import real_module_with_fake_redis


class RateLimitConfigurationTest(unittest.TestCase):
    """Environment configuration must be a positive integer."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.rate_limiter")
        self.limiter = self._ctx.__enter__()
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_missing_value_uses_the_default(self):
        with patch.dict(os.environ, {}, clear=True):
            value = self.limiter._positive_int_env("UNSET_RATE_LIMIT", 17)

        self.assertEqual(value, 17)

    def test_configured_value_is_converted_to_an_integer(self):
        with patch.dict(os.environ, {"TEST_RATE_LIMIT": "42"}, clear=True):
            value = self.limiter._positive_int_env("TEST_RATE_LIMIT", 17)

        self.assertEqual(value, 42)

    def test_non_integer_value_is_rejected(self):
        with patch.dict(os.environ, {"TEST_RATE_LIMIT": "many"}, clear=True):
            with self.assertRaises(RuntimeError):
                self.limiter._positive_int_env("TEST_RATE_LIMIT", 17)

    def test_zero_and_negative_values_are_rejected(self):
        for value in ("0", "-1"):
            with self.subTest(value=value), patch.dict(
                os.environ,
                {"TEST_RATE_LIMIT": value},
                clear=True,
            ):
                with self.assertRaises(RuntimeError):
                    self.limiter._positive_int_env("TEST_RATE_LIMIT", 17)


class FixedWindowRateLimitTest(unittest.TestCase):
    """Exercises the real counter/key logic against in-memory Redis."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.rate_limiter")
        self.limiter = self._ctx.__enter__()
        self.redis = self.limiter.redis
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def consume(self, scope: str, identifier: str):
        return self.limiter.consume_rate_limit(
            scope,
            identifier,
            limit=2,
            window_seconds=60,
        )

    def test_first_request_starts_the_window(self):
        result = self.consume("ip", "203.0.113.10")

        self.assertEqual(
            result,
            self.limiter.RateLimitData(
                allowed=True,
                limit=2,
                remaining=1,
                retry_after=60,
            ),
        )

    def test_request_over_the_limit_is_rejected(self):
        first = self.consume("ip", "203.0.113.10")
        second = self.consume("ip", "203.0.113.10")
        third = self.consume("ip", "203.0.113.10")

        self.assertTrue(first.allowed)
        self.assertTrue(second.allowed)
        self.assertEqual(second.remaining, 0)
        self.assertFalse(third.allowed)
        self.assertEqual(third.remaining, 0)
        self.assertEqual(third.retry_after, 60)

    def test_counter_resets_after_the_window_expires(self):
        self.consume("ip", "203.0.113.10")
        self.consume("ip", "203.0.113.10")
        self.assertFalse(self.consume("ip", "203.0.113.10").allowed)

        self.redis.advance(60)
        result = self.consume("ip", "203.0.113.10")

        self.assertTrue(result.allowed)
        self.assertEqual(result.remaining, 1)
        self.assertEqual(result.retry_after, 60)

    def test_different_identifiers_have_independent_counters(self):
        self.consume("email", "alice@example.com")
        self.consume("email", "alice@example.com")

        alice = self.consume("email", "alice@example.com")
        bob = self.consume("email", "bob@example.com")

        self.assertFalse(alice.allowed)
        self.assertTrue(bob.allowed)
        self.assertEqual(bob.remaining, 1)

    def test_email_identifier_is_case_and_whitespace_insensitive(self):
        first = self.consume("email", "  Alice@Example.COM ")
        second = self.consume("email", "alice@example.com")
        third = self.consume("email", "ALICE@EXAMPLE.COM")

        self.assertTrue(first.allowed)
        self.assertTrue(second.allowed)
        self.assertFalse(third.allowed)

    def test_ip_and_email_scopes_do_not_share_a_counter(self):
        ip_result = self.consume("ip", "shared-value")
        email_result = self.consume("email", "shared-value")

        self.assertEqual(ip_result.remaining, 1)
        self.assertEqual(email_result.remaining, 1)
        self.assertEqual(len(self.redis.store), 2)

    def test_redis_key_hashes_the_identifier(self):
        email = "alice@example.com"
        self.consume("email", email)

        key = next(iter(self.redis.store))
        self.assertTrue(key.startswith("rate-limit:email:"))
        self.assertNotIn(email, key)
        self.assertEqual(len(key), len("rate-limit:email:") + 64)


class IpRateLimitDependencyTest(unittest.IsolatedAsyncioTestCase):
    """The FastAPI dependency extracts the client IP and rejects excess use."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.rate_limiter")
        self.limiter = self._ctx.__enter__()
        self.addCleanup(self._ctx.__exit__, None, None, None)

    async def test_allowed_ip_returns_without_an_error(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(client=SimpleNamespace(host="203.0.113.10"))

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            result = await self.limiter.enforce_ip_rate_limit(request)

        self.assertIsNone(result)
        consume.assert_called_once_with("203.0.113.10")

    async def test_blocked_ip_raises_429_with_rate_limit_headers(self):
        decision = self.limiter.RateLimitData(False, 100, 0, 37)
        request = SimpleNamespace(client=SimpleNamespace(host="203.0.113.10"))

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ):
            with self.assertRaises(self.limiter.HTTPException) as raised:
                await self.limiter.enforce_ip_rate_limit(request)

        error = raised.exception
        self.assertEqual(error.status_code, 429)
        self.assertEqual(error.detail, "Too many requests from this IP address")
        self.assertEqual(
            error.headers,
            {
                "Retry-After": "37",
                "RateLimit-Limit": "100",
                "RateLimit-Remaining": "0",
            },
        )

    async def test_missing_client_uses_a_shared_unknown_identifier(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(client=None)

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            await self.limiter.enforce_ip_rate_limit(request)

        consume.assert_called_once_with("unknown")

    async def test_cf_connecting_ip_header_is_prioritized(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(
            headers={
                "CF-Connecting-IP": "198.51.100.5",
                "X-Real-IP": "198.51.100.4",
                "X-Forwarded-For": "198.51.100.3, 198.51.100.2",
            },
            client=SimpleNamespace(host="10.0.0.1"),
        )

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            await self.limiter.enforce_ip_rate_limit(request)

        consume.assert_called_once_with("198.51.100.5")

    async def test_x_real_ip_header_is_used_when_no_cf_connecting_ip(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(
            headers={
                "X-Real-IP": "198.51.100.4",
                "X-Forwarded-For": "198.51.100.3, 198.51.100.2",
            },
            client=SimpleNamespace(host="10.0.0.1"),
        )

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            await self.limiter.enforce_ip_rate_limit(request)

        consume.assert_called_once_with("198.51.100.4")

    async def test_x_forwarded_for_first_ip_used_when_no_cf_or_real_ip(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(
            headers={
                "X-Forwarded-For": " 203.0.113.195 , 70.41.3.18 ",
            },
            client=SimpleNamespace(host="10.0.0.1"),
        )

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            await self.limiter.enforce_ip_rate_limit(request)

        consume.assert_called_once_with("203.0.113.195")

    async def test_empty_headers_fallback_to_client_host(self):
        decision = self.limiter.RateLimitData(True, 100, 99, 60)
        request = SimpleNamespace(
            headers={"X-Forwarded-For": "   "},
            client=SimpleNamespace(host="10.0.0.1"),
        )

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=decision,
        ) as consume:
            await self.limiter.enforce_ip_rate_limit(request)

        consume.assert_called_once_with("10.0.0.1")


class GlobalIpRateLimitIntegrationTest(unittest.IsolatedAsyncioTestCase):
    """A single global dependency protects every registered endpoint."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.rate_limiter")
        self.limiter = self._ctx.__enter__()
        self.addCleanup(self._ctx.__exit__, None, None, None)

    async def _call_asgi(
        self,
        app: FastAPI,
        path: str,
        client_ip: str = "203.0.113.10",
        headers: dict[str, str] | None = None,
    ) -> tuple[int | None, bytes, dict[str, str]]:
        status = None
        body = b""
        response_headers: dict[str, str] = {}
        headers_list = []
        if headers:
            for k, v in headers.items():
                headers_list.append((k.lower().encode("latin-1"), v.encode("latin-1")))

        scope = {
            "type": "http",
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": path,
            "raw_path": path.encode("ascii"),
            "query_string": b"",
            "headers": headers_list,
            "client": (client_ip, 12345),
            "server": ("testserver", 80),
        }

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            nonlocal status, body, response_headers
            if message["type"] == "http.response.start":
                status = message["status"]
                response_headers = {
                    key.decode("latin-1"): value.decode("latin-1")
                    for key, value in message.get("headers", [])
                }
            elif message["type"] == "http.response.body":
                body += message.get("body", b"")

        await app(scope, receive, send)
        return status, body, response_headers

    async def test_dependency_allows_one_endpoint_and_blocks_another(self):
        app = FastAPI(
            dependencies=[Depends(self.limiter.enforce_ip_rate_limit)]
        )

        @app.get("/first")
        async def first():
            return {"endpoint": "first"}

        @app.get("/second")
        async def second():
            return {"endpoint": "second"}

        allowed = self.limiter.RateLimitData(True, 1, 0, 60)
        blocked = self.limiter.RateLimitData(False, 1, 0, 59)

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            side_effect=[allowed, blocked],
        ) as consume:
            first_status, first_body, _ = await self._call_asgi(app, "/first")
            second_status, second_body, headers = await self._call_asgi(app, "/second")

        self.assertEqual(first_status, 200)
        self.assertEqual(json.loads(first_body), {"endpoint": "first"})
        self.assertEqual(second_status, 429)
        self.assertEqual(
            json.loads(second_body),
            {"detail": "Too many requests from this IP address"},
        )
        self.assertEqual(headers["retry-after"], "59")
        self.assertEqual(
            consume.call_args_list,
            [call("203.0.113.10"), call("203.0.113.10")],
        )

    async def test_dependency_uses_forwarded_headers_when_provided(self):
        app = FastAPI(
            dependencies=[Depends(self.limiter.enforce_ip_rate_limit)]
        )

        @app.get("/test-ip")
        async def test_ip():
            return {"ok": True}

        allowed = self.limiter.RateLimitData(True, 1, 0, 60)

        with patch.object(
            self.limiter,
            "consume_ip_rate_limit",
            return_value=allowed,
        ) as consume:
            await self._call_asgi(
                app,
                "/test-ip",
                client_ip="127.0.0.1",
                headers={"X-Forwarded-For": "198.51.100.99, 10.0.0.1"},
            )

        consume.assert_called_once_with("198.51.100.99")


if __name__ == "__main__":
    unittest.main()
