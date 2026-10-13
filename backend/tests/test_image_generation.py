"""Image generation transport, authentication, context and persistence contracts."""
import asyncio
import base64
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI, Request
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
from util import auth_dependency_fakes
from ai.exceptions import AIError
from ai.image_provider import AIImageResponse, ImageGenerationError, OpenAIImageProvider
from ai.provider import AIProvider


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


with auth_dependency_fakes():
    session = load("image_test_session", ROOT / "utils/session.py")
    with patch.dict(sys.modules, {"utils.session": session}):
        routes = load("ai.image_routes_test", ROOT / "ai/image_routes.py")


def image_bytes():
    output = io.BytesIO()
    Image.new("RGB", (32, 24), "purple").save(output, "WEBP")
    return output.getvalue()


def request(payload=None, *, raw=None, cookie=True):
    async def receive():
        return {"type": "http.request", "body": raw if raw is not None else json.dumps(payload).encode(), "more_body": False}
    return Request({"type": "http", "method": "POST", "path": "/ai/images/generate",
                    "headers": [(b"cookie", b"access_token=test")] if cookie else [],
                    "query_string": b"", "scheme": "http", "server": ("test", 80)}, receive)


class ImageProviderTests(unittest.TestCase):
    def setUp(self):
        self.provider = OpenAIImageProvider()
        env = patch.dict(os.environ, {"OPENAI_IMAGE_API_KEY": "test-secret", "OPENAI_IMAGE_MODEL": "gpt-image-2.5-sunburst", "OPENAI_IMAGE_QUALITY": "low"})
        env.start()
        self.addCleanup(env.stop)
        transport = patch("httpx.Client.post")
        self.post = transport.start()
        self.addCleanup(transport.stop)
        self.post.return_value = httpx.Response(200, json={"data": [{"b64_json": base64.b64encode(image_bytes()).decode()}]})

    def generate(self):
        return self.provider.generate("Additional art direction: watercolor", {"title": "Moonsea", "description": "Twin moons"}, system_prompt=routes.COVER_PROMPT, functions=[], history=[])

    def test_inherits_provider_and_sends_model_quality_and_context(self):
        self.assertIsInstance(self.provider, AIProvider)
        result = self.generate()
        self.assertEqual(result.image, image_bytes())
        body = self.post.call_args.kwargs["json"]
        self.assertEqual(body["model"], "gpt-image-2.5-sunburst")
        self.assertEqual(body["quality"], "low")
        self.assertEqual(body["n"], 1)
        self.assertIn("watercolor", body["prompt"])
        self.assertIn('"title": "Moonsea"', body["prompt"])
        self.assertIn("Twin moons", body["prompt"])
        self.assertNotIn("response_format", body)

    def test_model_and_quality_are_read_from_environment(self):
        with patch.dict(os.environ, {"OPENAI_IMAGE_MODEL": "custom-model", "OPENAI_IMAGE_QUALITY": "high"}):
            self.generate()
        self.assertEqual(self.post.call_args.kwargs["json"]["model"], "custom-model")
        self.assertEqual(self.post.call_args.kwargs["json"]["quality"], "high")

    def test_missing_key_and_invalid_quality_do_not_call_upstream(self):
        for env in ({"OPENAI_IMAGE_API_KEY": ""}, {"OPENAI_IMAGE_QUALITY": "invalid"}):
            with self.subTest(env=env), patch.dict(os.environ, env), self.assertRaises(AIError) as error:
                self.generate()
            self.assertEqual(error.exception.status_code, 503)
        self.post.assert_not_called()

    def test_provider_errors_are_safe_and_not_retried(self):
        for upstream, expected in [(400, 502), (401, 503), (403, 503), (429, 429), (500, 502), (504, 504)]:
            self.post.reset_mock()
            self.post.return_value = httpx.Response(upstream, text="test-secret sensitive prompt")
            with self.subTest(status=upstream), self.assertRaises(AIError) as error:
                self.generate()
            self.assertEqual(error.exception.status_code, expected)
            self.assertNotIn("test-secret", str(error.exception))
            self.assertEqual(self.post.call_count, 1)

    def test_upstream_bad_requests_distinguish_billing_content_and_configuration(self):
        for code, param, status, message in [
            ("billing_hard_limit_reached", None, 503, "billing"),
            ("insufficient_quota", None, 503, "billing"),
            ("content_policy_violation", None, 422, "art direction"),
            ("model_not_found", "model", 503, "model access"),
            ("unsupported_value", "output_format", 503, "output_format"),
            ("invalid_value", "quality", 503, "quality"),
        ]:
            self.post.return_value = httpx.Response(400, json={"error": {
                "code": code, "param": param, "message": "test-secret Twin moons",
            }})
            with self.subTest(code=code, param=param), self.assertLogs("ai.image_provider", level="WARNING") as logs, self.assertRaises(AIError) as error:
                self.generate()
            self.assertEqual(error.exception.status_code, status)
            self.assertIn(message, str(error.exception))
            self.assertNotIn("test-secret", str(error.exception) + str(logs.output))
            self.assertNotIn("Twin moons", str(error.exception) + str(logs.output))

    def test_untrusted_metadata_is_not_logged(self):
        self.post.return_value = httpx.Response(400, json={"error": {
            "code": "test-secret", "param": {"private": "world"}, "message": "test-secret",
        }})
        with self.assertLogs("ai.image_provider", level="WARNING") as logs, self.assertRaises(AIError):
            self.generate()
        self.assertNotIn("test-secret", str(logs.output))
        self.assertIn('"code": "unknown"', str(logs.output))
        self.assertIn('"param": "unknown"', str(logs.output))

    def test_diagnostics_capture_provider_reason_and_request_id_without_secrets(self):
        self.post.return_value = httpx.Response(400, headers={"x-request-id": "req_test_123"}, json={"error": {
            "code": "moderation_blocked", "type": "image_generation_user_error", "param": None,
            "message": "Your request was rejected by the safety system. Input: Twin moons. Key: test-secret",
        }})
        with self.assertLogs("ai.image_provider", level="WARNING") as logs, self.assertRaises(ImageGenerationError) as failure:
            self.generate()
        details = failure.exception.diagnostics
        self.assertEqual(details["request_id"], "req_test_123")
        self.assertEqual(details["code"], "moderation_blocked")
        self.assertEqual(details["type"], "image_generation_user_error")
        self.assertEqual(details["model"], "gpt-image-2.5-sunburst")
        self.assertIn("rejected by the safety system", details["provider_message"])
        self.assertEqual(len(details["prompt_sha256"]), 64)
        self.assertGreater(details["prompt_characters"], 0)
        self.assertIn(details["diagnostic_id"], str(logs.output))
        for secret in ("test-secret", "Twin moons", "Moonsea"):
            self.assertNotIn(secret, json.dumps(details) + str(logs.output))

    def test_non_json_error_still_has_safe_diagnostic_reference(self):
        self.post.return_value = httpx.Response(502, text="private gateway content")
        with self.assertLogs("ai.image_provider", level="WARNING"), self.assertRaises(ImageGenerationError) as failure:
            self.generate()
        self.assertIsNone(failure.exception.diagnostics["provider_message"])
        self.assertTrue(failure.exception.diagnostics["diagnostic_id"])
        self.assertNotIn("private gateway", json.dumps(failure.exception.diagnostics))

    def test_transport_timeout(self):
        self.post.side_effect = httpx.ReadTimeout("secret")
        with self.assertRaises(AIError) as error:
            self.generate()
        self.assertEqual(error.exception.status_code, 504)

    def test_bad_image_response_rejected(self):
        for data in ({}, {"data": []}, {"data": [{"b64_json": "%%%"}]}, {"data": [{"b64_json": ""}]}, None):
            with self.subTest(data=data), self.assertRaises(AIError) as error:
                self.provider.extract_response(data)
            self.assertEqual(error.exception.status_code, 502)


class ImageRouteTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.payload = {"title": "Moonsea", "description": "Twin moons above a sea", "additional_input": "Watercolor"}
        self.mocks = {}
        for target, attribute, value in [(session, "get_session", {"user_id": 7}), (session, "extend_session", True),
                (routes, "check_generation_rate_limit", None), (routes.image_provider, "generate", AIImageResponse(image=image_bytes())),
                (routes, "store_generated_cover", {"s3_key": "images/generated.webp", "image_url": "https://example.com/cover.webp", "image_hash": "hash"})]:
            mock = patch.object(target, attribute, return_value=value)
            self.mocks[attribute] = mock.start()
            self.addCleanup(mock.stop)

    async def test_success_separates_prompt_from_title_and_description_context(self):
        result = await routes.generate_cover(request(self.payload))
        self.assertEqual(result["s3_key"], "images/generated.webp")
        args, kwargs = self.mocks["generate"].call_args
        self.assertIn("Watercolor", args[0])
        self.assertEqual(args[1], {"title": self.payload["title"], "description": self.payload["description"]})
        self.assertEqual(kwargs["system_prompt"], routes.COVER_PROMPT)
        self.mocks["store_generated_cover"].assert_called_once_with(image_bytes(), 7)

    async def test_optional_input_uses_default_prompt(self):
        await routes.generate_cover(request({"title": "Moonsea"}))
        self.assertIn("evocative visual style", self.mocks["generate"].call_args.args[0])

    async def test_authentication_precedes_generation(self):
        result = await routes.generate_cover(request(self.payload, cookie=False))
        self.assertEqual(result.status_code, 401)
        for auth in (None, {"user_id": 7, "is_guest": True}, {"user_id": None}):
            self.mocks["get_session"].return_value = auth
            result = await routes.generate_cover(request(self.payload))
            self.assertEqual(result.status_code, 401)
        self.mocks["generate"].assert_not_called()

    async def test_invalid_requests_never_generate(self):
        for payload in ({}, {"title": " "}, {"title": "Moonsea", "additional_input": "x" * 2001}, {"title": "Moonsea", "description": 12}, {"title": "Moonsea", "genre": "Fantasy"}):
            response = await routes.generate_cover(request(payload))
            self.assertEqual(response.status_code, 400)
        self.assertEqual((await routes.generate_cover(request(raw=b"{"))).status_code, 400)
        self.mocks["generate"].assert_not_called()

    async def test_rate_limit_stops_provider(self):
        self.mocks["check_generation_rate_limit"].side_effect = AIError(429, "Limit")
        self.assertEqual((await routes.generate_cover(request(self.payload))).status_code, 429)
        self.mocks["generate"].assert_not_called()

    async def test_provider_failure_does_not_store(self):
        self.mocks["generate"].side_effect = AIError(503, "Unavailable")
        self.assertEqual((await routes.generate_cover(request(self.payload))).status_code, 503)
        self.mocks["store_generated_cover"].assert_not_called()

    async def test_provider_diagnostics_reach_frontend(self):
        details = {"diagnostic_id": "test-id", "request_id": "req_test", "code": "moderation_blocked"}
        self.mocks["generate"].side_effect = ImageGenerationError(422, "Content rejected", details)
        response = await routes.generate_cover(request(self.payload))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(json.loads(response.body), {"error": "Content rejected", "diagnostics": details})
        self.mocks["store_generated_cover"].assert_not_called()

    async def test_deadline(self):
        async def slow(*args, **kwargs):
            await asyncio.sleep(10)
        with patch.object(routes.asyncio, "to_thread", side_effect=slow), patch.object(routes.image_provider, "REQUEST_TIMEOUT_SECONDS", 0.01):
            self.assertEqual((await routes.generate_cover(request(self.payload))).status_code, 504)

    async def test_asgi_connection_at_frontend_path(self):
        from fastapi import APIRouter
        parent = APIRouter(prefix="/ai")
        parent.include_router(routes.router)
        app = FastAPI()
        app.include_router(parent)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", cookies={"access_token": "test"}) as client:
            response = await client.post("/ai/images/generate", json=self.payload)
        self.assertEqual(response.status_code, 200)
        self.assertIn("image_url", response.json())


class CoverStorageTests(unittest.TestCase):
    def test_sanitized_image_is_stored_and_registered_for_user(self):
        with patch.object(routes, "store_image") as store, patch.object(routes.database, "get_db") as db, patch.object(routes, "resolve_image_url", return_value="https://example.com/cover.webp"):
            result = routes.store_generated_cover(image_bytes(), 7)
        self.assertTrue(result["s3_key"].endswith(".webp"))
        self.assertEqual(store.call_args.kwargs["content_type"], "image/webp")
        self.assertEqual(db.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value.execute.call_args.args[1][-1], 7)

    def test_invalid_image_never_reaches_storage(self):
        with patch.object(routes, "store_image") as store, self.assertRaises(AIError):
            routes.store_generated_cover(b"not an image", 7)
        store.assert_not_called()

    def test_storage_failure_is_safe_and_not_registered(self):
        with patch.object(routes, "store_image", side_effect=OSError("private storage details")), patch.object(routes.database, "get_db") as db, self.assertRaises(AIError) as error:
            routes.store_generated_cover(image_bytes(), 7)
        self.assertEqual(error.exception.status_code, 503)
        self.assertNotIn("private storage", str(error.exception))
        db.assert_not_called()
