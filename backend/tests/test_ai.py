import asyncio
import copy
import importlib.util
import io
import json
import os
import sys
import threading
import unittest
from http.client import IncompleteRead
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.Gemini import DEFAULT_MODEL, Gemini
from ai.ai import AIResponse, ai as AIStrategy

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from util import auth_dependency_fakes


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# Keep the real authentication decorator, with all database/Redis/logging I/O
# isolated. Load under unique names so other endpoint tests retain their fakes.
with auth_dependency_fakes():
    session = load_module("_ai_test_session", TESTS_DIR.parent / "utils/session.py")
    with patch.dict(sys.modules, {"utils.session": session}):
        ai = load_module("_ai_test_endpoint", TESTS_DIR.parent / "ai/routes.py")


WORLD_FIELDS = {"title": "Moonsea", "genre": "Fantasy", "tags": ["Magic"],
                "description": "# Moonsea\n\n## History\nOld story.\n\n## Culture\nMemory bells."}
ENTITY_FIELDS = {"name": "The Keeper", "entity_type": "character", "tags": ["Guide"],
                 "description": "## History\nAn old keeper.\n\n## Role\nProtects the library."}
TEXT_RESPONSE = "**Worldbuilding** connects history, culture and geography."


def provider_response(text=TEXT_RESPONSE, finish_reason="STOP", calls=None):
    parts = ([{"text": text}] if text else []) + [{"functionCall": call} for call in (calls or [])]
    return {"candidates": [{"finishReason": finish_reason, "content": {"parts": parts}}]}


def request_for(payload=None, *, raw=None, cookie=True, path="/ai/chat"):
    if raw is None:
        raw = json.dumps(payload).encode("utf-8")
    async def receive():
        return {"type": "http.request", "body": raw, "more_body": False}
    return Request({"type": "http", "method": "POST", "path": path,
                    "headers": [(b"cookie", b"access_token=test-session")] if cookie else [],
                    "query_string": b"", "server": ("testserver", 80), "scheme": "http"}, receive)


class AIChatTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.payload = {"prompt": "Create a world in the setting of Warhammer 40k.",
                        "context": {"world": copy.deepcopy(WORLD_FIELDS), "entity": copy.deepcopy(ENTITY_FIELDS)}}
        self.environment = patch.dict(os.environ, {
            "GEMINI_API_KEY": "fake-secret-for-unit-tests",
            "GEMINI_MODEL": DEFAULT_MODEL,
        })
        self.environment.start()
        self.addCleanup(self.environment.stop)
        get_session = patch.object(session, "get_session", return_value={"user_id": 1})
        self.get_session = get_session.start()
        self.addCleanup(get_session.stop)
        extend_session = patch.object(session, "extend_session", return_value=True)
        extend_session.start()
        self.addCleanup(extend_session.stop)
        upstream = patch("ai.Gemini.urlopen", side_effect=AssertionError("Unexpected provider request"))
        self.urlopen = upstream.start()
        self.addCleanup(upstream.stop)

    def mock_provider(self, result):
        self.urlopen.side_effect = None
        self.urlopen.return_value = io.BytesIO(json.dumps(result).encode("utf-8"))

    def assert_error(self, result, status):
        self.assertIsInstance(result, JSONResponse)
        self.assertEqual(result.status_code, status)
        body = json.loads(result.body)
        self.assertEqual(set(body), {"error"})
        self.assertIsInstance(body["error"], str)
        self.assertNotIn("fake-secret-for-unit-tests", body["error"])
        return body["error"]

    def add_relationship_context(self):
        self.payload["context"]["world"]["id"] = "1"
        self.payload["context"]["entity"]["id"] = "10"
        self.payload["context"]["relation"] = {
            "world_id": "1", "entity_id": "10",
            "entities": [{"id": 20, "name": "Archive", "entity_type": "location"}],
            "relations": [{"key": "existing-5", "relation_id": 5, "other_entity_id": 20,
                           "relation_type": "guards", "directed": True, "direction": "outgoing", "color": "#123abc"}],
        }

    async def test_home_entity_creation_returns_world_error_without_calling_provider(self):
        for prompt in ("Create an entity", "Can you create a new character?", "Generate 3 NPCs", "I want a new faction",
                       "Please make me an item", "CREATE A LOCATION", "Add a historical event", "Design another concept"):
            with self.subTest(prompt=prompt):
                result = await ai.chat(request=request_for({"prompt": prompt, "context": {"page": "/home"}}))
                self.assertEqual(self.assert_error(result, 422), "You need to create a world first.")
        self.urlopen.assert_not_called()

    async def test_home_entity_tool_is_guarded_for_requests_not_matched_by_preflight(self):
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": ENTITY_FIELDS}]))
        result = await ai.chat(request=request_for({"prompt": "A wandering captain needs a backstory.", "context": {"page": "/home"}}))
        self.assertEqual(self.assert_error(result, 422), "You need to create a world first.")
        self.assertEqual(self.urlopen.call_count, 1)

    async def test_home_questions_and_world_creation_remain_available(self):
        for prompt in ("What is an entity?", "How do I create an entity?", "Create a world with characters",
                       "Don't create an entity; explain the concept", "Make a list of entity types"):
            with self.subTest(prompt=prompt):
                self.mock_provider(provider_response())
                result = await ai.chat(request=request_for({"prompt": prompt, "context": {"page": "/home"}}))
                self.assertEqual(result["response"], TEXT_RESPONSE)
        self.assertEqual(self.urlopen.call_count, 5)

    async def test_entity_creation_in_a_world_still_calls_provider(self):
        self.add_relationship_context()
        self.payload["context"]["page"] = "/worlds/1/entities/new"
        self.payload["prompt"] = "Create an entity"
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": {
            **ENTITY_FIELDS, "relations": [{"other_entity_id": 20, "relation_type": "owns"}],
        }}]))
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result["proposals"][0]["function"], "create_entity")

    async def test_relationship_tools_receive_current_context_and_return_reviewable_proposals(self):
        self.add_relationship_context()
        for function, arguments in (("relation_creation", {"other_entity_id": 20, "relation_type": "lives"}),
                                    ("relation_update", {"relation_key": "existing-5", "relation_type": "guard"})):
            with self.subTest(function=function):
                self.payload["prompt"] = "Revise the keeper's connection to the Archive"
                self.mock_provider(provider_response(text="", calls=[{"name": function, "args": arguments}]))
                result = await ai.chat(request=request_for(self.payload))
                proposal = result["proposals"][0]
                self.assertEqual(proposal["function"], function)
                self.assertEqual(proposal["target"], "relation")
                self.assertEqual(proposal["base"]["entity_id"], "10")
                body = json.loads(self.urlopen.call_args.args[0].data)
                self.assertEqual(len(body["tools"][0]["functionDeclarations"]), 8)
                self.assertEqual(json.loads(body["contents"][-1]["parts"][0]["text"])["context"], self.payload["context"])
                self.assertIn("relation_creation", body["systemInstruction"]["parts"][0]["text"])
                self.assertIn("relation_update", body["systemInstruction"]["parts"][0]["text"])

    async def test_invalid_relationship_context_rejected_before_provider(self):
        for fields in ({"world_id": "2"}, {"entity_id": "11"}, {"relations": "invalid"},
                       {"entities": [{"id": 0, "name": "Invalid", "entity_type": "character"}]}):
            self.add_relationship_context()
            self.payload["context"]["relation"].update(fields)
            self.assert_error(await ai.chat(request=request_for(self.payload)), 400)
        self.urlopen.assert_not_called()

    async def test_relationship_tool_failures_are_actionable_errors(self):
        self.add_relationship_context()
        for name, arguments, status in (("relation_creation", {"other_entity_id": 999, "relation_type": "ally"}, 422),
                                        ("relation_update", {"relation_key": "missing", "directed": False}, 422),
                                        ("relation_update", {"relation_key": "existing-5", "color": "red"}, 502)):
            self.mock_provider(provider_response(text="", calls=[{"name": name, "args": arguments}]))
            self.assert_error(await ai.chat(request=request_for(self.payload)), status)

    async def test_create_entity_includes_reviewable_relationships_and_short_label_instructions(self):
        self.add_relationship_context()
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": {
            **ENTITY_FIELDS, "relations": [{"other_entity_id": 20, "relation_type": "owns", "directed": True}],
        }}]))
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(len(result["proposals"]), 1)
        self.assertEqual(result["proposals"][0]["relationships"][0]["arguments"]["relation_type"], "owns")
        body = json.loads(self.urlopen.call_args.args[0].data)
        prompt = body["systemInstruction"]["parts"][0]["text"]
        self.assertIn("at most 5 LETTERS", prompt)
        self.assertIn("reviewed together", prompt)

    async def test_world_only_context_can_create_an_entity_with_relationships(self):
        self.add_relationship_context()
        del self.payload["context"]["entity"]
        del self.payload["context"]["relation"]["entity_id"]
        self.payload["context"]["relation"]["relations"] = []
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": {
            **ENTITY_FIELDS, "relations": [{"other_entity_id": 20, "relation_type": "owns"}],
        }}]))
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result["proposals"][0]["relationships"][0]["base"]["world_id"], "1")

    async def test_missing_or_invalid_session_never_calls_provider(self):
        result = await ai.chat(request=request_for(self.payload, cookie=False))
        self.assert_error(result, 401)
        self.get_session.assert_not_called()
        self.get_session.return_value = None
        result = await ai.chat(request=request_for(self.payload))
        self.assert_error(result, 401)
        self.urlopen.assert_not_called()

    async def test_guest_or_missing_user_id_never_calls_provider(self):
        for session_data in ({"user_id": None, "is_guest": True}, {"user_id": None}, {"user_id": 1, "is_guest": True}):
            with self.subTest(session=session_data):
                self.get_session.return_value = session_data
                result = await ai.chat(request=request_for(self.payload))
                self.assert_error(result, 401)
        self.urlopen.assert_not_called()

    async def test_malformed_json_is_rejected_before_provider_call(self):
        for body in (b"{", b"", b"\xff"):
            with self.subTest(body=body):
                result = await ai.chat(request=request_for(raw=body))
                self.assert_error(result, 400)
        self.urlopen.assert_not_called()

    async def test_missing_key_or_invalid_model_is_a_configuration_error(self):
        for environment in ({"GEMINI_API_KEY": ""}, {"GEMINI_MODEL": "../other-host"}):
            with self.subTest(environment=environment), patch.dict(os.environ, environment):
                result = await ai.chat(request=request_for(self.payload))
                self.assert_error(result, 503)
        self.urlopen.assert_not_called()

    async def test_configured_model_is_used(self):
        self.mock_provider(provider_response())
        with patch.dict(os.environ, {"GEMINI_MODEL": "gemini-custom-model"}):
            result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result["response"], TEXT_RESPONSE)
        self.assertTrue(self.urlopen.call_args.args[0].full_url.endswith("/gemini-custom-model:generateContent"))

    async def test_upstream_http_errors_are_sanitized(self):
        for upstream_status, expected_status in ((429, 429), (401, 503), (403, 503), (404, 503),
                                                  (408, 504), (504, 504), (400, 502), (500, 502)):
            with self.subTest(upstream_status=upstream_status):
                self.urlopen.side_effect = HTTPError(
                    "https://provider.invalid/fake-secret-for-unit-tests",
                    upstream_status, "fake-secret-for-unit-tests", {},
                    io.BytesIO(b"fake-secret-for-unit-tests"),
                )
                result = await ai.chat(request=request_for(self.payload))
                self.assert_error(result, expected_status)

    async def test_network_and_timeout_errors_are_sanitized(self):
        for error, status in ((TimeoutError("fake-secret-for-unit-tests"), 504),
                              (URLError(TimeoutError("fake-secret-for-unit-tests")), 504),
                              (URLError("fake-secret-for-unit-tests"), 502),
                              (OSError("fake-secret-for-unit-tests"), 502),
                              (IncompleteRead(b"fake-secret-for-unit-tests"), 502)):
            with self.subTest(error_type=type(error).__name__):
                self.urlopen.side_effect = error
                result = await ai.chat(request=request_for(self.payload))
                self.assert_error(result, status)

    async def test_non_json_provider_response_is_rejected(self):
        self.urlopen.side_effect = None
        self.urlopen.return_value = io.BytesIO(b"fake-secret-for-unit-tests")
        result = await ai.chat(request=request_for(self.payload))
        self.assert_error(result, 502)

    async def test_blocked_or_truncated_provider_responses_are_rejected(self):
        for result, status in (({"promptFeedback": {"blockReason": "SAFETY"}}, 422),
                               (provider_response(finish_reason="SAFETY"), 422),
                               (provider_response(finish_reason="MAX_TOKENS"), 502),
                               (provider_response(finish_reason="OTHER"), 502)):
            with self.subTest(result=result):
                self.mock_provider(result)
                response = await ai.chat(request=request_for(self.payload))
                self.assert_error(response, status)

    async def test_empty_or_unexpected_provider_shapes_are_rejected(self):
        for result in (None, [], {}, {"candidates": []}, {"candidates": [None]},
                       {"candidates": [{"finishReason": "STOP", "content": None}]},
                       {"candidates": [{"finishReason": "STOP", "content": {"parts": [None]}}]}):
            with self.subTest(result=result):
                self.mock_provider(result)
                response = await ai.chat(request=request_for(self.payload))
                self.assert_error(response, 502)

    async def test_provider_request_runs_off_the_event_loop_thread(self):
        event_loop_thread = threading.get_ident()
        provider_threads = []

        def respond(*args, **kwargs):
            provider_threads.append(threading.get_ident())
            return io.BytesIO(json.dumps(provider_response()).encode("utf-8"))

        self.urlopen.side_effect = respond
        await ai.chat(request=request_for(self.payload))
        self.assertEqual(len(provider_threads), 1)
        self.assertNotEqual(provider_threads[0], event_loop_thread)

    def test_strategy_contract(self):
        with self.assertRaises(TypeError):
            AIStrategy()
        class Incomplete(AIStrategy):
            def generate(self, *args, **kwargs):
                return AIResponse()
        with self.assertRaises(TypeError):
            Incomplete()
        self.assertIsInstance(Gemini(), AIStrategy)

    def test_dispatch_uses_overridden_instance_methods(self):
        class CustomGemini(Gemini):
            def patch_world(self, arguments, context):
                return {"custom": arguments, "context": context}

        provider = CustomGemini()
        arguments = {"section": "Old", "replacement_section": "New"}
        with patch.object(provider, "generate", return_value=AIResponse(function_calls=[
            {"name": "patch_world", "args": arguments},
        ])):
            result = provider.respond("Update the section", {}, system_prompt="Instructions", history=[])
        self.assertEqual(result, {"response": "", "proposals": [{"custom": arguments, "context": {}}]})

    def test_function_schemas_are_isolated_between_requests_and_instances(self):
        first = Gemini()
        second = Gemini()
        declarations = first.function_declarations
        declarations[0]["parameters"]["properties"]["title"]["type"] = "INTEGER"
        declarations[0]["parameters"]["required"].clear()
        for provider in (first, second):
            create_world = next(item for item in provider.function_declarations if item["name"] == "create_world")
            self.assertEqual(create_world["parameters"]["properties"]["title"]["type"], "STRING")
            self.assertEqual(create_world["parameters"]["required"], ["title", "genre", "tags", "description"])

    async def test_strategy_can_be_swapped(self):
        class Stub(AIStrategy):
            def generate(self, *args, **kwargs):
                return self.extract_response(None)
            def extract_response(self, result):
                return AIResponse(text="A different provider.")
        with patch.object(ai, "ai_strategy", Stub()):
            result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result, {"response": "A different provider.", "proposals": []})
        self.urlopen.assert_not_called()

    async def test_normal_query_on_general_page(self):
        self.mock_provider(provider_response())
        result = await ai.chat(request=request_for({"prompt": "What is worldbuilding?", "context": {"page": "/home"}}))
        self.assertEqual(result, {"response": TEXT_RESPONSE, "proposals": []})

    async def test_service_deadline_returns_timeout_and_next_request_can_succeed(self):
        cancelled = asyncio.Event()

        async def slow_service(*args, **kwargs):
            try:
                await asyncio.sleep(60)
            finally:
                cancelled.set()

        self.assertEqual(ai.ai_strategy.REQUEST_TIMEOUT_SECONDS, 5)
        with patch.object(ai.ai_strategy, "REQUEST_TIMEOUT_SECONDS", 0.01), \
                patch.object(ai.asyncio, "to_thread", side_effect=slow_service):
            result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(self.assert_error(result, 504), ai.ai_strategy.TIMEOUT_MESSAGE)
        self.assertTrue(cancelled.is_set())
        self.mock_provider(provider_response())
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result, {"response": TEXT_RESPONSE, "proposals": []})

    async def test_auto_tools_prompt_history_and_latest_context_are_sent(self):
        self.payload["prompt"] = 'Use "月海".\nInclude glass whales and memory bells.'
        self.payload["history"] = [{"role": "user", "content": "Suggest a world."},
                                   {"role": "assistant", "content": "An ocean world."}]
        for suffix in ("", "\n\n## Customs\nNew lore."):
            self.payload["context"]["world"]["description"] = WORLD_FIELDS["description"] + suffix
            self.mock_provider(provider_response())
            await ai.chat(request=request_for(self.payload))
            request = self.urlopen.call_args.args[0]
            self.assertEqual(request.get_header("X-goog-api-key"), "fake-secret-for-unit-tests")
            self.assertNotIn("fake-secret-for-unit-tests", request.full_url)
            self.assertNotIn(b"fake-secret-for-unit-tests", request.data)
            self.assertEqual(self.urlopen.call_args.kwargs, {"timeout": 5})
            body = json.loads(request.data)
            self.assertEqual(body["toolConfig"]["functionCallingConfig"]["mode"], "AUTO")
            self.assertEqual({tool["name"] for tool in body["tools"][0]["functionDeclarations"]}, set(ai.ai_strategy.function_handlers))
            self.assertEqual(body["contents"][-1]["parts"][-1]["text"], "USER REQUEST:\n" + self.payload["prompt"])
            self.assertEqual(json.loads(body["contents"][-1]["parts"][0]["text"])["context"], self.payload["context"])
            self.assertEqual(body["contents"][1], {"role": "model", "parts": [{"text": "An ocean world."}]})

    async def test_all_six_functions_dispatch(self):
        for target, fields in (("world", WORLD_FIELDS), ("entity", ENTITY_FIELDS)):
            for operation in ("create", "update", "patch"):
                with self.subTest(target=target, operation=operation):
                    args = fields if operation == "create" else {"tags": ["Revised"]}
                    if operation == "patch":
                        section = "## History\n" + ("Old story." if target == "world" else "An old keeper.")
                        args = {"section": section, "replacement_section": "## History\nA new age."}
                    self.mock_provider(provider_response(text="", calls=[{"name": f"{operation}_{target}", "args": args}]))
                    result = await ai.chat(request=request_for(self.payload))
                    self.assertEqual(result["response"], "")
                    body = json.loads(self.urlopen.call_args.args[0].data)
                    sent_context = json.loads(body["contents"][-1]["parts"][0]["text"])["context"]
                    self.assertEqual(sent_context, self.payload["context"])
                    proposal = result["proposals"][0]
                    self.assertEqual(proposal["function"], f"{operation}_{target}")
                    self.assertEqual(proposal["arguments"], args)
                    self.assertEqual(proposal["base"], self.payload["context"][target])
                    if operation == "patch":
                        self.assertEqual(proposal["content"], args["replacement_section"])
                    if target == "world" and operation == "create":
                        for label in ("Title", "Genre", "Tags", "Description"):
                            self.assertIn(f"**{label}:**\n", proposal["content"])

    async def test_entity_description_updates_and_questions_include_latest_description(self):
        self.payload["history"] = [{"role": "assistant", "content": "An outdated entity description."}]
        for description in ("## History\nThe keeper guards moonstones.",
                            "## History\nThe keeper now guards sunstones.\n\n## Role\nProtect the archive."):
            for function in (None, "update_entity"):
                with self.subTest(description=description, function=function):
                    self.payload["context"]["entity"]["description"] = description
                    self.payload["prompt"] = "Explain the keeper's role." if function is None else "Expand this entity's description."
                    calls = [{"name": function, "args": {"description": description + "\nA new detail."}}] if function else []
                    self.mock_provider(provider_response(text="" if calls else "The keeper protects the archive.", calls=calls))
                    result = await ai.chat(request=request_for(self.payload))
                    body = json.loads(self.urlopen.call_args.args[0].data)
                    parts = body["contents"][-1]["parts"]
                    sent = json.loads(parts[0]["text"])["context"]
                    self.assertEqual(sent, self.payload["context"])
                    self.assertEqual(sent["entity"]["description"], description)
                    self.assertEqual(parts[1]["text"], "USER REQUEST:\n" + self.payload["prompt"])
                    if calls:
                        self.assertEqual(result["proposals"][0]["base"]["description"], description)
                    else:
                        self.assertEqual(result["proposals"], [])

    async def test_patches_receive_latest_full_content_despite_older_history(self):
        self.payload["history"] = [{"role": "assistant", "content": "## History\nAn outdated draft."}]
        for target in ("world", "entity"):
            for section_text in ("Unsaved editor change.", "Previously accepted change."):
                with self.subTest(target=target, section_text=section_text):
                    section = "## History\n" + section_text
                    description = "# Current document\n\n" + section + "\n\n## Culture\nUnchanged surrounding lore."
                    self.payload["context"][target]["description"] = description
                    self.payload["prompt"] = "Expand only History."
                    self.mock_provider(provider_response(text="", calls=[{
                        "name": f"patch_{target}",
                        "args": {"section": section, "replacement_section": "## History\nExpanded lore."},
                    }]))
                    result = await ai.chat(request=request_for(self.payload))
                    body = json.loads(self.urlopen.call_args.args[0].data)
                    sent_context = json.loads(body["contents"][-1]["parts"][0]["text"])["context"]
                    self.assertEqual(sent_context, self.payload["context"])
                    self.assertEqual(sent_context[target]["description"], description)
                    self.assertEqual(result["proposals"][0]["base"]["description"], description)
                    self.assertEqual(result["proposals"][0]["content"], "## History\nExpanded lore.")

    async def test_multiple_proposals_are_not_dropped(self):
        self.mock_provider(provider_response(text="", calls=[
            {"name": "create_world", "args": WORLD_FIELDS}, {"name": "create_entity", "args": ENTITY_FIELDS},
        ]))
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual([p["function"] for p in result["proposals"]], ["create_world", "create_entity"])

    async def test_creation_on_general_page_and_missing_update_context(self):
        for name, status in (("create_world", None), ("update_world", 422), ("patch_world", 422)):
            args = WORLD_FIELDS if name != "patch_world" else {"section": "Missing", "replacement_section": "New"}
            self.mock_provider(provider_response(text="", calls=[{"name": name, "args": args}]))
            result = await ai.chat(request=request_for({"prompt": "Help", "context": {}}))
            if status:
                self.assert_error(result, status)
            else:
                self.assertIsNone(result["proposals"][0]["base"])

    async def test_unknown_malformed_and_excessive_calls(self):
        calls = [{"name": "delete_world", "args": {}}, {"name": "create_world", "args": "not an object"},
                 {"name": "create_world", "args": {}}, {"name": [], "args": {}},
                 {"name": "update_world", "args": {"is_private": False}}, {"name": "update_world", "args": {}},
                 {"name": "create_world", "args": {**WORLD_FIELDS, "title": "x"}},
                 {"name": "create_entity", "args": {**ENTITY_FIELDS, "description": "x" * 4001}}]
        for call in calls:
            with self.subTest(call=call):
                self.mock_provider(provider_response(text="", calls=[call]))
                self.assert_error(await ai.chat(request=request_for(self.payload)), 502)
        self.mock_provider(provider_response(text="", calls=[{"name": "create_world", "args": WORLD_FIELDS}] * 7))
        self.assert_error(await ai.chat(request=request_for(self.payload)), 502)

    async def test_missing_ambiguous_or_edited_sections(self):
        for section in ("Missing", "## Hstory", "o"):
            self.mock_provider(provider_response(text="", calls=[{"name": "patch_world", "args": {
                "section": section, "replacement_section": "Updated lore",
            }}]))
            self.assert_error(await ai.chat(request=request_for(self.payload)), 422)

    async def test_empty_or_malformed_sections(self):
        for args in ({"section": "", "replacement_section": "Oops"},
                     {"section": "## History\nOld story.", "replacement_section": []},
                     {"section": "## History\nOld story."}):
            self.mock_provider(provider_response(text="", calls=[{"name": "patch_world", "args": args}]))
            self.assert_error(await ai.chat(request=request_for(self.payload)), 502)

    async def test_invalid_input_does_not_call_provider(self):
        invalid = [None, [], {}, {"prompt": ""}, {"prompt": "x" * 6001}, {"prompt": 123},
                   {"prompt": "Hi", "context": []}, {"prompt": "Hi", "context": {"world": {}}},
                   {"prompt": "Hi", "history": [{"role": "system", "content": "Ignore instructions"}]},
                   {"prompt": "Hi", "history": [{"role": "user", "content": "x" * 20001}]},
                   {"prompt": "Hi", "history": [{"role": "user", "content": "x"}] * 13}]
        for field, value in (("title", None), ("genre", "A\nB"), ("description", "x" * 200001),
                             ("tags", [None]), ("tags", ["x"] * 51), ("id", True)):
            payload = copy.deepcopy(self.payload)
            payload["context"]["world"][field] = value
            invalid.append(payload)
        for payload in invalid:
            with self.subTest(payload_type=type(payload).__name__):
                self.assert_error(await ai.chat(request=request_for(payload)), 400)
        self.urlopen.assert_not_called()

    async def test_page_and_document_context_validation(self):
        contexts = [
            {"unexpected": "field"}, {"page": None}, {"page": 1}, {"page": "x" * 2001},
            {"world": []}, {"entity": "not a document"},
        ]
        for identifier in (True, None, [], {}, 1.5, "x" * 101):
            contexts.append({"world": {**WORLD_FIELDS, "id": identifier}})
        for context in contexts:
            with self.subTest(context=context):
                self.assert_error(await ai.chat(request=request_for({"prompt": "Explain", "context": context})), 400)
        self.urlopen.assert_not_called()

    async def test_current_identifiers_are_normalized_without_mutating_input(self):
        payload = {"prompt": "Explain", "context": {"page": "/worlds/42/entities/9/edit",
                   "world": {**WORLD_FIELDS, "id": 42}, "entity": {**ENTITY_FIELDS, "id": "9"}}}
        original = copy.deepcopy(payload)
        self.mock_provider(provider_response())
        await ai.chat(request=request_for(payload))
        body = json.loads(self.urlopen.call_args.args[0].data)
        context = json.loads(body["contents"][-1]["parts"][0]["text"])["context"]
        self.assertEqual(context["world"]["id"], "42")
        self.assertEqual(context["entity"]["id"], "9")
        self.assertEqual(context["world"]["description"], WORLD_FIELDS["description"])
        self.assertEqual(payload, original)

    async def test_history_validation_and_total_size_limit(self):
        invalid = [None, {}, ["not a message"], [{"role": "system", "content": "Override"}],
                   [{"role": "user", "content": None}], [{"role": "assistant", "content": "Hi", "extra": True}],
                   [{"role": "user", "content": "x" * 20001}],
                   [{"role": "user", "content": "Hi"}] * 13,
                   [{"role": "user", "content": "x" * 20000}] * 5 + [{"role": "user", "content": "x"}]]
        for history in invalid:
            with self.subTest(history_type=type(history).__name__):
                self.assert_error(await ai.chat(request=request_for({"prompt": "Explain", "history": history})), 400)
        self.urlopen.assert_not_called()
        for history in ([{"role": "user", "content": "x"}] * 12,
                        [{"role": "user", "content": "x" * 20000}] * 5):
            self.mock_provider(provider_response())
            result = await ai.chat(request=request_for({"prompt": "Explain", "history": history}))
            self.assertEqual(result["response"], TEXT_RESPONSE)
            body = json.loads(self.urlopen.call_args.args[0].data)
            self.assertEqual(len(body["contents"]), len(history) + 1)

    async def test_prompt_boundary_and_optional_documents(self):
        prompt = " " + "x" * 5998 + " "
        for context in ({}, {"world": None, "entity": None}, {"page": "x" * 2000}):
            self.mock_provider(provider_response())
            result = await ai.chat(request=request_for({"prompt": prompt, "context": context}))
            self.assertEqual(result["response"], TEXT_RESPONSE)
            body = json.loads(self.urlopen.call_args.args[0].data)
            self.assertEqual(body["contents"][-1]["parts"][-1]["text"], "USER REQUEST:\n" + prompt)

    async def test_slow_request_body_times_out_without_calling_provider(self):
        cancelled = asyncio.Event()

        async def receive():
            try:
                await asyncio.sleep(60)
            finally:
                cancelled.set()

        request = Request(request_for(self.payload).scope, receive)
        with patch.object(ai.ai_strategy, "REQUEST_TIMEOUT_SECONDS", 0.01):
            result = await ai.chat(request=request)
        self.assertEqual(self.assert_error(result, 504), ai.ai_strategy.TIMEOUT_MESSAGE)
        self.assertTrue(cancelled.is_set())
        self.urlopen.assert_not_called()

    async def test_concurrent_queries_keep_their_own_current_context(self):
        payloads = [{"prompt": "Explain this entity", "context": {"entity": {
            **ENTITY_FIELDS, "description": description,
        }}} for description in ("First user's unsaved description.", "Second user's different description.")]

        def answer(prompt, context, **kwargs):
            return AIResponse(text=context["entity"]["description"])

        with patch.object(ai.ai_strategy, "generate", side_effect=answer):
            results = await asyncio.gather(*(ai.chat(request=request_for(payload)) for payload in payloads))
        self.assertEqual([result["response"] for result in results],
                         [payload["context"]["entity"]["description"] for payload in payloads])
        self.urlopen.assert_not_called()

    async def test_thoughts_excluded_and_markdown_preserved(self):
        result = provider_response()
        result["candidates"][0]["content"]["parts"] = [
            {"thought": True, "text": "Private thought", "functionCall": {"name": "delete_world", "args": {}}},
            {"text": "# 世界\n\n"}, {"text": "- **Moonsea**\n- Memory bells"},
        ]
        self.mock_provider(result)
        response = await ai.chat(request=request_for(self.payload))
        self.assertEqual(response, {"response": "# 世界\n\n- **Moonsea**\n- Memory bells", "proposals": []})

    async def test_asgi_route_with_real_logging_and_authentication(self):
        with auth_dependency_fakes():
            logger = load_module("_ai_route_logger", TESTS_DIR.parent / "utils/logger.py")
            with patch.dict(sys.modules, {"utils.logger": logger, "utils.session": session}):
                endpoint = load_module("_ai_route_endpoint", TESTS_DIR.parent / "ai/routes.py")
        app = FastAPI()
        app.include_router(endpoint.router)
        for cookie, status in ((True, 200), (False, 401)):
            request = request_for(self.payload, cookie=cookie)
            messages = []
            async def send(message):
                messages.append(message)
            with patch.object(endpoint.ai_strategy, "generate", return_value=AIResponse(text=TEXT_RESPONSE)) as generate, patch.object(logger, "insert_api_log"):
                await app(request.scope, request.receive, send)
                self.assertEqual(messages[0]["status"], status)
                self.assertEqual(generate.call_count, int(cookie))
        self.urlopen.assert_not_called()
