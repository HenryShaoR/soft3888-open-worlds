"""Unit tests for AI chatbot conversation history endpoints and helpers."""

import importlib.util
import json
import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi import Request
from fastapi.responses import JSONResponse

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from util import auth_dependency_fakes


def load_test_module(name, path, package=None):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    if package:
        module.__package__ = package
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


# Endpoint decorators retain the session module they were loaded with. Use
# private module instances so another suite's cached imports cannot select a
# different session module from the one patched in setUp.
BACKEND_DIR = Path(TESTS_DIR).parent
with auth_dependency_fakes():
    session = load_test_module("ai_conversations_test_session", BACKEND_DIR / "utils/session.py")
    with patch.dict(sys.modules, {"utils.session": session}):
        conversation_routes = load_test_module(
            "ai_conversations_test_routes", BACKEND_DIR / "ai/conversation_routes.py", package="ai",
        )
        with patch.dict(sys.modules, {"ai.conversation_routes": conversation_routes}):
            routes = load_test_module("ai_conversations_test_chat", BACKEND_DIR / "ai/routes.py", package="ai")

generate_title = conversation_routes.generate_title
save_chat_turn = conversation_routes.save_chat_turn


def make_request(method="GET", path="/ai/conversations", payload=None, cookie=True, user_id=42, is_guest=False):
    raw = json.dumps(payload).encode("utf-8") if payload is not None else b""
    async def receive():
        return {"type": "http.request", "body": raw, "more_body": False}
    req = Request(
        {
            "type": "http",
            "method": method,
            "path": path,
            "headers": [(b"cookie", b"access_token=test-session")] if cookie else [],
            "query_string": b"",
            "server": ("testserver", 80),
            "scheme": "http",
        },
        receive,
    )
    req.state.user_id = user_id if cookie else None
    req.state.is_guest = is_guest if cookie else False
    return req


