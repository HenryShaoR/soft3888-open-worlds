"""Exercise the assembled ASGI app without database or Redis connections."""

import importlib.util
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException, Request, Response

TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from util import auth_dependency_fakes, fake_utils_rate_limiter


def load_file(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ApplicationTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        backend = TESTS_DIR.parent
        modules = {name: load_file(name, backend / "utils" / filename) for name, filename in (
            ("utils.etag", "etag.py"), ("utils.http_cache", "http_cache.py"))}
        with auth_dependency_fakes(), patch.dict(sys.modules, modules), \
                patch.dict(os.environ, {"CORS_ALLOW_ORIGIN_REGEX": r"^https?://(.*\.)?ruihengshao\.(com|workers\.dev)$"}), \
                patch.object(fake_utils_rate_limiter, "enforce_ip_rate_limit", lambda: None, create=True):
            self.main = load_file("_main_under_test", backend / "main.py")

    async def request(self, method, path, **kwargs):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.main.app), base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    async def test_health_reports_each_dependency_independently(self):
        for redis_ok, database_ok in ((True, True), (False, True), (True, False)):
            with self.subTest(redis=redis_ok, database=database_ok), \
                    patch.object(self.main.redis, "test_connection", return_value=redis_ok, create=True) as redis_probe, \
                    patch.object(self.main.database, "test_connection", return_value=database_ok, create=True) as database_probe:
                response = await self.request("GET", "/health")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {"status": "OK", "redis": redis_ok, "database": database_ok})
            self.assertEqual(response.headers["cache-control"], "no-store")
            redis_probe.assert_called_once()
            database_probe.assert_called_once()

    async def test_global_rate_limit_stops_request_before_health_probes(self):
        def limited():
            raise HTTPException(429, "Too many requests")
        self.main.app.dependency_overrides[self.main.enforce_ip_rate_limit] = limited
        with patch.object(self.main.redis, "test_connection", create=True) as probe:
            response = await self.request("GET", "/health")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["cache-control"], "no-store")
        probe.assert_not_called()

    async def test_cors_allows_configured_frontend_and_rejects_untrusted_origin(self):
        for origin, allowed in (("http://localhost:5173", True),
                                ("https://preview-openworld.ruihengshao.workers.dev", True),
                                ("https://untrusted.example", False)):
            with self.subTest(origin=origin):
                response = await self.request("OPTIONS", "/health", headers={
                    "Origin": origin, "Access-Control-Request-Method": "GET"})
                self.assertEqual(response.status_code, 200 if allowed else 400)
                self.assertEqual(response.headers.get("access-control-allow-origin"), origin if allowed else None)
                if allowed:
                    self.assertEqual(response.headers["access-control-allow-credentials"], "true")

    async def test_cache_headers_respect_permission_reads_mutations_and_failures(self):
        for method, status, path, expected in (
            ("GET", 200, "/worlds/42", "no-store"),
            ("GET", 200, "/worlds/42/versions", "no-store"),
            ("GET", 403, "/worlds/42/versions", "no-store"),
            ("POST", 200, "/worlds/42/versions", "no-store"),
        ):
            with self.subTest(method=method, status=status, path=path):
                request = Request({"type": "http", "method": method, "path": path, "headers": []})
                next_handler = AsyncMock(return_value=Response(status_code=status))
                response = await self.main.set_cache_control(request, next_handler)
                self.assertEqual(response.headers["Cache-Control"], expected)
                next_handler.assert_awaited_once_with(request)

    def test_feature_routers_are_registered(self):
        paths = self.main.app.openapi()["paths"]
        for path in ("/health", "/ai/chat", "/worlds/{world_id}", "/worlds/{world_id}/entities",
                     "/notifications/read-all", "/images/upload"):
            with self.subTest(path=path):
                self.assertIn(path, paths)


if __name__ == "__main__":
    unittest.main()
