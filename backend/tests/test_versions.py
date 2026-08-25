import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import worlds


class FakeRequest:
    def __init__(self, payload: Any = None, user_id: int = 1, world_id: str = "1"):
        self._payload = payload
        self.method = "PATCH"
        self.url = "http://testserver/worlds/1/versions/current"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester")
        self.query_params = {}
        self.path_params = {"world_id": world_id}

    async def json(self) -> Any:
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, results: list[Any] | None = None):
        self.results = list(results) if results else []
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(str(query).split()), params))

    def fetchone(self) -> Any:
        return self.results.pop(0) if self.results else None

    def fetchall(self) -> Any:
        return self.results.pop(0) if self.results else []

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, *args: Any) -> None:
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

    def __exit__(self, *args: Any) -> None:
        pass


ALLOWED = {"allowed": True}
DENIED = {"allowed": False}
WORKING = {"version": 7, "version_name": "v1.0"}
NAMED = {
    "version": 7,
    "version_name": "v1.1",
    "notes": "Added the founding cast",
    "edited_at": "2026-08-25T00:00:00Z",
    "edited_by": 1,
}
NEXT_WORKING = {
    "version": 8,
    "version_name": worlds.WORKING_VERSION_NAME,
    "notes": None,
    "edited_at": "2026-08-25T00:00:01Z",
    "edited_by": 1,
}

VALID = {"version_name": "v1.1", "notes": "Added the founding cast"}


def happy_path() -> list[Any]:
    # can_edit, latest version, name-clash lookup, UPDATE, INSERT version
    return [ALLOWED, WORKING, None, NAMED, NEXT_WORKING]


class NameCurrentVersionTest(unittest.IsolatedAsyncioTestCase):
    async def _call(self, payload=VALID, results=None, world_id="1", user_id=1):
        cursor = FakeCursor(results if results is not None else happy_path())
        connection = FakeConnection(cursor)
        worlds.database.get_db = lambda: connection

        response = await worlds.name_current_version(
            request=FakeRequest(payload=payload, user_id=user_id, world_id=world_id)
        )
        return SimpleNamespace(response=response, cursor=cursor, connection=connection)

    async def test_names_the_working_version_and_opens_the_next(self):
        result = await self._call()

        self.assertEqual(result.response["saved"]["version_name"], "v1.1")
        self.assertEqual(result.response["working"]["version"], 8)
        self.assertEqual(result.connection.commit_count, 1)

    async def test_the_existing_version_is_renamed_not_duplicated(self):
        """The work already done keeps its version number; only the label changes."""
        result = await self._call()

        update = next(q for q in result.cursor.queries if "UPDATE versions" in q[0])
        self.assertIn("SET version_name = %s", update[0])
        self.assertEqual(update[1][0], "v1.1")
        self.assertEqual(update[1][-1], 7)

    async def test_a_fresh_working_version_is_created_afterwards(self):
        result = await self._call()

        insert = next(q for q in result.cursor.queries if "INSERT INTO versions" in q[0])
        self.assertEqual(insert[1][1], worlds.WORKING_VERSION_NAME)

    async def test_the_new_working_version_gets_its_own_blob(self):
        """patch_world matches blobs on the exact version, so a missing row would
        make the next edit overwrite the checkpoint that was just saved."""
        result = await self._call()

        blob = next(q for q in result.cursor.queries if "INSERT INTO worlds_blobs" in q[0])
        self.assertIn("SELECT %s, %s, wb.name", blob[0])
        self.assertEqual(blob[1][1], 8)

    async def test_permission_is_checked_first(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)
        self.assertIn("can_edit", result.cursor.queries[0][0])

    async def test_a_name_used_by_another_version_is_rejected(self):
        result = await self._call(results=[ALLOWED, WORKING, {"version": 3}])

        self.assertEqual(result.response.status_code, 409)
        body = json.loads(result.response.body)
        self.assertEqual(body["field"], "version_name")
        for query, _ in result.cursor.queries:
            self.assertNotIn("UPDATE versions", query)

    async def test_reusing_the_working_versions_own_name_is_allowed(self):
        """Saving under the name it already carries is a rename to itself."""
        result = await self._call(payload={"version_name": "v1.0"})

        clash = next(q for q in result.cursor.queries if "AND version <> %s" in q[0])
        self.assertEqual(clash[1], (1, "v1.0", 7))

    async def test_the_reserved_working_name_is_rejected(self):
        result = await self._call(
            payload={"version_name": worlds.WORKING_VERSION_NAME}
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_a_blank_name_is_rejected(self):
        for name in (None, "", "   ", 7):
            with self.subTest(name=name):
                result = await self._call(payload={"version_name": name})
                self.assertEqual(result.response.status_code, 400)
                self.assertEqual(result.cursor.queries, [])

    async def test_notes_are_optional_and_keep_the_previous_value(self):
        result = await self._call(payload={"version_name": "v1.1"})

        update = next(q for q in result.cursor.queries if "UPDATE versions" in q[0])
        self.assertIn("COALESCE(%s, notes)", update[0])
        self.assertIsNone(update[1][1])

    async def test_a_world_without_versions_is_a_conflict(self):
        result = await self._call(results=[ALLOWED, None])

        self.assertEqual(result.response.status_code, 409)

    async def test_invalid_world_id_is_rejected(self):
        result = await self._call(world_id="abc")

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_a_non_object_body_is_rejected(self):
        result = await self._call(payload=["nope"])

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_the_world_timestamp_is_refreshed(self):
        result = await self._call()

        self.assertTrue(any("UPDATE worlds" in q for q, _ in result.cursor.queries))


if __name__ == "__main__":
    unittest.main()
