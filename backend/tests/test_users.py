import json
import os
import sys
import unittest
from datetime import date
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi.responses import JSONResponse


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes


with auth_dependency_fakes():
    from endpoint import users


# The cache helpers resolve a Redis client lazily, so without this the endpoint
# tests would read and write whatever Redis the environment points at.
_cache_patches = [
    patch.object(users, "get_cache", return_value=None),
    patch.object(users, "set_cache", return_value=True),
]


def setUpModule():
    for cache_patch in _cache_patches:
        cache_patch.start()


def tearDownModule():
    for cache_patch in reversed(_cache_patches):
        cache_patch.stop()


class FakeRequest:
    def __init__(
        self,
        user_id: int | None,
        is_guest: bool = False,
        method: str = "GET",
        payload: Any = None,
        path_params: dict[str, Any] | None = None,
    ):
        self.method = method
        self.url = "http://testserver/users/me"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, is_guest=is_guest)
        self.payload = payload
        self.path_params = path_params or {}

    async def body(self) -> bytes:
        return b"" if self.payload is None else json.dumps(self.payload).encode()

    async def json(self) -> Any:
        if self.payload is None:
            raise ValueError("no body")
        return self.payload


class FakeCursor:
    def __init__(self, user: dict[str, Any] | None, results: list[Any] | None = None):
        """`user` answers every fetchone; `results` answers them in order."""
        self.user = user
        self.results = list(results) if results is not None else None
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if self.results is not None:
            return self.results.pop(0) if self.results else None
        return self.user

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class FakeConnection:
    def __init__(self, cursor: FakeCursor):
        self.cursor_instance = cursor
        self.commits = 0

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def commit(self) -> None:
        self.commits += 1

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class UsersMeTest(unittest.IsolatedAsyncioTestCase):
    async def test_users_me_returns_current_user_details(self):
        user = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
            "phone": None,
            "first_name": "Alice",
            "last_name": "Story",
            "is_active": True,
            "last_login_at": None,
            "created_at": None,
            "updated_at": None,
        }
        cursor = FakeCursor(user)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.get_current_user(request=request)

        self.assertEqual(response, {"user": user})
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("FROM users", cursor.queries[0][0])
        self.assertEqual(cursor.queries[0][1], (1,))

    async def test_users_me_returns_401_when_session_user_is_missing(self):
        cursor = FakeCursor(None)
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=1)

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.get_current_user(request=request)

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {"error": "Invalid session user"})

    async def test_users_me_returns_guest_user_without_database_lookup(self):
        request = FakeRequest(user_id=None, is_guest=True)

        response = await users.get_current_user(request=request)

        self.assertEqual(
            response,
            {
                "user": {
                    "user_id": None,
                    "username": "Guest",
                    "email": "guest@openworld.local",
                    "is_guest": True,
                },
            },
        )


