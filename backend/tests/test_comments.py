import importlib.util
import os
import sys
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from util import auth_dependency_fakes, fake_database_redis

with auth_dependency_fakes():
    from endpoint import comments


class FakeRequest:
    def __init__(self, user_id=7, payload=None, world_id="10", comment_id="15"):
        self.state = SimpleNamespace(user_id=user_id)
        self.path_params = {"world_id": world_id, "comment_id": comment_id}
        self.payload = {"content": "Hello"} if payload is None else payload

    async def json(self):
        if isinstance(self.payload, Exception):
            raise self.payload
        return self.payload


class FakeCursor:
    def __init__(self, rows):
        self.rows = list(rows)
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchall(self):
        return self.rows.pop(0) if self.rows else []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class FakeConnection:
    def __init__(self, rows):
        self.cursor_instance = FakeCursor(rows)
        self.commits = 0

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.commits += 1

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


def comment_row(comment_id=15, author=7):
    return dict(comment_id=comment_id, world_id=10, content="Hello", user_id=author,
                username="Jason" if author else None, created_version=1, created_version_name="v1",
                updated_version=1, updated_version_name="v1", like_count=0, liked_by_current_user=False, reply_to=None, created_at=datetime(2026, 10, 3, tzinfo=timezone.utc),
                updated_at=datetime(2026, 10, 3, tzinfo=timezone.utc))


def ownership(author=7, owner=1):
    return dict(comment_id=15, world_id=10, user_id=author, creator_id=owner)


