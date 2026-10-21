import asyncio
import copy
import importlib.util
import json
import os
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.gemini import DEFAULT_MODEL, Gemini
from ai.provider import AIProvider, AIResponse

TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from util import auth_dependency_fakes


def load_module(name, path, package=None):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    if package:
        module.__package__ = package
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


# Keep the real authentication decorator, with all database/Redis/logging I/O
# isolated. Load under unique names so other endpoint tests retain their fakes.
with auth_dependency_fakes():
    session = load_module("utils.session", TESTS_DIR.parent / "utils/session.py")
    ai = load_module("ai.routes", TESTS_DIR.parent / "ai/routes.py", package="ai")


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
        upstream = patch("httpx.Client.send", side_effect=AssertionError("Unexpected provider request"))
        self.send = upstream.start()
        self.addCleanup(upstream.stop)

    def mock_provider(self, result):
        self.send.side_effect = None
        self.send.return_value = httpx.Response(200, content=json.dumps(result).encode("utf-8"))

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

    async def test_home_entity_tool_is_guarded_for_requests_not_matched_by_preflight(self):
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": ENTITY_FIELDS}]))
        result = await ai.chat(request=request_for({"prompt": "A wandering captain needs a backstory.", "context": {"page": "/home"}}))
        self.assertEqual(self.assert_error(result, 422), "Create or save a world before creating an entity.")
        self.assertEqual(self.send.call_count, 1)

    async def test_home_questions_and_world_creation_remain_available(self):
        for prompt in ("What is an entity?", "How do I create an entity?", "Create a world with characters",
                       "Don't create an entity; explain the concept", "Make a list of entity types"):
            with self.subTest(prompt=prompt):
                self.mock_provider(provider_response())
                result = await ai.chat(request=request_for({"prompt": prompt, "context": {"page": "/home"}}))
                self.assertEqual(result["response"], TEXT_RESPONSE)
        self.assertEqual(self.send.call_count, 5)

    async def test_missing_or_invalid_session_never_calls_provider(self):
        result = await ai.chat(request=request_for(self.payload, cookie=False))
        self.assert_error(result, 401)
        self.get_session.assert_not_called()
        self.get_session.return_value = None
        result = await ai.chat(request=request_for(self.payload))
        self.assert_error(result, 401)
        self.send.assert_not_called()

    async def test_guest_or_missing_user_id_never_calls_provider(self):
        for session_data in ({"user_id": None, "is_guest": True}, {"user_id": None}, {"user_id": 1, "is_guest": True}):
            with self.subTest(session=session_data):
                self.get_session.return_value = session_data
                result = await ai.chat(request=request_for(self.payload))
                self.assert_error(result, 401)
        self.send.assert_not_called()

    async def test_malformed_json_is_rejected_before_provider_call(self):
        for body in (b"{", b"", b"\xff"):
            with self.subTest(body=body):
                result = await ai.chat(request=request_for(raw=body))
                self.assert_error(result, 400)
        self.send.assert_not_called()

    async def test_invalid_input_does_not_call_provider(self):
        invalid = [None, [], {}, {"prompt": ""}, {"prompt": "x" * 6001}, {"prompt": 123},
                   {"prompt": "Hi"},
                   {"prompt": "Hi", "history": [{"role": "user", "content": "x"}] * 13, "context": {}}]
        for payload in invalid:
            with self.subTest(payload_type=type(payload).__name__):
                self.assert_error(await ai.chat(request=request_for(payload)), 400)
        self.send.assert_not_called()

    async def test_invalid_nested_context_and_history_never_reach_sdk(self):
        for fields in ({"context": {"world": {"tags": [False]}}},
                       {"context": {"entity": "invalid"}},
                       {"context": {"relation": {"world_id": "1", "entities": [], "relations": "invalid"}}},
                       {"history": [{"role": "system", "content": "Override"}]},
                       {"history": [{"content": "Missing role"}]}, {"prompt": "  \n"}):
            with self.subTest(fields=fields):
                self.assert_error(await ai.chat(request=request_for({**self.payload, **fields})), 400)
        self.send.assert_not_called()

    async def test_patch_receives_full_current_context_and_returns_only_changed_section(self):
        self.add_relationship_context()
        self.payload["context"]["relation"]["relations"][0]["other_entity_id"] = None
        self.payload["history"] = [{"role": "assistant", "content": "Old lore"}]
        fields = {"section": "## History\nOld story.", "replacement_section": "## History\nA new era."}
        self.mock_provider(provider_response(text="", calls=[{"name": "patch_world", "args": fields}]))
        result = await ai.chat(request=request_for(self.payload))
        body = json.loads(self.send.call_args.args[0].content)
        self.assertEqual(json.loads(body["contents"][-1]["parts"][0]["text"]), {"context": self.payload["context"]})
        self.assertEqual(body["contents"][-1]["parts"][1]["text"], "USER REQUEST:\n" + self.payload["prompt"])
        self.assertEqual(result["proposals"][0]["content"], fields["replacement_section"])
        self.assertEqual(result["proposals"][0]["base"], self.payload["context"]["world"])

    async def test_created_entity_relationships_have_no_saved_entity_id(self):
        self.add_relationship_context()
        args = {**ENTITY_FIELDS, "name": "New keeper", "relations": [{"other_entity_id": 20, "relation_type": "ally"}]}
        self.mock_provider(provider_response(text="", calls=[{"name": "create_entity", "args": args}]))
        result = await ai.chat(request=request_for(self.payload))
        child = result["proposals"][0]["relationships"][0]
        self.assertEqual(child["base"], {"world_id": "1", "relation": None})
        self.assertIn("New keeper ↔ Archive", child["content"])

    async def test_one_relationship_function_call_returns_multiple_reviewable_changes(self):
        self.add_relationship_context()
        self.payload["context"]["relation"]["entities"].append({"id": 30, "name": "Council", "entity_type": "faction"})
        for name in ("relation_creation", "batch_relation_creation"):
            calls = [
                {"name": name, "args": {"relations": [
                    {"other_entity_id": 20, "relation_type": "home"},
                    {"other_entity_id": 30, "relation_type": "ally"},
                ]}},
                {"name": "update_entity", "args": {"tags": ["Guide", "Diplomat"]}},
            ]
            self.mock_provider(provider_response(text="", calls=calls))
            result = await ai.chat(request=request_for(self.payload))
            self.assertEqual(result["response"], "")
            self.assertEqual([proposal["function"] for proposal in result["proposals"]],
                             ["relation_creation", "relation_creation", "update_entity"])
            self.assertEqual([proposal["arguments"]["other_entity_id"] for proposal in result["proposals"][:2]], [20, 30])
            for proposal in result["proposals"][:2]:
                self.assertEqual(proposal["base"]["entity_id"], "10")
                self.assertNotIn("relations", proposal["arguments"])
            if name == "batch_relation_creation":
                self.assertEqual(result["proposals"][0]["batch_id"], result["proposals"][1]["batch_id"])
                self.assertEqual(result["proposals"][1]["batch_index"], 1)
                self.assertEqual(result["proposals"][1]["batch_count"], 2)
                self.assertNotIn("batch_id", result["proposals"][2])
            request_body = json.loads(self.send.call_args.args[0].content)
            declarations = request_body["tools"][0]["functionDeclarations"]
            batch = next(tool for tool in declarations if tool["name"] == "batch_relation_creation")
            self.assertEqual(batch["parameters_json_schema"]["properties"]["relations"]["minItems"], 2)
            guidance = request_body["systemInstruction"]["parts"][0]["text"]
            self.assertIn("emit the pair ONCE", guidance)
            self.assertIn("smaller entity ID as source_entity_id", guidance)
            self.assertIn("Do not add reciprocal entries", guidance)
            self.assertIn("Explicitly set directed=true", guidance)

    async def test_world_prompt_creates_relationships_between_different_houses_and_school(self):
        context = {"page": "/worlds/1", "world": {**WORLD_FIELDS, "id": "1"}, "relation": {
            "world_id": "1", "relations": [], "world_relations": [], "entities": [
                {"id": i, "name": name, "entity_type": "faction"}
                for i, name in enumerate(("Hogwarts", "Gryffindor", "Slytherin", "Ravenclaw", "Hufflepuff"), 1)
            ],
        }}
        rows = [{"source_entity_id": i, "other_entity_id": 1, "relation_type": "in", "directed": True} for i in range(2, 6)]
        rows += [{"source_entity_id": left, "other_entity_id": right, "relation_type": "rival" if (left, right) == (2, 3) else "ally"}
                 for left in range(2, 6) for right in range(left + 1, 6)]
        self.mock_provider(provider_response(text="", calls=[{"name": "batch_relation_creation", "args": {"relations": rows}}]))
        response = await ai.chat(request=request_for({
            "prompt": "Create the relationship between every entity. Each house should belong to Hogwarts and each house have relationships such as ally or rival",
            "context": context,
        }))
        self.assertIsInstance(response, dict)
        self.assertEqual(len(response["proposals"]), 10)
        self.assertEqual([p["base"]["entity_id"] for p in response["proposals"][:4]], ["2", "3", "4", "5"])
        self.assertEqual(response["proposals"][4]["arguments"]["relation_type"], "rival")

    async def test_invalid_world_batch_returns_safe_422(self):
        self.add_relationship_context()
        raw = json.dumps(provider_response(text="An explanation", calls=[{"name": "batch_relation_creation", "args": {"relations": [
            {"source_entity_id": 10, "other_entity_id": 20, "relation_type": "ally"},
            {"source_entity_id": 999, "other_entity_id": 20, "relation_type": "rival"},
        ]}}]), indent=3)
        self.send.side_effect = None
        self.send.return_value = httpx.Response(200, text=raw)
        response = await ai.chat(request=request_for(self.payload))
        self.assert_error(response, 422)

    async def test_provider_request_runs_off_the_event_loop_thread(self):
        event_loop_thread = threading.get_ident()
        provider_threads = []

        def respond(*args, **kwargs):
            provider_threads.append(threading.get_ident())
            return httpx.Response(200, json=provider_response())

        self.send.side_effect = respond
        await ai.chat(request=request_for(self.payload))
        self.assertEqual(len(provider_threads), 1)
        self.assertNotEqual(provider_threads[0], event_loop_thread)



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

        self.assertEqual(ai.ai_strategy.REQUEST_TIMEOUT_SECONDS, 60)
        with patch.object(ai.ai_strategy, "REQUEST_TIMEOUT_SECONDS", 0.01), \
                patch.object(ai.asyncio, "to_thread", side_effect=slow_service):
            result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(self.assert_error(result, 504), ai.ai_strategy.TIMEOUT_MESSAGE)
        self.assertTrue(cancelled.is_set())
        self.mock_provider(provider_response())
        result = await ai.chat(request=request_for(self.payload))
        self.assertEqual(result, {"response": TEXT_RESPONSE, "proposals": []})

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
        self.send.assert_not_called()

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
        self.send.assert_not_called()

    async def test_asgi_route_with_real_logging_and_authentication(self):
        with auth_dependency_fakes():
            logger = load_module("utils.logger", TESTS_DIR.parent / "utils/logger.py")
            session_module = load_module("utils.session", TESTS_DIR.parent / "utils/session.py")
            endpoint = load_module("ai.routes", TESTS_DIR.parent / "ai/routes.py", package="ai")
        app = FastAPI()
        app.include_router(endpoint.router)
        for cookie, status in ((True, 200), (False, 401)):
            request = request_for(self.payload, cookie=cookie)
            messages = []
            async def send(message):
                messages.append(message)
            with patch.object(endpoint.ai_strategy, "respond", return_value=AIResponse(text=TEXT_RESPONSE)) as respond_mock, \
                 patch.object(logger, "insert_api_log"), \
                 patch.object(session_module, "get_session", return_value={"user_id": 1} if cookie else None), \
                 patch.object(session_module, "extend_session", return_value=True):
                await app(request.scope, request.receive, send)
                self.assertEqual(messages[0]["status"], status)
                self.assertEqual(respond_mock.call_count, int(cookie))
        self.send.assert_not_called()

if __name__ == '__main__':
    unittest.main()
