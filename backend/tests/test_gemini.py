"""Provider tests use fake credentials and mocked HTTP; no Gemini calls are made."""

import copy
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from http.client import IncompleteRead
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from dotenv import load_dotenv

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.Gemini import DEFAULT_MODEL, Gemini
from ai.ai import AIError, AIResponse


def response_with(parts, finish_reason="STOP"):
    return {"candidates": [{"finishReason": finish_reason, "content": {"parts": parts}}]}


class GeminiTest(unittest.TestCase):
    def setUp(self):
        self.provider = Gemini()
        env = patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key", "GEMINI_MODEL": DEFAULT_MODEL})
        env.start()
        self.addCleanup(env.stop)
        upstream = patch("ai.Gemini.urlopen", side_effect=AssertionError("Unexpected network request"))
        self.urlopen = upstream.start()
        self.addCleanup(upstream.stop)

    def generate(self, **kwargs):
        return self.provider.generate("A prompt", {}, system_prompt="Instructions",
                                      functions=self.provider.function_declarations, history=[], **kwargs)

    def mock_response(self, data):
        self.urlopen.side_effect = None
        self.urlopen.return_value = io.BytesIO(json.dumps(data).encode("utf-8"))

    def assert_provider_error(self, operation, status):
        with self.assertRaises(AIError) as caught:
            operation()
        self.assertEqual(caught.exception.status_code, status)
        self.assertNotIn("fake-test-key", str(caught.exception))
        return caught.exception

    def test_standard_dotenv_loading_and_environment_precedence(self):
        source = Path(__file__).resolve().parents[1] / "ai/Gemini.py"
        with tempfile.TemporaryDirectory() as directory:
            env_file = Path(directory) / ".env"
            env_file.write_text("GEMINI_API_KEY=file-test-key\nGEMINI_MODEL=gemini-file-model\n")
            for environment, expected in (({}, "file-test-key"), ({"GEMINI_API_KEY": "environment-test-key"}, "environment-test-key")):
                with self.subTest(environment=environment), patch.dict(os.environ, environment, clear=True), \
                        patch("dotenv.main.find_dotenv", return_value=str(env_file)), \
                        patch("dotenv.load_dotenv", wraps=load_dotenv) as load:
                    spec = importlib.util.spec_from_file_location("ai._gemini_env_test", source)
                    module = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(module)
                    load.assert_called_once_with()
                    with patch.object(module, "urlopen", return_value=io.BytesIO(json.dumps(response_with([{"text": "Loaded"}])).encode())) as upstream:
                        result = module.Gemini().generate("Hi", {}, system_prompt="System", functions=[], history=[])
                    self.assertEqual(result.text, "Loaded")
                    self.assertEqual(upstream.call_args.args[0].get_header("X-goog-api-key"), expected)
                    self.assertIn("/gemini-file-model:generateContent", upstream.call_args.args[0].full_url)

    def test_request_preserves_unicode_history_context_and_uses_auto_tools(self):
        context = {"world": {"description": "# 月海\n\nFull current lore."}, "entity": {"description": "An unsaved revision."}}
        history = [{"role": "user", "content": "First question"}, {"role": "assistant", "content": "Old answer"}]
        before = copy.deepcopy((context, history))
        self.mock_response(response_with([{"text": "An answer"}]))
        result = self.provider.generate('Update "月海".\nKeep the outline.', context, system_prompt="System instructions",
                                        functions=self.provider.function_declarations, history=history)
        request = self.urlopen.call_args.args[0]
        self.assertEqual(result, AIResponse(text="An answer"))
        self.assertEqual(request.method, "POST")
        self.assertEqual(request.full_url, f"https://generativelanguage.googleapis.com/v1beta/models/{DEFAULT_MODEL}:generateContent")
        self.assertEqual(request.get_header("Content-type"), "application/json")
        self.assertEqual(request.get_header("X-goog-api-key"), "fake-test-key")
        self.assertNotIn("fake-test-key", request.full_url)
        self.assertNotIn(b"fake-test-key", request.data)
        self.assertEqual(self.urlopen.call_args.kwargs, {"timeout": 5})
        body = json.loads(request.data)
        self.assertEqual(body["toolConfig"], {"functionCallingConfig": {"mode": "AUTO"}})
        self.assertEqual(body["tools"], [{"functionDeclarations": self.provider.function_declarations}])
        self.assertEqual(body["systemInstruction"]["parts"][0]["text"], "System instructions")
        self.assertEqual([message["role"] for message in body["contents"]], ["user", "model", "user"])
        self.assertEqual(json.loads(body["contents"][-1]["parts"][0]["text"]), {"context": context})
        self.assertEqual(body["contents"][-1]["parts"][1]["text"], 'USER REQUEST:\nUpdate "月海".\nKeep the outline.')
        self.assertEqual((context, history), before)
        self.assertTrue(self.urlopen.return_value.closed)

    def test_missing_key_and_invalid_model_fail_before_network_access(self):
        for environment in ({"GEMINI_API_KEY": ""}, {"GEMINI_API_KEY": " \t "}, {"GEMINI_MODEL": "https://other.invalid"}, {"GEMINI_MODEL": "gemini-../bad"}):
            with self.subTest(environment=environment), patch.dict(os.environ, environment):
                self.assert_provider_error(self.generate, 503)
        self.urlopen.assert_not_called()

    def test_default_model_and_trimmed_environment_values(self):
        for model, expected in (("", DEFAULT_MODEL), ("   ", DEFAULT_MODEL), (" gemini-custom ", "gemini-custom")):
            with self.subTest(model=model), patch.dict(os.environ, {"GEMINI_API_KEY": " fake-test-key ", "GEMINI_MODEL": model}):
                self.mock_response(response_with([{"text": "Answer"}]))
                self.generate()
                request = self.urlopen.call_args.args[0]
                self.assertEqual(request.get_header("X-goog-api-key"), "fake-test-key")
                self.assertIn(f"/{expected}:generateContent", request.full_url)

    def test_http_errors_close_response_and_hide_provider_details(self):
        for code, status in ((400, 502), (401, 503), (403, 503), (404, 503), (408, 504), (429, 429), (500, 502), (504, 504)):
            with self.subTest(code=code):
                body = io.BytesIO(b"Provider detail containing fake-test-key")
                self.urlopen.side_effect = HTTPError("https://provider.invalid/fake-test-key", code, "fake-test-key", {}, body)
                error = self.assert_provider_error(self.generate, status)
                self.assertTrue(body.closed)
                if status == 504:
                    self.assertEqual(str(error), self.provider.TIMEOUT_MESSAGE)

    def test_network_and_response_read_errors_are_sanitized(self):
        failures = ((TimeoutError("fake-test-key"), 504), (URLError(TimeoutError("fake-test-key")), 504),
                    (URLError("fake-test-key"), 502), (OSError("fake-test-key"), 502),
                    (IncompleteRead(b"fake-test-key"), 502))
        for failure, status in failures:
            with self.subTest(failure=type(failure).__name__):
                self.urlopen.side_effect = failure
                self.assert_provider_error(self.generate, status)

    def test_malformed_json_or_unexpected_response_shape_is_rejected(self):
        for raw in (b"not JSON fake-test-key", b"[]", b"null", b"{}"):
            with self.subTest(raw=raw):
                self.urlopen.side_effect = None
                self.urlopen.return_value = io.BytesIO(raw)
                self.assert_provider_error(self.generate, 502)
                self.assertTrue(self.urlopen.return_value.closed)

    def test_text_parts_join_without_exposing_thoughts_or_inline_data(self):
        data = response_with([None, {"thought": True, "text": "Private reasoning"}, {"inlineData": {"data": "image"}},
                              {"text": "  # 月海\n"}, {"text": "\n**Bright** islands.  "}])
        self.assertEqual(self.provider.extract_response(data), AIResponse(text="# 月海\n\n**Bright** islands."))

    def test_extracts_multiple_calls_and_does_not_leak_provider_metadata(self):
        calls = [{"name": "create_world", "args": {"title": "Moonsea"}, "id": "provider-id"},
                 {"name": "update_entity", "args": {"description": "New lore"}}]
        data = response_with([{"text": "Proposals"}, {"functionCall": calls[0], "thoughtSignature": "opaque"},
                              {"thought": True, "functionCall": {"name": "private", "args": {}}}, {"functionCall": calls[1]}])
        self.assertEqual(self.provider.extract_response(data), AIResponse(text="Proposals", function_calls=[
            {"name": call["name"], "args": call["args"]} for call in calls
        ]))

    def test_blocked_truncated_and_unfinished_responses_never_produce_proposals(self):
        self.assert_provider_error(lambda: self.provider.extract_response({"promptFeedback": {"blockReason": "SAFETY"}}), 422)
        for reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "MAX_TOKENS", "OTHER", "MALFORMED_FUNCTION_CALL", None):
            with self.subTest(reason=reason):
                data = response_with([{"functionCall": {"name": "create_world", "args": {}}}], reason)
                self.assert_provider_error(lambda: self.provider.extract_response(data), 422 if reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY") else 502)

    def test_malformed_candidates_parts_and_calls_are_rejected(self):
        invalid = [None, [], {}, {"candidates": []}, {"candidates": [None]}, {"candidates": "bad"},
                   {"candidates": [{"finishReason": "STOP", "content": []}]}, response_with(None),
                   response_with([]), response_with([{"text": "  "}]), response_with([{"thought": True, "text": "private"}])]
        for call in (None, [], {}, {"name": "patch_world"}, {"name": 42, "args": {}}, {"name": "patch_world", "args": []}):
            invalid.append(response_with([{"functionCall": call}]))
        for data in invalid:
            with self.subTest(data=data):
                self.assert_provider_error(lambda: self.provider.extract_response(data), 502)

    def test_six_calls_allowed_but_seven_rejected(self):
        part = {"functionCall": {"name": "update_world", "args": {"genre": "Fantasy"}}}
        self.assertEqual(len(self.provider.extract_response(response_with([part] * 6)).function_calls), 6)
        self.assert_provider_error(lambda: self.provider.extract_response(response_with([part] * 7)), 502)