class UpdateProfileTest(unittest.IsolatedAsyncioTestCase):
    def stored_user(self, **overrides: Any) -> dict[str, Any]:
        user = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
            "phone": None,
            "dob": None,
            "first_name": "Alice",
            "last_name": "Story",
            "is_active": True,
            "last_login_at": None,
            "created_at": None,
            "updated_at": None,
        }
        user.update(overrides)
        return user

    async def patch(self, payload: Any, results: list[Any] | None = None, user_id: int | None = 1):
        """Run the endpoint against a fake DB, returning (response, cursor, connection)."""
        cursor = FakeCursor(None, results=results if results is not None else [])
        connection = FakeConnection(cursor)
        request = FakeRequest(user_id=user_id, method="PATCH", payload=payload)

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.update_current_user(request=request)

        return response, cursor, connection

    async def test_updates_every_editable_field(self):
        updated = self.stored_user(
            username="alice2",
            phone="+61400000000",
            dob="1999-05-04",
            first_name="Alicia",
            last_name="Storyteller",
        )
        # username uniqueness, phone uniqueness, then the UPDATE itself
        response, cursor, connection = await self.patch(
            {
                "username": "  alice2  ",
                "phone": "+61400000000",
                "dob": "1999-05-04",
                "first_name": "Alicia",
                "last_name": "Storyteller",
            },
            results=[None, None, updated],
        )

        self.assertEqual(response, {"updated": True, "user": updated})
        self.assertEqual(connection.commits, 1)

        update_query, parameters = cursor.queries[-1]
        self.assertIn("UPDATE users", update_query)
        self.assertIn("username = %s", update_query)
        self.assertIn("phone = %s", update_query)
        self.assertIn("dob = %s", update_query)
        self.assertIn("first_name = %s", update_query)
        self.assertIn("last_name = %s", update_query)
        self.assertEqual(
            parameters,
            ("alice2", "+61400000000", date(1999, 5, 4), "Alicia", "Storyteller", 1),
        )

    async def test_only_supplied_fields_are_written(self):
        updated = self.stored_user(first_name="Ally")
        response, cursor, _ = await self.patch(
            {"first_name": "Ally"},
            results=[updated],
        )

        self.assertEqual(response["updated"], True)
        update_query, parameters = cursor.queries[-1]
        self.assertIn("first_name = %s", update_query)
        self.assertNotIn("username = %s", update_query)
        self.assertEqual(parameters, ("Ally", 1))

    async def test_blank_optional_field_clears_the_column(self):
        updated = self.stored_user(phone=None)
        _, cursor, _ = await self.patch({"phone": "   "}, results=[updated])

        # No uniqueness probe is needed when the phone is being cleared.
        self.assertEqual(len(cursor.queries), 1)
        self.assertEqual(cursor.queries[-1][1], (None, 1))

    async def test_email_cannot_be_changed(self):
        response, cursor, _ = await self.patch({"email": "new@example.com"})

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        body = json.loads(response.body)
        self.assertEqual(body["field"], "email")
        self.assertEqual(cursor.queries, [])

    async def test_email_is_rejected_even_alongside_valid_fields(self):
        response, cursor, _ = await self.patch(
            {"email": "new@example.com", "first_name": "Ally"}
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(cursor.queries, [])

    async def test_guest_cannot_edit_a_profile(self):
        cursor = FakeCursor(None, results=[])
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=None, is_guest=True, method="PATCH", payload={"first_name": "Ally"}
        )

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.update_current_user(request=request)

        self.assertEqual(response.status_code, 403)
        self.assertEqual(cursor.queries, [])

    async def test_empty_payload_is_rejected(self):
        response, cursor, _ = await self.patch({})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body)["message"], "No editable fields supplied")
        self.assertEqual(cursor.queries, [])

    async def test_unknown_fields_alone_are_not_an_update(self):
        response, _, _ = await self.patch({"is_active": False, "user_id": 99})

        self.assertEqual(response.status_code, 400)

    async def test_blank_username_is_rejected(self):
        response, _, _ = await self.patch({"username": "   "})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body)["field"], "username")

    async def test_username_character_rule_is_enforced(self):
        response, _, _ = await self.patch({"username": "not a username!"})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body)["field"], "username")

    async def test_taken_username_returns_409(self):
        response, _, _ = await self.patch(
            {"username": "bob"}, results=[{"user_id": 2}]
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(json.loads(response.body)["field"], "username")

    async def test_taken_phone_returns_409(self):
        response, _, _ = await self.patch(
            {"phone": "+61400000000"}, results=[{"user_id": 2}]
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(json.loads(response.body)["field"], "phone")

    async def test_future_date_of_birth_is_rejected(self):
        future = date.today().replace(year=date.today().year + 1).isoformat()
        response, _, _ = await self.patch({"dob": future})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body)["field"], "dob")

    async def test_malformed_date_of_birth_is_rejected(self):
        response, _, _ = await self.patch({"dob": "04/05/1999"})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(json.loads(response.body)["field"], "dob")

    async def test_missing_row_returns_401(self):
        response, _, _ = await self.patch({"first_name": "Ally"}, results=[None])

        self.assertEqual(response.status_code, 401)

    async def test_non_object_body_is_rejected(self):
        response, cursor, _ = await self.patch(["first_name"])

        self.assertEqual(response.status_code, 400)
        self.assertEqual(cursor.queries, [])


