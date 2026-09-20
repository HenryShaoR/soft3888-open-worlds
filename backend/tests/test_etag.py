import asyncio
import hashlib
import os
import sys
import unittest

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
BACKEND_DIR = os.path.abspath(os.path.join(TESTS_DIR, ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from utils.etag import ETagCacheMiddleware


class TestETagCacheMiddleware(unittest.TestCase):
    def setUp(self):
        async def dummy_app(scope, receive, send):
            if scope["method"] == "GET":
                await send({
                    "type": "http.response.start",
                    "status": 200,
                    "headers": [(b"content-type", b"application/json")],
                })
                await send({
                    "type": "http.response.body",
                    "body": b'{"message": "hello world"}',
                    "more_body": False,
                })
            elif scope["method"] == "POST":
                await send({
                    "type": "http.response.start",
                    "status": 201,
                    "headers": [(b"content-type", b"application/json")],
                })
                await send({
                    "type": "http.response.body",
                    "body": b'{"created": true}',
                    "more_body": False,
                })

        self.middleware = ETagCacheMiddleware(dummy_app)

    def _run_request(self, method="GET", headers=None):
        raw_headers = []
        if headers:
            for k, v in headers.items():
                raw_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))

        scope = {
            "type": "http",
            "method": method,
            "headers": raw_headers,
        }

        sent_messages = []

        async def fake_receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def fake_send(msg):
            sent_messages.append(msg)

        asyncio.run(self.middleware(scope, fake_receive, fake_send))

        # Reconstruct response
        status = None
        resp_headers = {}
        body = b""
        for msg in sent_messages:
            if msg["type"] == "http.response.start":
                status = msg["status"]
                resp_headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in msg.get("headers", [])}
            elif msg["type"] == "http.response.body":
                body += msg.get("body", b"")

        return status, resp_headers, body

    def test_get_request_generates_etag_and_cache_control(self):
        status, headers, body = self._run_request(method="GET")
        self.assertEqual(status, 200)
        self.assertEqual(body, b'{"message": "hello world"}')
        self.assertIn("etag", headers)
        self.assertIn("cache-control", headers)
        self.assertEqual(headers["cache-control"], "private, no-cache")

        expected_etag = f'"{hashlib.sha1(body).hexdigest()}"'
        self.assertEqual(headers["etag"], expected_etag)

    def test_get_request_with_matching_if_none_match_returns_304(self):
        _, headers, body = self._run_request(method="GET")
        etag = headers["etag"]

        # Conditional request
        status, cond_headers, cond_body = self._run_request(method="GET", headers={"If-None-Match": etag})
        self.assertEqual(status, 304)
        self.assertEqual(cond_body, b"")
        self.assertEqual(cond_headers.get("etag"), etag)
        self.assertIn("cache-control", cond_headers)

    def test_get_request_with_wildcard_if_none_match_returns_304(self):
        status, _, cond_body = self._run_request(method="GET", headers={"If-None-Match": "*"})
        self.assertEqual(status, 304)
        self.assertEqual(cond_body, b"")

    def test_get_request_with_mismatched_if_none_match_returns_200(self):
        status, headers, body = self._run_request(method="GET", headers={"If-None-Match": '"different-etag"'})
        self.assertEqual(status, 200)
        self.assertEqual(body, b'{"message": "hello world"}')
        self.assertIn("etag", headers)

    def test_post_request_does_not_add_etag(self):
        status, headers, body = self._run_request(method="POST")
        self.assertEqual(status, 201)
        self.assertNotIn("etag", headers)


if __name__ == "__main__":
    unittest.main()