class CommentsEndpointTest(unittest.IsolatedAsyncioTestCase):
    async def call(self, handler, request=None, rows=()):
        conn = FakeConnection(rows)
        with patch.object(comments.database, "get_db", return_value=conn), \
             patch.object(comments, "delete_cache_pattern"):
            result = await handler(request=request or FakeRequest())
        return result, conn

    async def test_view_comments_includes_author_and_deterministic_order(self):
        result, conn = await self.call(comments.get_world_comments,
                                      rows=[{"can_view": True}, [comment_row(), comment_row(16, None)]])
        self.assertEqual(result["comments"][0]["author"], {"user_id": 7, "username": "Jason"})
        self.assertEqual(result["comments"][1]["author"]["username"], "Deleted user")
        self.assertIn("ORDER BY c.created_at, c.comment_id", conn.cursor_instance.queries[-1][0])

    async def test_toggle_uses_session_user_and_returns_state(self):
        for previous, count, liked in ((None, 1, True), ({"comment_id": 15}, 0, False)):
            row = {"like_count": count, "liked_by_current_user": liked}
            result, conn = await self.call(comments.toggle_comment_like, FakeRequest(payload={"user_id": 999}),
                                          [ownership(), {"can_view": True}, previous, row])
            self.assertEqual(result, row)
            queries = conn.cursor_instance.queries
            self.assertEqual(queries[2][1], (15, 7))
            self.assertIn("DELETE FROM comments_likes", queries[2][0])
            if liked:
                self.assertIn("INSERT INTO comments_likes", queries[3][0])
                self.assertEqual(queries[3][1], (15, 7))
            else:
                self.assertFalse(any("INSERT INTO comments_likes" in query for query, _ in queries))
            self.assertEqual(queries[-1][1], (7, 15))
            self.assertEqual(conn.commits, 1)
            self.assertNotIn("JOIN users", queries[-1][0])
            self.assertIn("FOR UPDATE OF c", queries[0][0])

    async def test_toggle_uses_the_comments_world_for_access(self):
        result, conn = await self.call(
            comments.toggle_comment_like, FakeRequest(world_id="999"),
            [ownership(), {"can_view": False}],
        )
        self.assertEqual(result.status_code, 403)
        self.assertEqual(conn.cursor_instance.queries[1][1], (7, 10))
        self.assertEqual(conn.commits, 0)

    async def test_create_accepts_bigint_parent_boundary_and_long_unicode_content(self):
        content = "世界 🌍\n" * 2000
        parent = 2**63 - 1
        row = {**comment_row(), "content": content.strip(), "reply_to": parent}
        result, conn = await self.call(
            comments.create_comment,
            FakeRequest(payload={"content": content, "reply_to": parent}),
            [{"can_view": True}, {"world_id": 10}, {"comment_id": 15}, row],
        )
        self.assertEqual(result["comment"]["content"], content.strip())
        self.assertEqual(result["comment"]["reply_to"], parent)
        self.assertEqual(conn.cursor_instance.queries[2][1], (10, 10, 7, content.strip(), parent))

    async def test_creation_without_a_world_version_returns_conflict(self):
        result, conn = await self.call(comments.create_comment, rows=[{"can_view": True}, None])
        self.assertEqual(result.status_code, 409)
        self.assertEqual(conn.commits, 0)

    async def test_edit_without_a_world_version_returns_conflict(self):
        result, conn = await self.call(comments.edit_comment, rows=[ownership(), None])
        self.assertEqual(result.status_code, 409)
        self.assertEqual(conn.commits, 0)

    async def test_likes_require_world_access(self):
        result, conn = await self.call(comments.toggle_comment_like, rows=[ownership(), {"can_view": False}])
        self.assertEqual(result.status_code, 403)
        self.assertEqual(conn.commits, 0)
        self.assertEqual(len(conn.cursor_instance.queries), 2)

    async def test_like_counts_are_in_the_feed_without_extra_queries(self):
        row = {**comment_row(), "like_count": 12, "liked_by_current_user": True}
        result, conn = await self.call(comments.get_world_comments, rows=[{"can_view": True}, [row]])
        self.assertEqual(result["comments"][0]["like_count"], 12)
        self.assertTrue(result["comments"][0]["liked_by_current_user"])
        self.assertEqual(len(conn.cursor_instance.queries), 2)
        self.assertEqual(conn.cursor_instance.queries[1][1], (7, 10))
        self.assertIn("AS like_count", conn.cursor_instance.queries[1][0])
        self.assertIn("COUNT(*) FROM comments_likes", conn.cursor_instance.queries[1][0])

    async def test_guest_can_view_public_world(self):
        result, _ = await self.call(comments.get_world_comments, FakeRequest(user_id=None),
                                    [{"can_view": True}, []])
        self.assertEqual(result, {"comments": []})

    async def test_private_world_denies_reads_and_creation(self):
        for handler in (comments.get_world_comments, comments.create_comment):
            result, conn = await self.call(handler, rows=[{"can_view": False}])
            self.assertEqual(result.status_code, 403)
            self.assertEqual(conn.commits, 0)
            self.assertEqual(len(conn.cursor_instance.queries), 1)

    async def test_multiple_comments_and_server_session_ownership(self):
        for comment_id in (15, 16):
            result, conn = await self.call(comments.create_comment,
                FakeRequest(payload={"content": " Hello ", "user_id": 999}),
                [{"can_view": True}, {"comment_id": comment_id}, comment_row(comment_id)])
            self.assertEqual(result["comment"]["comment_id"], comment_id)
            self.assertEqual(conn.cursor_instance.queries[1][1], (10, 10, 7, "Hello", None))
            self.assertEqual(conn.commits, 1)
            self.assertNotIn("ON CONFLICT", conn.cursor_instance.queries[1][0])

    async def test_reply_creation_and_nested_reply_return_parent(self):
        for reply_to in (15, 16):
            row = {**comment_row(17), "reply_to": reply_to}
            result, conn = await self.call(comments.create_comment,
                FakeRequest(payload={"content": "Reply", "reply_to": reply_to}),
                [{"can_view": True}, {"world_id": 10}, {"comment_id": 17}, row])
            self.assertEqual(result["comment"]["reply_to"], reply_to)
            self.assertEqual(conn.cursor_instance.queries[1][1], (reply_to,))
            self.assertIn("FOR KEY SHARE", conn.cursor_instance.queries[1][0])
            self.assertEqual(conn.cursor_instance.queries[2][1], (10, 10, 7, "Reply", reply_to))

    async def test_top_level_explicit_null_parent(self):
        result, conn = await self.call(comments.create_comment,
            FakeRequest(payload={"content": "Hello", "reply_to": None}),
            [{"can_view": True}, {"comment_id": 15}, comment_row()])
        self.assertIsNone(result["comment"]["reply_to"])
        self.assertEqual(conn.cursor_instance.queries[1][1], (10, 10, 7, "Hello", None))

    async def test_invalid_missing_and_cross_world_parents(self):
        for parent in (0, -1, "15", True, 1.5, [], {}, 2**63):
            result, conn = await self.call(comments.create_comment, FakeRequest(payload={"content": "Reply", "reply_to": parent}))
            self.assertEqual(result.status_code, 400)
            self.assertEqual(conn.cursor_instance.queries, [])
        for parent_row, status in ((None, 404), ({"world_id": 99}, 400)):
            result, conn = await self.call(comments.create_comment,
                FakeRequest(payload={"content": "Reply", "reply_to": 15}), [{"can_view": True}, parent_row])
            self.assertEqual(result.status_code, status)
            self.assertEqual(conn.commits, 0)
            self.assertEqual(len(conn.cursor_instance.queries), 2)

    async def test_create_and_edit_parse_the_body_once(self):
        for handler, rows in (
            (comments.create_comment, [{"can_view": True}, {"comment_id": 15}, comment_row()]),
            (comments.edit_comment, [ownership(), {"comment_id": 15}, comment_row()]),
        ):
            request = FakeRequest()
            with patch.object(request, "json", wraps=request.json) as read_body:
                result, _ = await self.call(handler, request, rows)
            self.assertEqual(result["comment"]["content"], "Hello")
            self.assertEqual(read_body.await_count, 1)

    async def test_author_can_edit(self):
        result, conn = await self.call(comments.edit_comment, rows=[ownership(), {"comment_id": 15}, comment_row()])
        self.assertEqual(result["comment"]["author"]["user_id"], 7)
        self.assertEqual(conn.commits, 1)
        self.assertIn("updated_at = CURRENT_TIMESTAMP", conn.cursor_instance.queries[1][0])

    async def test_edit_ignores_supplied_parent_and_ownership(self):
        row = {**comment_row(), "reply_to": 12}
        result, conn = await self.call(
            comments.edit_comment,
            FakeRequest(payload={"content": " Hello ", "reply_to": "invalid", "user_id": 999}),
            [ownership(), {"comment_id": 15}, row],
        )
        self.assertEqual(result["comment"]["reply_to"], 12)
        self.assertEqual(result["comment"]["author"]["user_id"], 7)
        self.assertEqual(conn.cursor_instance.queries[1][1], (10, "Hello", 15))

    async def test_owner_and_unrelated_user_cannot_edit_others_comments(self):
        for user_id in (1, 99):
            result, conn = await self.call(comments.edit_comment, FakeRequest(user_id=user_id), [ownership()])
            self.assertEqual(result.status_code, 403)
            self.assertEqual(conn.commits, 0)
            self.assertEqual(len(conn.cursor_instance.queries), 1)

    async def test_author_and_world_owner_can_delete(self):
        for user_id in (7, 1):
            result, conn = await self.call(comments.delete_comment, FakeRequest(user_id=user_id), [ownership()])
            self.assertEqual(result, {"success": True})
            self.assertEqual(conn.commits, 1)
            self.assertIn("DELETE FROM worlds_comments", conn.cursor_instance.queries[-1][0])

    async def test_unrelated_user_cannot_delete(self):
        result, conn = await self.call(comments.delete_comment, FakeRequest(user_id=99), [ownership()])
        self.assertEqual(result.status_code, 403)
        self.assertEqual(conn.commits, 0)
        self.assertEqual(len(conn.cursor_instance.queries), 1)

    async def test_deleted_author_cannot_be_impersonated(self):
        result, _ = await self.call(comments.delete_comment, FakeRequest(user_id=7), [ownership(author=None)])
        self.assertEqual(result.status_code, 403)
        result, _ = await self.call(comments.delete_comment, FakeRequest(user_id=1), [ownership(author=None)])
        self.assertEqual(result, {"success": True})

    async def test_invalid_content_rejected_for_create_and_edit(self):
        for handler in (comments.create_comment, comments.edit_comment):
            for payload in ({}, {"content": ""}, {"content": " \t\n\r"}, {"content": None},
                            {"content": 123}, {"content": "\x00"}, [], ValueError("Bad JSON")):
                with self.subTest(handler=handler.__name__, payload=payload):
                    result, conn = await self.call(handler, FakeRequest(payload=payload))
                    self.assertEqual(result.status_code, 400)
                    self.assertEqual(conn.commits, 0)
                    self.assertEqual(conn.cursor_instance.queries, [])

    async def test_mutations_require_authenticated_user(self):
        for handler in (comments.create_comment, comments.edit_comment, comments.delete_comment, comments.toggle_comment_like):
            result, conn = await self.call(handler, FakeRequest(user_id=None))
            self.assertEqual(result.status_code, 401)
            self.assertEqual(conn.cursor_instance.queries, [])

    async def test_missing_worlds_and_comments(self):
        for handler in (comments.get_world_comments, comments.create_comment, comments.edit_comment, comments.delete_comment, comments.toggle_comment_like):
            result, conn = await self.call(handler, rows=[None])
            self.assertEqual(result.status_code, 404)
            self.assertEqual(conn.commits, 0)

    async def test_invalid_ids(self):
        for value in ("abc", "-1", "0", str(2**63)):
            for handler in (comments.get_world_comments, comments.create_comment, comments.edit_comment, comments.delete_comment, comments.toggle_comment_like):
                result, conn = await self.call(handler, FakeRequest(world_id=value, comment_id=value))
                self.assertEqual(result.status_code, 400)
                self.assertEqual(conn.cursor_instance.queries, [])