class PublicProfileTest(unittest.IsolatedAsyncioTestCase):
    """``GET /users/{user_id}`` — the creator profile page's header."""

    def stored_creator(self, **overrides: Any) -> dict[str, Any]:
        creator = {
            "user_id": 7,
            "username": "worldsmith",
            "email": "smith@example.com",
            "dob": date(1990, 3, 14),
            "created_at": "2026-01-05T09:00:00",
        }
        creator.update(overrides)
        return creator

    def stats(self, **overrides: Any) -> dict[str, Any]:
        row = {
            "world_count": 6,
            "total_views": 380,
            "total_likes": 4,
            "last_active_at": "2026-08-29T06:03:19",
        }
        row.update(overrides)
        return row

    async def get(
        self,
        results: list[Any],
        viewer_id: int | None = 1,
        path_params: dict[str, Any] | None = None,
    ):
        """Run the endpoint against a fake DB, returning (response, cursor)."""
        cursor = FakeCursor(None, results=results)
        connection = FakeConnection(cursor)
        request = FakeRequest(
            user_id=viewer_id,
            path_params={"user_id": "7"} if path_params is None else path_params,
        )

        with patch.object(users.database, "get_db", return_value=connection):
            response = await users.get_public_profile(request=request)

        return response, cursor

    async def test_returns_profile_with_totals_and_cover(self):
        response, cursor = await self.get(
            [
                self.stored_creator(),
                self.stats(),
                {
                    "cover_world_id": 21,
                    "image_url": "https://example.com/cover.png",
                    "s3_key": None,
                },
            ],
        )

        self.assertEqual(
            response,
            {
                "user": {
                    "user_id": 7,
                    "username": "worldsmith",
                    "email": "smith@example.com",
                    "dob": date(1990, 3, 14),
                    "created_at": "2026-01-05T09:00:00",
                    "is_self": False,
                    "world_count": 6,
                    "total_views": 380,
                    "total_likes": 4,
                    "last_active_at": "2026-08-29T06:03:19",
                    "cover_world_id": 21,
                    "cover_image_url": "https://example.com/cover.png",
                },
            },
        )
        self.assertEqual(len(cursor.queries), 3)

    async def test_looks_up_only_active_undeleted_accounts(self):
        _, cursor = await self.get([self.stored_creator(), self.stats(), None])

        lookup_query, parameters = cursor.queries[0]
        self.assertIn("FROM users", lookup_query)
        self.assertIn("is_active = TRUE", lookup_query)
        self.assertIn("deleted_at IS NULL", lookup_query)
        self.assertEqual(parameters, (7,))

    async def test_totals_are_scoped_to_what_the_viewer_may_see(self):
        """A private realm must not be inferable from a stranger's totals."""
        _, cursor = await self.get(
            [self.stored_creator(), self.stats(), None],
            viewer_id=1,
        )

        stats_query, parameters = cursor.queries[1]
        self.assertIn("FROM worlds w", stats_query)
        self.assertIn("w.creator_id = %s", stats_query)
        self.assertIn("check_world_access(w.world_id, %s, 'view')", stats_query)
        # The creator being looked at, then the viewer doing the looking.
        self.assertEqual(parameters, (7, 1))

    async def test_cover_query_is_gated_and_ranked_by_reception(self):
        _, cursor = await self.get([self.stored_creator(), self.stats(), None])

        cover_query, parameters = cursor.queries[2]
        self.assertIn("check_world_access(w.world_id, %s, 'view')", cover_query)
        self.assertIn("INNER JOIN images img", cover_query)
        # Most-liked first, then views, then recency.
        self.assertIn("FROM worlds_likes wl WHERE wl.world_id = w.world_id ) DESC", cover_query)
        self.assertIn("w.views DESC, w.created_at DESC", cover_query)
        self.assertIn("LIMIT 1", cover_query)
        self.assertEqual(parameters, (7, 1))

    async def test_guest_viewer_is_passed_through_as_null(self):
        response, cursor = await self.get(
            [self.stored_creator(), self.stats(), None],
            viewer_id=None,
        )

        self.assertFalse(response["user"]["is_self"])
        self.assertEqual(cursor.queries[1][1], (7, None))
        self.assertEqual(cursor.queries[2][1], (7, None))

    async def test_is_self_is_true_for_the_creator_themselves(self):
        response, _ = await self.get(
            [self.stored_creator(), self.stats(), None],
            viewer_id=7,
        )

        self.assertTrue(response["user"]["is_self"])

    async def test_creator_with_no_visible_worlds_reports_zeroes(self):
        response, _ = await self.get(
            [
                self.stored_creator(),
                self.stats(
                    world_count=0,
                    total_views=0,
                    total_likes=0,
                    last_active_at=None,
                ),
                None,
            ],
        )

        profile = response["user"]
        self.assertEqual(profile["world_count"], 0)
        self.assertEqual(profile["total_views"], 0)
        self.assertEqual(profile["total_likes"], 0)
        self.assertIsNone(profile["last_active_at"])
        self.assertIsNone(profile["cover_world_id"])
        self.assertIsNone(profile["cover_image_url"])

    async def test_null_aggregates_become_zero(self):
        """An empty aggregate row must not leak ``None`` into the counters."""
        response, _ = await self.get(
            [
                self.stored_creator(),
                {
                    "world_count": None,
                    "total_views": None,
                    "total_likes": None,
                    "last_active_at": None,
                },
                None,
            ],
        )

        profile = response["user"]
        self.assertEqual(profile["world_count"], 0)
        self.assertEqual(profile["total_views"], 0)
        self.assertEqual(profile["total_likes"], 0)

    async def test_cover_stored_in_s3_is_resolved_to_a_url(self):
        response, _ = await self.get(
            [
                self.stored_creator(),
                self.stats(),
                {
                    "cover_world_id": 3,
                    "image_url": None,
                    "s3_key": "images/abc.webp",
                },
            ],
        )

        self.assertEqual(response["user"]["cover_world_id"], 3)
        self.assertEqual(
            response["user"]["cover_image_url"],
            "https://s3.example.com/images/abc.webp",
        )

    async def test_creator_without_a_date_of_birth_reports_null(self):
        response, _ = await self.get(
            [self.stored_creator(dob=None), self.stats(), None],
        )

        self.assertIsNone(response["user"]["dob"])

    async def test_unknown_creator_returns_404(self):
        response, cursor = await self.get([None])

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            json.loads(response.body), {"error": "Unable to find the creator"}
        )
        # The totals and cover queries never run for a creator who is not there.
        self.assertEqual(len(cursor.queries), 1)

    async def test_non_numeric_user_id_returns_400(self):
        response, cursor = await self.get([], path_params={"user_id": "abc"})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            json.loads(response.body), {"error": "Missing/invalid user ID"}
        )
        self.assertEqual(cursor.queries, [])

    async def test_missing_user_id_returns_400(self):
        response, cursor = await self.get([], path_params={})

        self.assertEqual(response.status_code, 400)
        self.assertEqual(cursor.queries, [])

    async def test_numeric_string_user_id_is_accepted(self):
        response, cursor = await self.get(
            [self.stored_creator(user_id=42), self.stats(), None],
            path_params={"user_id": "42"},
        )

        self.assertEqual(response["user"]["user_id"], 42)
        self.assertEqual(cursor.queries[0][1], (42,))


class UserRouteOrderTest(unittest.TestCase):
    """``/users/me`` must keep winning the match against ``/users/{user_id}``."""

    def test_users_me_is_registered_before_the_wildcard(self):
        paths = [route.path for route in users.router.routes]

        self.assertIn("/users/me", paths)
        self.assertIn("/users/{user_id}", paths)
        self.assertLess(
            paths.index("/users/me"),
            paths.index("/users/{user_id}"),
            "/users/me must be declared first or 'me' is read as a user ID",
        )


if __name__ == "__main__":
    unittest.main()