class FakeCursor:
    def __init__(self, fetchone_results=None, fetchall_results=None):
        self.fetchone_results = list(fetchone_results or [])
        self.fetchall_results = list(fetchall_results or [])
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self):
        return self.fetchone_results.pop(0) if self.fetchone_results else None

    def fetchall(self):
        return self.fetchall_results.pop(0) if self.fetchall_results else []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.commits = 0

    def cursor(self):
        return self._cursor

    def commit(self):
        self.commits += 1

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class TestAIConversations(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        get_sess = patch.object(session, "get_session", return_value={"user_id": 42, "is_guest": False})
        self.get_session = get_sess.start()
        self.addCleanup(get_sess.stop)
        ext_sess = patch.object(session, "extend_session", return_value=True)
        ext_sess.start()
        self.addCleanup(ext_sess.stop)

    def test_generate_title(self):
        self.assertEqual(generate_title(""), "New Conversation")
        self.assertEqual(generate_title("   "), "New Conversation")
        self.assertEqual(generate_title("Hello world"), "Hello world")
        self.assertEqual(
            generate_title("First line\nSecond line"),
            "First line",
        )
        long_prompt = "A" * 80
        title = generate_title(long_prompt)
        self.assertEqual(len(title), 60)
        self.assertTrue(title.endswith("..."))

    def test_save_chat_turn_new_conversation(self):
        cursor = FakeCursor(fetchone_results=[{"conversation_id": 101}])
        conv_id = save_chat_turn(
            cursor,
            user_id=42,
            prompt="Tell me about magic",
            response_text="Magic is mystical",
            proposals=[],
            conversation_id=None,
            world_id=5,
        )
        self.assertEqual(conv_id, 101)
        self.assertEqual(len(cursor.queries), 3)
        self.assertIn("INSERT INTO ai_conversations", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], (42, 5, "Tell me about magic"))
        self.assertIn("INSERT INTO ai_messages", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], (101, "Tell me about magic"))
        self.assertIn("INSERT INTO ai_messages", cursor.queries[2][0])
        self.assertEqual(cursor.queries[2][1], (101, "Magic is mystical"))

    def test_save_chat_turn_existing_conversation_with_proposals(self):
        cursor = FakeCursor(fetchone_results=[{"conversation_id": 101, "world_id": 5}])
        proposals = [{"content": "Proposed entity", "batch_id": "b-1"}]
        conv_id = save_chat_turn(
            cursor,
            user_id=42,
            prompt="Add an entity",
            response_text="",
            proposals=proposals,
            conversation_id=101,
            world_id=5,
        )
        self.assertEqual(conv_id, 101)
        self.assertIn("SELECT conversation_id, world_id FROM ai_conversations", cursor.queries[0][0])
        self.assertIn("UPDATE ai_conversations SET updated_at", cursor.queries[1][0])
        self.assertIn("INSERT INTO ai_messages", cursor.queries[2][0])
        self.assertIn("INSERT INTO ai_messages", cursor.queries[3][0])

    def test_save_chat_turn_not_found_raises(self):
        cursor = FakeCursor(fetchone_results=[None])
        with self.assertRaises(ValueError):
            save_chat_turn(
                cursor,
                user_id=42,
                prompt="Hello",
                response_text="Hi",
                proposals=[],
                conversation_id=999,
                world_id=None,
            )

    async def test_list_conversations_unauthorized(self):
        self.get_session.return_value = None
        req = make_request(cookie=False)
        res = await conversation_routes.list_conversations(req)
        self.assertEqual(res.status_code, 401)

        self.get_session.return_value = {"user_id": 10, "is_guest": True}
        req_guest = make_request(user_id=10, is_guest=True)
        res_guest = await conversation_routes.list_conversations(req_guest)
        self.assertEqual(res_guest.status_code, 401)

    async def test_invalid_session_cookie_is_rejected_before_database_access(self):
        self.get_session.return_value = None
        with patch.object(conversation_routes.database, "get_db") as get_db:
            res = await conversation_routes.list_conversations(make_request())
        self.assertEqual(res.status_code, 401)
        self.assertEqual(json.loads(res.body), {"error": "Invalid Access Token"})
        self.get_session.assert_called_once_with("test-session")
        get_db.assert_not_called()

    async def test_list_conversations_success(self):
        now = datetime.now(timezone.utc)
        fake_rows = [
            {
                "conversation_id": 1,
                "user_id": 42,
                "world_id": 10,
                "world_title": "Mystic Realm",
                "title": "Discussion on spells",
                "created_at": now,
                "updated_at": now,
                "message_count": 4,
                "last_message_preview": "Spells are powerful.",
            }
        ]
        cursor = FakeCursor(fetchall_results=[fake_rows])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request()
            result = await conversation_routes.list_conversations(req, world_id=10)
            self.assertIn("conversations", result)
            self.assertEqual(len(result["conversations"]), 1)
            conv = result["conversations"][0]
            self.assertEqual(conv["conversation_id"], 1)
            self.assertEqual(conv["world_title"], "Mystic Realm")
            self.assertEqual(conv["message_count"], 4)
            self.assertIn("WHERE c.user_id = %s AND c.world_id = %s", cursor.queries[0][0])

    async def test_list_conversations_general_filter(self):
        cursor = FakeCursor(fetchall_results=[[]])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request()
            result = await conversation_routes.list_conversations(req, general=True)
            self.assertEqual(result["conversations"], [])
            self.assertIn("AND c.world_id IS NULL", cursor.queries[0][0])

    async def test_get_conversation_not_found(self):
        cursor = FakeCursor(fetchone_results=[None])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request()
            res = await conversation_routes.get_conversation(req, conversation_id=999)
            self.assertEqual(res.status_code, 404)

    async def test_get_conversation_success(self):
        now = datetime.now(timezone.utc)
        conv_row = {
            "conversation_id": 1,
            "user_id": 42,
            "world_id": None,
            "world_title": None,
            "title": "General Brainstorm",
            "created_at": now,
            "updated_at": now,
        }
        msg_rows = [
            {
                "message_id": 11,
                "conversation_id": 1,
                "role": "user",
                "content": r"User literal \n stays unchanged",
                "proposal": None,
                "batch_id": None,
                "applied": None,
                "created_at": now,
            },
            {
                "message_id": 12,
                "conversation_id": 1,
                "role": "assistant",
                "content": r"## History\\n\\nHello human",
                "proposal": {
                    "content": r"## History\\n\\nHello human",
                    "arguments": {"description": r"## History\\n\\nHello human"},
                    "base": {"description": r"Original literal \n"},
                },
                "batch_id": None,
                "applied": None,
                "created_at": now,
            },
        ]
        cursor = FakeCursor(fetchone_results=[conv_row], fetchall_results=[msg_rows])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request()
            res = await conversation_routes.get_conversation(req, conversation_id=1)
            self.assertIn("conversation", res)
            self.assertEqual(len(res["conversation"]["messages"]), 2)
            self.assertEqual(res["conversation"]["messages"][0]["role"], "user")
            self.assertEqual(res["conversation"]["messages"][1]["role"], "assistant")
            messages = res["conversation"]["messages"]
            self.assertEqual(messages[0]["content"], msg_rows[0]["content"])
            self.assertEqual(messages[1]["content"], "## History\n\nHello human")
            self.assertEqual(messages[1]["proposal"]["arguments"]["description"], messages[1]["content"])
            self.assertEqual(messages[1]["proposal"]["base"], msg_rows[1]["proposal"]["base"])
            self.assertEqual(msg_rows[1]["content"], r"## History\\n\\nHello human")

    async def test_delete_conversation_success(self):
        cursor = FakeCursor(fetchone_results=[{"conversation_id": 5}])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request(method="DELETE")
            res = await conversation_routes.delete_conversation(req, conversation_id=5)
            self.assertEqual(res["conversation_id"], 5)
            self.assertEqual(conn.commits, 1)

    async def test_delete_conversation_not_found(self):
        cursor = FakeCursor(fetchone_results=[None])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request(method="DELETE")
            res = await conversation_routes.delete_conversation(req, conversation_id=999)
            self.assertEqual(res.status_code, 404)

    async def test_patch_message_applied_success(self):
        cursor = FakeCursor(fetchone_results=[{"?column?": 1}, {"message_id": 12}])
        conn = FakeConnection(cursor)

        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request(method="PATCH", payload={"applied": "accept"})
            res = await conversation_routes.patch_message_applied(req, conversation_id=1, message_id=12)
            self.assertEqual(res["applied"], "accept")
            self.assertEqual(conn.commits, 1)

    async def test_patch_message_edit_status_is_saved(self):
        cursor = FakeCursor(fetchone_results=[{"?column?": 1}, {"message_id": 12}])
        conn = FakeConnection(cursor)
        with patch.object(conversation_routes.database, "get_db", return_value=conn):
            req = make_request(method="PATCH", payload={"applied": "edit"})
            res = await conversation_routes.patch_message_applied(req, conversation_id=1, message_id=12)
            self.assertEqual(res["applied"], "edit")
            self.assertEqual(conn.commits, 1)

    async def test_patch_message_rejects_removed_review_actions(self):
        for action in ("append", "invalid"):
            with self.subTest(action=action):
                with patch.object(conversation_routes.database, "get_db") as get_db:
                    req = make_request(method="PATCH", payload={"applied": action})
                    res = await conversation_routes.patch_message_applied(req, conversation_id=1, message_id=12)
                    self.assertEqual(res.status_code, 400)
                    get_db.assert_not_called()

    async def test_chat_with_invalid_conversation_id_returns_404(self):
        cursor = FakeCursor(fetchone_results=[None])
        conn = FakeConnection(cursor)

        with patch.object(routes.database, "get_db", return_value=conn):
            req = make_request(
                method="POST",
                path="/ai/chat",
                payload={
                    "prompt": "Hello",
                    "context": {"page": "/home"},
                    "conversation_id": 9999,
                },
            )
            res = await routes.chat(req)
            self.assertEqual(res.status_code, 404)

    async def test_chat_creates_conversation_and_returns_id(self):
        cursor = FakeCursor(fetchone_results=[{"conversation_id": 77}])
        conn = FakeConnection(cursor)

        with patch.object(routes.database, "get_db", return_value=conn):
            with patch.object(routes.ai_strategy, "respond", return_value={"response": "I am an assistant", "proposals": []}):
                req = make_request(
                    method="POST",
                    path="/ai/chat",
                    payload={
                        "prompt": "Create a world",
                        "context": {"page": "/home"},
                    },
                )
                res = await routes.chat(req)
                self.assertEqual(res["response"], "I am an assistant")
                self.assertEqual(res["conversation_id"], 77)
                self.assertEqual(conn.commits, 1)


if __name__ == "__main__":
    unittest.main()
