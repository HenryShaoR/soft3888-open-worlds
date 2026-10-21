"""Provider tests use fake credentials and mocked SDK HTTP transport; no Gemini calls are made."""

import copy
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from google.genai import types
from google.genai.models import Models

from dotenv import load_dotenv

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.gemini import DEFAULT_MODEL, Gemini
from ai.exceptions import AIError
from ai.provider import AIResponse
from ai.tools.world import CreateWorldTool, UpdateWorldTool
from ai.tools import default_tools


def response_with(parts, finish_reason="STOP"):
    return {"candidates": [{"finishReason": finish_reason, "content": {"parts": parts}}]}


class GeminiTest(unittest.TestCase):
    def setUp(self):
        self.tools = [CreateWorldTool(), UpdateWorldTool()]
        self.provider = Gemini(tools=self.tools)
        env = patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key", "GEMINI_MODEL": DEFAULT_MODEL})
        env.start()
        self.addCleanup(env.stop)
        upstream = patch("httpx.Client.send", side_effect=AssertionError("Unexpected network request"))
        self.send = upstream.start()
        self.addCleanup(upstream.stop)

    def generate(self, **kwargs):
        return self.provider.generate("A prompt", {}, system_prompt="Instructions",
                                      functions=self.provider.function_declarations, history=[], **kwargs)

    def mock_response(self, data):
        self.send.side_effect = None
        self.send.return_value = httpx.Response(200, content=json.dumps(data).encode("utf-8"))

    def assert_provider_error(self, operation, status):
        with self.assertRaises(AIError) as caught:
            operation()
        self.assertEqual(caught.exception.status_code, status)
        self.assertNotIn("fake-test-key", str(caught.exception))
        return caught.exception

    def test_standard_dotenv_loading_and_environment_precedence(self):
        source = Path(__file__).resolve().parents[1] / "ai/gemini.py"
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
                    with patch("httpx.Client.send", return_value=httpx.Response(200, json=response_with([{"text": "Loaded"}]))) as upstream:
                        result = module.Gemini(tools=[]).generate("Hi", {}, system_prompt="System", functions=[], history=[])
                    self.assertEqual(result.text, "Loaded")
                    self.assertEqual(upstream.call_args.args[0].headers["x-goog-api-key"], expected)
                    self.assertIn("/gemini-file-model:generateContent", str(upstream.call_args.args[0].url))

    def test_request_preserves_unicode_history_context_and_uses_auto_tools(self):
        context = {"world": {"description": "# 月海\n\nFull current lore."}, "entity": {"description": "An unsaved revision."}}
        history = [{"role": "user", "content": "First question"}, {"role": "assistant", "content": "Old answer"}]
        before = copy.deepcopy((context, history))
        self.mock_response(response_with([{"text": "An answer"}]))
        result = self.provider.generate('Update "月海".\nKeep the outline.', context, system_prompt="System instructions",
                                        functions=self.provider.function_declarations, history=history)
        request = self.send.call_args.args[0]
        self.assertEqual(result, AIResponse(text="An answer"))
        self.assertEqual(request.method, "POST")
        self.assertEqual(str(request.url), f"https://generativelanguage.googleapis.com/v1beta/models/{DEFAULT_MODEL}:generateContent")
        self.assertEqual(request.headers["content-type"], "application/json")
        self.assertEqual(request.headers["x-goog-api-key"], "fake-test-key")
        self.assertNotIn("fake-test-key", str(request.url))
        self.assertNotIn(b"fake-test-key", request.content)
        for timeout in request.extensions["timeout"].values():
            self.assertGreater(timeout, 0)
            self.assertLessEqual(timeout, self.provider.REQUEST_TIMEOUT_SECONDS)
        body = json.loads(request.content)
        self.assertEqual(body["toolConfig"], {"functionCallingConfig": {"mode": "AUTO"}})
        body_tools = body["tools"][0]["functionDeclarations"]
        self.assertEqual([tool["name"] for tool in body_tools], [tool["name"] for tool in self.provider.function_declarations])
        self.assertEqual(body["systemInstruction"]["parts"][0]["text"], "System instructions")
        self.assertEqual([message["role"] for message in body["contents"]], ["user", "model", "user"])
        self.assertEqual(json.loads(body["contents"][-1]["parts"][0]["text"]), {"context": context})
        self.assertEqual(body["contents"][-1]["parts"][1]["text"], 'USER REQUEST:\nUpdate "月海".\nKeep the outline.')
        self.assertEqual((context, history), before)
        self.assertTrue(self.send.return_value.is_closed)

    def test_missing_key_fails_before_network_access(self):
        for environment in ({"GEMINI_API_KEY": ""}, {"GEMINI_API_KEY": " \t "}):
            with self.subTest(environment=environment), patch.dict(os.environ, environment):
                self.assert_provider_error(self.generate, 503)
        self.send.assert_not_called()

    def test_all_registered_pydantic_schemas_reach_sdk_without_losing_constraints(self):
        provider = Gemini(default_tools())
        self.mock_response(response_with([{"text": "Hello"}]))
        provider.generate("Hello", {}, system_prompt="System", functions=provider.function_declarations, history=[])
        body = json.loads(self.send.call_args.args[0].content)
        declarations = body["tools"][0]["functionDeclarations"]
        self.assertEqual(len(declarations), 10)
        for declaration, tool in zip(declarations, provider.tools.values()):
            self.assertEqual(declaration["parameters_json_schema"], tool.parameters_schema)
            self.assertNotIn("parameters", declaration)
        batch = next(item for item in declarations if item["name"] == "batch_relation_creation")
        self.assertEqual(batch["parameters_json_schema"]["properties"]["relations"]["minItems"], 2)
        self.assertEqual(batch["parameters_json_schema"]["properties"]["relations"]["maxItems"], 50)
        entity = next(item for item in declarations if item["name"] == "create_entity")
        schema = entity["parameters_json_schema"]
        self.assertEqual(schema["$defs"]["RelationCreationArguments"]["properties"]["relation_type"]["maxLength"], 5)
        self.assertFalse(schema["additionalProperties"])

    def test_server_deadline_meets_gemini_minimum_with_client_timeout(self):
        def respond(request, **kwargs):
            for timeout in request.extensions["timeout"].values():
                self.assertGreater(timeout, 0)
                self.assertLessEqual(timeout, 5)
            if int(request.headers["x-server-timeout"]) < 10:
                return httpx.Response(400, json={"error": {
                    "code": 400, "status": "INVALID_ARGUMENT",
                    "message": "Manually set deadline 5s is too short. Minimum allowed deadline is 10s.",
                }})
            return httpx.Response(200, json=response_with([{"text": "Hello"}]))

        self.send.side_effect = respond
        with patch.object(self.provider, "REQUEST_TIMEOUT_SECONDS", 5):
            self.assertEqual(self.generate(), AIResponse(text="Hello"))
        self.assertEqual(self.send.call_count, 1)

    def test_default_model_and_trimmed_environment_values(self):
        for model, expected in (("", DEFAULT_MODEL), ("   ", DEFAULT_MODEL), (" gemini-custom ", "gemini-custom"), ("models/gemini-custom", "gemini-custom")):
            with self.subTest(model=model), patch.dict(os.environ, {"GEMINI_API_KEY": " fake-test-key ", "GEMINI_MODEL": model}):
                self.mock_response(response_with([{"text": "Answer"}]))
                self.generate()
                request = self.send.call_args.args[0]
                self.assertEqual(request.headers["x-goog-api-key"], "fake-test-key")
                self.assertIn(f"/{expected}:generateContent", str(request.url))

    def test_sdk_rejects_invalid_model_paths_without_sending_a_request(self):
        with patch.dict(os.environ, {"GEMINI_MODEL": "../invalid-model"}):
            self.assert_provider_error(self.generate, 502)
        self.send.assert_not_called()

    def test_sdk_api_errors_hide_provider_details_and_only_retry_transient_failures(self):
        for code, status in ((400, 502), (401, 503), (403, 503), (404, 503), (408, 504), (429, 429), (500, 503), (502, 503), (503, 503), (504, 504)):
            with self.subTest(code=code):
                self.send.reset_mock()
                self.send.side_effect = None
                self.send.return_value = httpx.Response(code, json={"error": {"code": code, "message": "fake-test-key"}})
                with patch("ai.gemini.sleep"), self.assertLogs("ai.gemini", level="WARNING") as logs:
                    error = self.assert_provider_error(self.generate, status)
                self.assertNotIn("fake-test-key", " ".join(logs.output))
                self.assertIn(f"HTTP {code}", " ".join(logs.output))
                self.assertEqual(self.send.call_count, 2 if code in (500, 502, 503) else 1)
                if status == 504:
                    self.assertEqual(str(error), self.provider.TIMEOUT_MESSAGE)

    def batch_response_with_service_tier(self):
        rows = [
            {"source_entity_id": 175, "other_entity_id": 174, "relation_type": "in", "direction": "outgoing"},
            {"source_entity_id": 178, "other_entity_id": 174, "relation_type": "in", "direction": "outgoing"},
            {"source_entity_id": 177, "other_entity_id": 174, "relation_type": "in", "direction": "outgoing"},
            {"source_entity_id": 176, "other_entity_id": 174, "relation_type": "in", "direction": "outgoing"},
            {"source_entity_id": 175, "other_entity_id": 177, "relation_type": "ally", "direction": "outgoing", "color": "#4287f5"},
            {"source_entity_id": 175, "other_entity_id": 176, "relation_type": "rival", "direction": "outgoing", "color": "#f54242"},
            {"source_entity_id": 175, "other_entity_id": 178, "relation_type": "ally", "direction": "outgoing", "color": "#42f554"},
            {"source_entity_id": 177, "other_entity_id": 176, "relation_type": "rival", "direction": "outgoing", "color": "#f54242"},
            {"source_entity_id": 177, "other_entity_id": 178, "relation_type": "ally", "direction": "outgoing", "color": "#42f554"},
        ]
        payload = response_with([{"functionCall": {"name": "batch_relation_creation", "args": {"relations": rows}, "id": "call_884094"}}])
        payload["usageMetadata"] = {"promptTokenCount": 6573, "candidatesTokenCount": 381,
                                    "totalTokenCount": 6954, "serviceTier": "standard"}
        payload["modelVersion"] = "gemini-3.5-flash-lite"
        context = {"world": {"id": "1"}, "relation": {"world_id": "1", "relations": [], "entities": [
            {"id": entity_id, "name": name, "entity_type": "location" if entity_id == 174 else "faction"}
            for entity_id, name in zip(range(174, 179), ("Hogwarts", "Gryffindor", "Slytherin", "Ravenclaw", "Hufflepuff"))
        ]}}
        return payload, context

    def test_batch_response_with_new_service_tier_metadata_returns_all_nine_proposals(self):
        payload, context = self.batch_response_with_service_tier()
        # Unknown fields can also arrive at other levels of the provider envelope.
        payload["futureResponseMetadata"] = {"provider": "new field"}
        payload["candidates"][0]["futureCandidateMetadata"] = {"score": 1}
        payload["candidates"][0]["content"]["parts"][0]["futurePartMetadata"] = True
        raw = json.dumps(payload, indent=3)
        self.send.side_effect = None
        self.send.return_value = httpx.Response(200, text=raw)
        provider = Gemini(default_tools())
        response = provider.generate("Create the house relationships", context, system_prompt="System")
        result = provider.respond("Create the house relationships", context, system_prompt="System", history=[])
        self.assertEqual(response.function_calls[0]["args"], payload["candidates"][0]["content"]["parts"][0]["functionCall"]["args"])
        self.assertEqual(len(result["proposals"]), 9)
        self.assertEqual([item["base"]["entity_id"] for item in result["proposals"][:4]], ["175", "178", "177", "176"])
        self.assertTrue(all(item["function"] == "relation_creation" for item in result["proposals"]))

    def test_ignoring_provider_metadata_does_not_relax_tool_argument_validation(self):
        payload, context = self.batch_response_with_service_tier()
        payload["candidates"][0]["content"]["parts"][0]["functionCall"]["args"]["relations"][0]["unknown_argument"] = True
        raw = json.dumps(payload, indent=3)
        self.send.side_effect = None
        self.send.return_value = httpx.Response(200, text=raw)
        provider = Gemini(default_tools())
        self.assert_provider_error(lambda: provider.respond("Create", context, system_prompt="System", history=[]), 502)

    def test_new_provider_metadata_does_not_bypass_safety_rejection(self):
        payload = response_with([{"text": "Blocked"}], finish_reason="SAFETY")
        payload["usageMetadata"] = {"serviceTier": "standard"}
        self.mock_response(payload)
        self.assert_provider_error(self.generate, 422)

    def test_network_and_response_read_errors_are_sanitized(self):
        failures = ((TimeoutError("fake-test-key"), 504), (httpx.ReadTimeout("fake-test-key"), 504),
                    (httpx.ConnectError("fake-test-key"), 502), (OSError("fake-test-key"), 502),
                    (httpx.RemoteProtocolError("fake-test-key"), 502))
        for failure, status in failures:
            with self.subTest(failure=type(failure).__name__):
                self.send.side_effect = failure
                self.assert_provider_error(self.generate, status)

    def test_transient_server_error_recovers_without_changing_request(self):
        for code in (500, 502, 503):
            with self.subTest(code=code):
                self.send.reset_mock()
                self.send.side_effect = [
                    httpx.Response(code, json={"error": {"code": code, "message": "Unavailable"}}),
                    httpx.Response(200, json=response_with([{"text": "Recovered"}])),
                ]
                with patch("ai.gemini.sleep"):
                    self.assertEqual(self.generate(), AIResponse(text="Recovered"))
                self.assertEqual(self.send.call_count, 2)
                first, second = [call.args[0] for call in self.send.call_args_list]
                self.assertEqual(first.content, second.content)

    def test_retry_uses_remaining_deadline(self):
        self.send.side_effect = [
            httpx.Response(503, json={"error": {"code": 503}}),
            httpx.Response(200, json=response_with([{"text": "Recovered"}])),
        ]
        with patch.object(self.provider, "REQUEST_TIMEOUT_SECONDS", 5), \
                patch("ai.gemini.monotonic", side_effect=[100, 100, 103, 103.25]), \
                patch("ai.gemini.sleep"):
            self.assertEqual(self.generate(), AIResponse(text="Recovered"))
        first, second = [call.args[0] for call in self.send.call_args_list]
        self.assertEqual(set(first.extensions["timeout"].values()), {5})
        self.assertEqual(set(second.extensions["timeout"].values()), {1.75})

    def test_retry_is_not_started_after_deadline(self):
        self.send.side_effect = None
        self.send.return_value = httpx.Response(503, json={"error": {"code": 503}})
        with patch.object(self.provider, "REQUEST_TIMEOUT_SECONDS", 5), \
                patch("ai.gemini.monotonic", side_effect=[100, 100, 105]), \
                patch("ai.gemini.sleep") as sleep:
            self.assert_provider_error(self.generate, 504)
        self.assertEqual(self.send.call_count, 1)
        sleep.assert_not_called()

    def test_malformed_json_or_unexpected_response_shape_is_rejected(self):
        for raw in (b"not JSON fake-test-key", b"[]", b"null", b"{}"):
            with self.subTest(raw=raw):
                self.send.side_effect = None
                self.send.return_value = httpx.Response(200, content=raw)
                self.assert_provider_error(self.generate, 502)
                self.assertTrue(self.send.return_value.is_closed)

    def test_text_parts_join_without_exposing_thoughts_or_inline_data(self):
        data = response_with([{"thought": True, "text": "Private reasoning"}, {"inlineData": {"data": "aW1hZ2U="}},
                              {"text": "  # 月海\n"}, {"text": "\n**Bright** islands.  "}])
        self.assertEqual(self.provider.extract_response(types.GenerateContentResponse.model_validate(data)), AIResponse(text="# 月海\n\n**Bright** islands."))

    def test_extracts_multiple_calls_and_does_not_leak_provider_metadata(self):
        calls = [{"name": "create_world", "args": {"title": "Moonsea"}, "id": "provider-id"},
                 {"name": "update_entity", "args": {"description": "New lore"}}]
        data = response_with([{"text": "Proposals"}, {"functionCall": calls[0], "thoughtSignature": "b3BhcXVl"},
                              {"thought": True, "functionCall": {"name": "private", "args": {}}}, {"functionCall": calls[1]}])
        self.assertEqual(self.provider.extract_response(types.GenerateContentResponse.model_validate(data)), AIResponse(text="Proposals", function_calls=[
            {"name": call["name"], "args": call["args"]} for call in calls
        ]))

    def test_blocked_truncated_and_unfinished_responses_never_produce_proposals(self):
        self.assert_provider_error(lambda: self.provider.extract_response(types.GenerateContentResponse(prompt_feedback={"block_reason": "SAFETY"})), 422)
        for reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "MAX_TOKENS", "OTHER", "MALFORMED_FUNCTION_CALL", None):
            with self.subTest(reason=reason):
                data = response_with([{"functionCall": {"name": "create_world", "args": {}}}], reason)
                self.assert_provider_error(lambda: self.provider.extract_response(types.GenerateContentResponse.model_validate(data)), 422 if reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY") else 502)

    def test_malformed_candidates_parts_and_calls_are_rejected(self):
        invalid = [None, [], {}, {"candidates": []}, {"candidates": [None]}, {"candidates": "bad"},
                   {"candidates": [{"finishReason": "STOP", "content": []}]}, response_with(None),
                   response_with([]), response_with([{"text": "  "}]), response_with([{"thought": True, "text": "private"}])]
        for call in (None, [], {"name": 42, "args": {}}, {"name": "patch_world", "args": []}):
            invalid.append(response_with([{"functionCall": call}]))
        for data in invalid:
            with self.subTest(data=data):
                self.mock_response(data)
                self.assert_provider_error(self.generate, 502)

    def test_max_calls_allowed_but_exceeded_rejected(self):
        part = {"functionCall": {"name": "update_world", "args": {"genre": "Fantasy"}}}
        max_calls = self.provider.MAX_FUNCTION_CALLS
        self.assertEqual(len(self.provider.extract_response(types.GenerateContentResponse.model_validate(response_with([part] * max_calls))).function_calls), max_calls)
        self.assert_provider_error(lambda: self.provider.extract_response(types.GenerateContentResponse.model_validate(response_with([part] * (max_calls + 1)))), 502)

    def test_sdk_automatic_execution_is_disabled_while_model_tool_selection_is_auto(self):
        self.mock_response(response_with([{"functionCall": {"name": "update_world", "args": {"genre": "Fantasy"}}}]))
        with patch.object(Models, "generate_content", autospec=True, side_effect=Models.generate_content) as generate:
            result = self.generate()
        config = generate.call_args.kwargs["config"]
        self.assertTrue(config.automatic_function_calling.disable)
        self.assertEqual(config.tool_config.function_calling_config.mode, "AUTO")
        self.assertEqual(len(config.tools[0].function_declarations), 2)
        self.assertEqual(result.function_calls, [{"name": "update_world", "args": {"genre": "Fantasy"}}])
        self.assertEqual(self.send.call_count, 1)

    def test_sdk_closes_connections_after_success_or_failure(self):
        for fails in (False, True):
            with self.subTest(fails=fails), patch.object(httpx.Client, "close", autospec=True, side_effect=httpx.Client.close) as close:
                self.mock_response(response_with([{"text": "Answer"}]))
                if fails:
                    self.send.side_effect = httpx.ConnectError("fake-test-key")
                    self.assert_provider_error(self.generate, 502)
                else:
                    self.generate()
                self.assertTrue(close.called)
                self.assertTrue(all(call.args[0].is_closed for call in close.call_args_list))

if __name__ == '__main__':
    unittest.main()
