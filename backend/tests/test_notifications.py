import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi.responses import JSONResponse
from psycopg import sql

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import notifications


class FakeRequest:
    def __init__(
        self,
        payload: dict[str, Any] | None = None,
        user_id: int | None = 1,
        query_params: dict[str, str] | None = None,
        path_params: dict[str, Any] | None = None,
    ):
        self._payload = payload or {}
        self.method = "POST" if payload else "GET"
        self.url = "http://testserver/notifications"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="testuser")
        self.query_params = query_params or {}
        self.path_params = path_params or {}

    async def json(self) -> dict[str, Any]:
        return self._payload


class FakeCursor:
    def __init__(
        self,
        fetch_results: list[Any] | None = None,
    ):
        self.fetch_results = list(fetch_results) if fetch_results is not None else []
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        if isinstance(query, sql.Composable):
            sql_text = query.as_string(None)
        else:
            sql_text = str(query)
        self.queries.append((" ".join(sql_text.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if self.fetch_results:
            return self.fetch_results.pop(0)
        return None

    def fetchall(self) -> list[dict[str, Any]]:
        if self.fetch_results:
            res = self.fetch_results.pop(0)
            if isinstance(res, list):
                return res
        return []

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class FakeConnection:
    def __init__(self, cursor: FakeCursor):
        self.cursor_instance = cursor
        self.commit_count = 0

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def commit(self) -> None:
        self.commit_count += 1

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class NotificationsEndpointTest(unittest.IsolatedAsyncioTestCase):
    async def test_get_unread_count_success(self):
        cursor = FakeCursor(fetch_results=[{"count": 3}])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.get_unread_count(request=request)

        self.assertEqual(response, {"count": 3})

    async def test_get_unread_count_unauthorized(self):
        request = FakeRequest(user_id=None)
        response = await notifications.get_unread_count(request=request)
        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)

    async def test_get_notifications_paginated(self):
        fake_notifications = [
            {
                "notification_id": 1,
                "type": "share_invite",
                "payload": {"world_id": 10, "role": "collaborator"},
                "is_read": False,
                "is_actioned": False,
                "created_at": "2026-09-01T00:00:00Z",
            }
        ]
        cursor = FakeCursor(fetch_results=[fake_notifications])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, query_params={"limit": "10", "offset": "0"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.get_notifications(request=request)

        self.assertEqual(len(response["notifications"]), 1)
        self.assertEqual(response["notifications"][0]["type"], "share_invite")

    async def test_accept_share_invite_collaborator_success(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_invite",
            "payload": {"world_id": 42, "role": "collaborator"},
            "is_actioned": False,
        }
        world_data = {"world_id": 42}
        cursor = FakeCursor(fetch_results=[notification_data, world_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.accept_notification(request=request)

        self.assertEqual(response, {"accepted": True, "world_id": 42, "role": "collaborator"})
        self.assertEqual(connection.commit_count, 1)

    async def test_accept_share_invite_viewer_success(self):
        notification_data = {
            "notification_id": 11,
            "type": "share_invite",
            "payload": {"world_id": 42, "role": "viewer"},
            "is_actioned": False,
        }
        world_data = {"world_id": 42}
        cursor = FakeCursor(fetch_results=[notification_data, world_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "11"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.accept_notification(request=request)

        self.assertEqual(response, {"accepted": True, "world_id": 42, "role": "viewer"})
        self.assertEqual(connection.commit_count, 1)

    async def test_accept_already_actioned_conflict(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_invite",
            "payload": {"world_id": 42, "role": "collaborator"},
            "is_actioned": True,
        }
        cursor = FakeCursor(fetch_results=[notification_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.accept_notification(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 409)

    async def test_accept_non_invite_rejected(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_revoked",
            "payload": {"world_id": 42},
            "is_actioned": False,
        }
        cursor = FakeCursor(fetch_results=[notification_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.accept_notification(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        self.assertIn("cannot be accepted", json.loads(response.body)["error"])

    async def test_accept_deleted_world(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_invite",
            "payload": {"world_id": 42, "role": "collaborator"},
            "is_actioned": False,
        }
        cursor = FakeCursor(fetch_results=[notification_data, None])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.accept_notification(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertIn("no longer exists", json.loads(response.body)["error"])
        self.assertEqual(connection.commit_count, 1)

    async def test_decline_notification_success(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_invite",
            "is_actioned": False,
        }
        cursor = FakeCursor(fetch_results=[notification_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.decline_notification(request=request)

        self.assertEqual(response, {"declined": True})
        self.assertEqual(connection.commit_count, 1)

    async def test_decline_already_actioned(self):
        notification_data = {
            "notification_id": 10,
            "type": "share_invite",
            "is_actioned": True,
        }
        cursor = FakeCursor(fetch_results=[notification_data])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.decline_notification(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 409)

    async def test_mark_notification_read(self):
        cursor = FakeCursor(fetch_results=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1, path_params={"notification_id": "10"})

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.mark_notification_read(request=request)

        self.assertEqual(response, {"success": True})
        self.assertEqual(connection.commit_count, 1)

    async def test_mark_all_notifications_read(self):
        cursor = FakeCursor(fetch_results=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(notifications.database, "get_db", return_value=connection):
            response = await notifications.mark_all_notifications_read(request=request)

        self.assertEqual(response, {"success": True})
        self.assertEqual(connection.commit_count, 1)


if __name__ == "__main__":
    unittest.main()