class CommentsSessionIntegrationTest(unittest.TestCase):
    """Exercise real cookie authentication and FastAPI routing, with no external services."""
    def setUp(self):
        spec = importlib.util.spec_from_file_location("comments_real_session", os.path.join(TESTS_DIR, "..", "utils", "session.py"))
        self.session = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"database.redis": fake_database_redis}):
            spec.loader.exec_module(self.session)
        fake_database_redis.redis.store.clear()
        fake_database_redis.redis.expiries.clear()
        app = FastAPI()
        for route in comments.router.routes:
            app.add_api_route(route.path, self.session.require_session(route.endpoint), methods=list(route.methods), status_code=route.status_code)
        self.client = TestClient(app)

    def test_missing_and_invalid_cookie_rejected(self):
        for cookie in (None, "invalid"):
            if cookie:
                self.client.cookies.set("access_token", cookie)
            for method, path in (("get", "/worlds/10/comments"), ("post", "/worlds/10/comments"),
                                 ("patch", "/comments/15"), ("delete", "/comments/15"),
                                 ("post", "/comments/15/like"),):
                response = getattr(self.client, method)(path)
                self.assertEqual(response.status_code, 401)

    def test_create_uses_real_session_and_returns_201(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        conn = FakeConnection([{"can_view": True}, {"comment_id": 15}, comment_row()])
        with patch.object(comments.database, "get_db", return_value=conn), patch.object(comments, "delete_cache_pattern"):
            response = self.client.post("/worlds/10/comments", json={"content": "Hello", "user_id": 999})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["comment"]["author"]["user_id"], 7)
        self.assertEqual(conn.cursor_instance.queries[1][1], (10, 10, 7, "Hello", None))

    def test_feed_serializes_nested_author_dates_and_null_parent(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        conn = FakeConnection([{"can_view": True}, [comment_row(author=None)]])
        with patch.object(comments.database, "get_db", return_value=conn):
            response = self.client.get("/worlds/10/comments")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"comments": [{
            "comment_id": 15,
            "world_id": 10,
            "content": "Hello",
            "created_at": "2026-10-03T00:00:00+00:00",
            "updated_at": "2026-10-03T00:00:00+00:00",
            "reply_to": None,
            "like_count": 0,
            "liked_by_current_user": False,
            "created_version": 1,
            "created_version_name": "v1",
            "updated_version": 1,
            "updated_version_name": "v1",
            "author": {"user_id": None, "username": "Deleted user"},
        }]})

    def test_toggle_route_uses_real_session(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        for previous, count, liked in ((None, 1, True), ({"comment_id": 15}, 0, False)):
            row = {"like_count": count, "liked_by_current_user": liked}
            conn = FakeConnection([ownership(), {"can_view": True}, previous, row])
            with patch.object(comments.database, "get_db", return_value=conn):
                response = self.client.post("/comments/15/like")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {"like_count": count, "liked_by_current_user": liked})
            self.assertEqual(conn.cursor_instance.queries[2][1], (15, 7))

    def test_toggle_ignores_client_supplied_state_and_ownership(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        conn = FakeConnection([
            ownership(), {"can_view": True}, {"comment_id": 15},
            {"like_count": 4, "liked_by_current_user": False},
        ])
        with patch.object(comments.database, "get_db", return_value=conn):
            response = self.client.post("/comments/15/like", json={
                "user_id": 999, "liked_by_current_user": True, "like_count": 999,
            })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"like_count": 4, "liked_by_current_user": False})
        self.assertEqual(conn.cursor_instance.queries[2][1], (15, 7))

    def test_toggle_error_responses_preserve_contract_and_do_not_write(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        for path, rows, status, message in (
            ("/comments/0/like", [], 400, "Invalid comment ID"),
            ("/comments/15/like", [None], 404, "Comment not found"),
            ("/comments/15/like", [ownership(), None], 404, "World not found"),
            ("/comments/15/like", [ownership(), {"can_view": False}], 403, "You cannot view this world"),
        ):
            with self.subTest(status=status, message=message):
                conn = FakeConnection(rows)
                with patch.object(comments.database, "get_db", return_value=conn):
                    response = self.client.post(path)
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.json(), {"error": message})
                self.assertEqual(conn.commits, 0)
                self.assertFalse(any(query.startswith(("INSERT", "DELETE", "UPDATE"))
                                     for query, _ in conn.cursor_instance.queries))

    def test_toggle_rejects_other_http_methods_without_database_access(self):
        self.client.cookies.set("access_token", self.session.create_session(7))
        with patch.object(comments.database, "get_db") as get_db:
            for method in ("get", "put", "patch", "delete"):
                with self.subTest(method=method):
                    response = getattr(self.client, method)("/comments/15/like")
                    self.assertEqual(response.status_code, 405)
            get_db.assert_not_called()

    def test_guest_session_cannot_write(self):
        self.client.cookies.set("access_token", self.session.create_session(None, is_guest=True))
        self.assertEqual(self.client.post("/worlds/10/comments", json={"content": "Hello"}).status_code, 401)
        self.assertEqual(self.client.post("/comments/15/like").status_code, 401)
        self.assertEqual(self.client.delete("/comments/15/like").status_code, 405)


if __name__ == "__main__":
    unittest.main()
