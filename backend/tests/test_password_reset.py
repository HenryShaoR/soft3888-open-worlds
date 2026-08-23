import hashlib
import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

from fastapi import BackgroundTasks
from fastapi.responses import JSONResponse


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes


with auth_dependency_fakes():
    from endpoint import auth
    from utils.email_templates import password_changed_email


class FakeRequest:
    def __init__(self, payload: dict[str, Any]):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/reset-password"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace()

    async def json(self) -> dict[str, Any]:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, rows: list[dict[str, Any] | None] | None = None):
        self.rows = rows if rows is not None else [None]
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: str, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict[str, Any] | None:
        if not self.rows:
            return None
        return self.rows.pop(0)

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


INVALID_CODE_MESSAGE = "Invalid or expired verification code"
NOT_REGISTERED_MESSAGE = "This email is not registered"


class SendResetCodeTest(unittest.IsolatedAsyncioTestCase):
    """/send-code with purpose=reset replaces the old /forgot-password."""

    async def _call(
        self,
        payload: dict[str, Any],
        rows: list[dict[str, Any] | None] | None = None,
        cooldown_allows: bool = True,
    ):
        cursor = FakeCursor(rows)
        connection = FakeConnection(cursor)
        background_tasks = BackgroundTasks()

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "start_cooldown", return_value=cooldown_allows
        ), patch.object(
            auth, "cooldown_remaining", return_value=17
        ), patch.object(
            auth, "create_code", return_value="654321"
        ) as create_code, patch.object(
            auth, "send_email"
        ) as send_email:
            response = await auth.send_code(
                request=FakeRequest(payload),
                background_tasks=background_tasks,
            )

        return SimpleNamespace(
            response=response,
            cursor=cursor,
            create_code=create_code,
            send_email=send_email,
            tasks=background_tasks.tasks,
        )

    async def test_known_email_gets_a_reset_code(self):
        result = await self._call(
            {"email": "alice@example.com", "purpose": "reset"},
            rows=[{"user_id": 7, "is_active": True}],
        )

        self.assertEqual(result.response["sent"], True)
        self.assertEqual(result.response["purpose"], "reset")
        result.create_code.assert_called_once_with("alice@example.com", "reset")

        self.assertEqual(len(result.tasks), 1)
        task = result.tasks[0]
        self.assertIs(task.func, result.send_email)
        self.assertEqual(task.args[0], "alice@example.com")
        self.assertEqual(task.args[1], "Reset your OpenWorld password")
        self.assertIn("654321", task.args[2])
        # Queued only, so no SMTP call happens inside the endpoint
        result.send_email.assert_not_called()

    async def test_unregistered_email_gets_the_same_answer_as_a_known_one(self):
        """Nothing in the reply may reveal whether the address has an account."""
        known = await self._call(
            {"email": "alice@example.com", "purpose": "reset"},
            rows=[{"user_id": 7, "is_active": True}],
        )
        unknown = await self._call(
            {"email": "nobody@example.com", "purpose": "reset"},
            rows=[None],
        )

        self.assertEqual(unknown.response, known.response)
        self.assertNotIn(NOT_REGISTERED_MESSAGE, str(unknown.response))

    async def test_unregistered_email_is_never_emailed(self):
        result = await self._call(
            {"email": "nobody@example.com", "purpose": "reset"},
            rows=[None],
        )

        result.create_code.assert_not_called()
        self.assertEqual(result.tasks, [])
        result.send_email.assert_not_called()

    async def test_deactivated_account_is_treated_like_an_unknown_one(self):
        result = await self._call(
            {"email": "alice@example.com", "purpose": "reset"},
            rows=[{"user_id": 7, "is_active": False}],
        )

        self.assertEqual(result.response["sent"], True)
        result.create_code.assert_not_called()
        self.assertEqual(result.tasks, [])

    async def test_unregistered_email_still_starts_the_cooldown(self):
        """Otherwise the 429 timing itself becomes an enumeration oracle."""
        cursor = FakeCursor([None])
        connection = FakeConnection(cursor)

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "start_cooldown", return_value=True
        ) as start_cooldown, patch.object(auth, "send_email"), patch.object(
            auth, "create_code", return_value="654321"
        ):
            await auth.send_code(
                request=FakeRequest({"email": "nobody@example.com", "purpose": "reset"}),
                background_tasks=BackgroundTasks(),
            )

        start_cooldown.assert_called_once_with("nobody@example.com", "reset")

    async def test_registering_still_requires_a_free_address(self):
        result = await self._call(
            {"email": "alice@example.com", "purpose": "register"},
            rows=[{"user_id": 7, "is_active": True}],
        )

        self.assertEqual(result.response.status_code, 409)
        result.create_code.assert_not_called()

    async def test_purpose_defaults_to_register(self):
        result = await self._call(
            {"email": "fresh@example.com"},
            rows=[None],
        )

        self.assertEqual(result.response["purpose"], "register")
        result.create_code.assert_called_once_with("fresh@example.com", "register")

    async def test_unknown_purpose_is_rejected(self):
        result = await self._call(
            {"email": "alice@example.com", "purpose": "delete-account"},
            rows=[None],
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(json.loads(result.response.body)["field"], "purpose")
        self.assertEqual(result.cursor.queries, [])

    async def test_active_cooldown_reports_429(self):
        result = await self._call(
            {"email": "alice@example.com", "purpose": "reset"},
            rows=[{"user_id": 7, "is_active": True}],
            cooldown_allows=False,
        )

        self.assertEqual(result.response.status_code, 429)
        self.assertEqual(json.loads(result.response.body)["retry_after"], 17)
        result.create_code.assert_not_called()


class VerifyCodeOnlyTest(unittest.IsolatedAsyncioTestCase):
    """/verify-code gates step one of the reset form without spending the code."""

    async def _call(self, payload: dict[str, Any], code_valid: bool = True):
        with patch.object(auth, "check_code", return_value=code_valid) as check_code:
            response = await auth.verify_code_only(
                request=FakeRequest(payload),
                background_tasks=BackgroundTasks(),
            )

        return SimpleNamespace(response=response, check_code=check_code)

    async def test_valid_code_passes(self):
        result = await self._call(
            {"email": "alice@example.com", "code": "654321", "purpose": "reset"},
        )

        self.assertEqual(result.response, {"valid": True, "purpose": "reset"})
        result.check_code.assert_called_once_with("alice@example.com", "654321", "reset")

    async def test_wrong_code_is_rejected(self):
        result = await self._call(
            {"email": "alice@example.com", "code": "000000", "purpose": "reset"},
            code_valid=False,
        )

        self.assertIsInstance(result.response, JSONResponse)
        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "valid": False,
                "field": "code",
                "message": INVALID_CODE_MESSAGE,
            },
        )

    async def test_missing_fields_are_rejected_without_a_lookup(self):
        for payload in (
            {"code": "654321", "purpose": "reset"},
            {"email": "alice@example.com", "purpose": "reset"},
        ):
            with self.subTest(payload=payload):
                result = await self._call(payload)

                self.assertEqual(result.response.status_code, 400)
                result.check_code.assert_not_called()

    async def test_unknown_purpose_is_rejected(self):
        result = await self._call(
            {"email": "alice@example.com", "code": "654321", "purpose": "nonsense"},
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(json.loads(result.response.body)["field"], "purpose")
        result.check_code.assert_not_called()

class ResetPasswordTest(unittest.IsolatedAsyncioTestCase):
    async def _call(
        self,
        payload: dict[str, Any],
        rows: list[dict[str, Any] | None] | None = None,
        code_valid: bool = True,
    ):
        cursor = FakeCursor(rows)
        connection = FakeConnection(cursor)
        background_tasks = BackgroundTasks()

        with patch.object(auth.database, "get_db", return_value=connection), patch.object(
            auth, "check_code", return_value=code_valid
        ) as check_code, patch.object(
            auth, "consume_code"
        ) as consume_code, patch.object(
            auth, "send_email"
        ) as send_email:
            response = await auth.reset_password(
                request=FakeRequest(payload),
                background_tasks=background_tasks,
            )

        return SimpleNamespace(
            response=response,
            cursor=cursor,
            connection=connection,
            check_code=check_code,
            consume_code=consume_code,
            send_email=send_email,
            tasks=background_tasks.tasks,
        )

    async def test_code_is_spent_only_after_the_password_really_changes(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[{"user_id": 7}],
        )

        self.assertEqual(result.response["reset"], True)
        result.consume_code.assert_called_once_with("alice@example.com", "reset")

    async def test_successful_reset_queues_an_acknowledgement_email(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[{"user_id": 7}],
        )

        self.assertEqual(result.response["reset"], True)
        self.assertEqual(len(result.tasks), 1)

        task = result.tasks[0]
        self.assertIs(task.func, result.send_email)
        self.assertEqual(task.args[0], "alice@example.com")
        self.assertEqual(task.args[1], password_changed_email()[0])
        result.send_email.assert_not_called()

    async def test_acknowledgement_email_carries_no_credentials(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[{"user_id": 7}],
        )

        body = " ".join(str(arg) for arg in result.tasks[0].args)
        self.assertNotIn("Secret123", body)
        self.assertNotIn("654321", body)

    async def test_no_acknowledgement_email_when_the_reset_fails(self):
        cases = {
            "wrong code": ({"code": "000000", "password": "Secret123"}, {"code_valid": False}),
            "weak password": ({"code": "654321", "password": "short"}, {}),
            "missing code": ({"password": "Secret123"}, {}),
            "no row updated": ({"code": "654321", "password": "Secret123"}, {"rows": [None]}),
        }

        for name, (payload, kwargs) in cases.items():
            with self.subTest(case=name):
                result = await self._call(
                    {"email": "alice@example.com", **payload}, **kwargs
                )

                self.assertEqual(result.response.status_code, 400)
                self.assertEqual(result.tasks, [])
                result.send_email.assert_not_called()

    async def test_code_survives_when_no_row_was_updated(self):
        result = await self._call(
            {
                "email": "ghost@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[None],
        )

        self.assertEqual(result.response.status_code, 400)
        # Nothing changed, so the user can try again with the same code
        result.consume_code.assert_not_called()

    async def test_a_rejected_password_never_spends_the_code(self):
        for password in ("short", "alllowercase1", "NoDigitsHere"):
            with self.subTest(password=password):
                result = await self._call(
                    {
                        "email": "alice@example.com",
                        "code": "654321",
                        "password": password,
                    },
                )

                self.assertEqual(result.response.status_code, 400)
                result.check_code.assert_not_called()
                result.consume_code.assert_not_called()

    async def test_valid_code_updates_the_password(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[{"user_id": 7}],
        )

        self.assertEqual(result.response["reset"], True)
        result.check_code.assert_called_once_with("alice@example.com", "654321", "reset")

        self.assertEqual(len(result.cursor.queries), 1)
        query, params = result.cursor.queries[0]
        self.assertIn("UPDATE users", query)
        # Stores the digest, matching what /login compares against
        self.assertEqual(
            params,
            (hashlib.sha256(b"Secret123").hexdigest(), "alice@example.com"),
        )
        self.assertEqual(result.connection.commit_count, 1)

    async def test_wrong_code_is_rejected_without_touching_the_database(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "000000",
                "password": "Secret123",
            },
            code_valid=False,
        )

        self.assertIsInstance(result.response, JSONResponse)
        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(
            json.loads(result.response.body),
            {
                "reset": False,
                "field": "code",
                "message": INVALID_CODE_MESSAGE,
            },
        )
        self.assertEqual(result.cursor.queries, [])

    async def test_missing_code_is_rejected_without_consuming_anything(self):
        result = await self._call(
            {"email": "alice@example.com", "password": "Secret123"},
        )

        self.assertEqual(result.response.status_code, 400)
        result.check_code.assert_not_called()

    async def test_missing_email_is_rejected(self):
        result = await self._call({"code": "654321", "password": "Secret123"})

        self.assertEqual(result.response.status_code, 400)
        result.check_code.assert_not_called()

    async def test_short_password_is_rejected_before_the_code_is_burned(self):
        result = await self._call(
            {
                "email": "alice@example.com",
                "code": "654321",
                "password": "short",
            },
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(json.loads(result.response.body)["field"], "password")
        # The code survives, so the user can retry with a longer password
        result.check_code.assert_not_called()
        self.assertEqual(result.cursor.queries, [])

    async def test_reset_enforces_the_same_strength_rule_as_register(self):
        """A long password is not enough: it needs upper, lower and a digit."""
        cases = {
            "alllowercase1": "Password must include an uppercase letter",
            "ALLUPPERCASE1": "Password must include a lowercase letter",
            "NoDigitsHere": "Password must include a digit",
        }

        for password, expected in cases.items():
            with self.subTest(password=password):
                result = await self._call(
                    {
                        "email": "alice@example.com",
                        "code": "654321",
                        "password": password,
                    },
                )

                self.assertEqual(result.response.status_code, 400)
                body = json.loads(result.response.body)
                self.assertEqual(body["field"], "password")
                self.assertEqual(body["message"], expected)
                result.check_code.assert_not_called()

    async def test_code_for_a_deleted_user_leaves_nothing_updated(self):
        result = await self._call(
            {
                "email": "ghost@example.com",
                "code": "654321",
                "password": "Secret123",
            },
            rows=[None],
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(json.loads(result.response.body)["field"], "code")


if __name__ == "__main__":
    unittest.main()
