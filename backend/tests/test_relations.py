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
    from endpoint import relations


class FakeRequest:
    def __init__(
        self,
        payload: Any = None,
        user_id: int = 1,
        world_id: Any = "1",
        entity_id: Any = "10",
        relation_id: Any = "9",
        query_params: dict[str, str] | None = None,
    ):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/worlds/1/relations"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester")
        self.query_params = query_params or {}
        self.path_params = {
            "world_id": world_id,
            "entity_id": entity_id,
            "relation_id": relation_id,
        }

    async def json(self) -> Any:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    def __init__(self, results: list[Any] | None = None):
        self.results = list(results) if results else []
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(str(query).split()), params))

    def _next(self) -> Any:
        return self.results.pop(0) if self.results else None

    def fetchone(self) -> Any:
        return self._next()

    def fetchall(self) -> Any:
        value = self._next()
        return value if value is not None else []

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
VERSION_3 = {"version": 3}
TWO_ACTIVE_ENTITIES = {"active_count": 2}
RELATION_META = {
    "relation_id": 9,
    "world_id": 1,
    "entity_1": 10,
    "entity_2": 20,
    "created_at": "2026-08-28T00:00:00Z",
    "updated_at": "2026-08-28T00:00:00Z",
}
RELATION_BLOB = {
    "relation_type": "member of",
    "directed": True,
    "color": 0x8D74FF,
    "is_active": True,
}
CURRENT_RELATION = {
    **RELATION_META,
    **RELATION_BLOB,
    "blob_version": 3,
}
VALID_PAYLOAD = {
    "entity_1": 10,
    "entity_2": 20,
    "relation_type": "member of",
    "directed": True,
    "color": 0x8D74FF,
}


def happy_path_results() -> list[Any]:
    return [
        ALLOWED,
        VERSION_3,
        TWO_ACTIVE_ENTITIES,
        RELATION_META,
        RELATION_BLOB,
        None,
    ]


class RelationPayloadTest(unittest.TestCase):
    def test_accepts_defaults_for_direction_and_color(self):
        relation, error = relations.read_relation_payload(
            {"entity_1": 10, "entity_2": 20, "relation_type": "ally"}
        )

        self.assertIsNone(error)
        self.assertFalse(relation["directed"])
        self.assertEqual(relation["color"], relations.DEFAULT_RELATION_COLOR)

    def test_relation_type_whitespace_is_collapsed(self):
        relation, error = relations.read_relation_payload(
            {"entity_1": 10, "entity_2": 20, "relation_type": "  member   of "}
        )

        self.assertIsNone(error)
        self.assertEqual(relation["relation_type"], "member of")

    def test_rejects_self_relation(self):
        _, error = relations.read_relation_payload(
            {"entity_1": 10, "entity_2": 10, "relation_type": "ally"}
        )

        self.assertIn("different", error)

    def test_rejects_invalid_entity_ids(self):
        for entity_id in (None, True, 0, -1, "10"):
            with self.subTest(entity_id=entity_id):
                _, error = relations.read_relation_payload(
                    {
                        "entity_1": entity_id,
                        "entity_2": 20,
                        "relation_type": "ally",
                    }
                )
                self.assertIn("positive integer", error)

    def test_rejects_invalid_color(self):
        for color in (True, -1, 0x1000000, "#ffffff"):
            with self.subTest(color=color):
                _, error = relations.read_relation_payload(
                    {
                        "entity_1": 10,
                        "entity_2": 20,
                        "relation_type": "ally",
                        "color": color,
                    }
                )
                self.assertIn("RGB integer", error)


class EntityRelationsPayloadTest(unittest.TestCase):
    def test_accepts_new_and_existing_relation_rows(self):
        payload, error = relations.read_entity_relations_payload(
            [
                {
                    "other_entity_id": 20,
                    "relation_type": "ally",
                    "direction": "outgoing",
                },
                {
                    "relation_id": 9,
                    "relation_type": "member of",
                    "directed": True,
                    "color": 0x123456,
                },
            ]
        )

        self.assertIsNone(error)
        self.assertEqual(payload[0]["other_entity_id"], 20)
        self.assertEqual(payload[1]["relation_id"], 9)

    def test_rejects_duplicate_existing_relation_ids(self):
        _, error = relations.read_entity_relations_payload(
            [
                {"relation_id": 9, "relation_type": "ally"},
                {"relation_id": 9, "relation_type": "enemy"},
            ]
        )

        self.assertIn("duplicated", error)

    def test_new_relation_requires_an_existing_target(self):
        _, error = relations.read_entity_relations_payload(
            [{"relation_type": "ally"}]
        )

        self.assertIn("other_entity_id", error)


class SyncEntityRelationsTest(unittest.TestCase):
    def test_creates_new_relation_with_selected_direction(self):
        cursor = FakeCursor(
            [
                [],
                {"active_count": 1},
                {"relation_id": 12},
            ]
        )
        requested, error = relations.read_entity_relations_payload(
            [
                {
                    "other_entity_id": 20,
                    "relation_type": "member of",
                    "directed": True,
                    "direction": "incoming",
                }
            ]
        )
        self.assertIsNone(error)

        relations.sync_entity_relations(cursor, 1, 10, 3, requested)

        meta_insert = next(
            query
            for query in cursor.queries
            if "INSERT INTO entities_relations (world_id" in query[0]
        )
        self.assertEqual(meta_insert[1], (1, 20, 10))
        blob_insert = next(
            query
            for query in cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        )
        self.assertEqual(blob_insert[1][1], 3)

    def test_updates_kept_relation_and_deactivates_removed_relation(self):
        current = [
            {
                "relation_id": 9,
                "relation_type": "ally",
                "directed": False,
                "color": 1,
            },
            {
                "relation_id": 10,
                "relation_type": "enemy",
                "directed": True,
                "color": 2,
            },
        ]
        cursor = FakeCursor([current])
        requested, error = relations.read_entity_relations_payload(
            [
                {
                    "relation_id": 9,
                    "relation_type": "trusted ally",
                    "directed": False,
                    "color": 3,
                }
            ]
        )
        self.assertIsNone(error)

        relations.sync_entity_relations(cursor, 1, 10, 3, requested)

        blob_writes = [
            query
            for query in cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        ]
        self.assertEqual(len(blob_writes), 2)
        self.assertIn("is_active = TRUE", blob_writes[0][0])
        self.assertIn("is_active = FALSE", blob_writes[1][0])

    def test_rejects_relation_that_does_not_touch_entity(self):
        cursor = FakeCursor([[]])
        requested, _ = relations.read_entity_relations_payload(
            [{"relation_id": 99, "relation_type": "ally"}]
        )

        with self.assertRaisesRegex(ValueError, "Unknown or inactive"):
            relations.sync_entity_relations(cursor, 1, 10, 3, requested)


class ListEntityRelationsTest(unittest.IsolatedAsyncioTestCase):
    async def test_lists_relations_at_latest_version(self):
        rows = [
            {
                "relation_id": 9,
                "entity_1": 10,
                "entity_2": 20,
                "entity_1_name": "Kimberly",
                "entity_1_type": "character",
                "entity_2_name": "The Citadel",
                "entity_2_type": "location",
            }
        ]
        cursor = FakeCursor([ALLOWED, VERSION_3, rows])
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        response = await relations.list_entity_relations(
            FakeRequest(payload=None, world_id="1")
        )

        self.assertEqual(response["version"], 3)
        self.assertEqual(response["relations"], rows)
        self.assertEqual(response["relations"][0]["related_entity_id"], 20)
        self.assertEqual(response["relations"][0]["related_entity_name"], "The Citadel")
        self.assertEqual(response["relations"][0]["related_entity_type"], "location")

        relation_query, params = cursor.queries[-1]
        self.assertIn("entity_1_blob.name AS entity_1_name", relation_query)
        self.assertIn("entity_2_blob.name AS entity_2_name", relation_query)
        self.assertEqual(params, (3, 3, 3, 1, 10, 10))


class ReadRelationTest(unittest.IsolatedAsyncioTestCase):
    async def test_lists_all_world_relations(self):
        rows = [CURRENT_RELATION]
        cursor = FakeCursor([ALLOWED, VERSION_3, rows])
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        response = await relations.list_relations(FakeRequest(payload=None))

        self.assertEqual(response["relations"], rows)
        self.assertEqual(response["version"], 3)

    async def test_world_list_can_filter_by_entity(self):
        cursor = FakeCursor([ALLOWED, VERSION_3, []])
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        await relations.list_relations(
            FakeRequest(payload=None, query_params={"entity_id": "20"})
        )

        _, params = cursor.queries[-1]
        self.assertEqual(params[-3:], (20, 20, 20))

    async def test_gets_one_relation(self):
        cursor = FakeCursor([ALLOWED, VERSION_3, CURRENT_RELATION])
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        response = await relations.get_relation(FakeRequest(payload=None))

        self.assertEqual(response["relation"]["relation_id"], 9)
        self.assertEqual(response["version"], 3)

    async def test_inactive_relation_is_not_found(self):
        inactive = {**CURRENT_RELATION, "is_active": False}
        cursor = FakeCursor([ALLOWED, VERSION_3, inactive])
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        response = await relations.get_relation(FakeRequest(payload=None))

        self.assertEqual(response.status_code, 404)


class UpdateRelationTest(unittest.IsolatedAsyncioTestCase):
    async def _call(self, payload=None, results=None):
        cursor = FakeCursor(
            results
            if results is not None
            else [ALLOWED, VERSION_3, CURRENT_RELATION, CURRENT_RELATION]
        )
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection
        response = await relations.update_relation(
            FakeRequest(payload=payload or {"relation_type": "trusted ally"})
        )
        return SimpleNamespace(
            response=response,
            cursor=cursor,
            connection=connection,
        )

    async def test_updates_relation_in_current_version(self):
        result = await self._call()

        blob_write = next(
            query
            for query in result.cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        )
        self.assertEqual(blob_write[1][0:3], (9, 3, "trusted ally"))
        self.assertEqual(result.connection.commit_count, 1)

    async def test_partial_update_keeps_omitted_values(self):
        result = await self._call(payload={"color": 0x123456})

        blob_write = next(
            query
            for query in result.cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        )
        self.assertEqual(blob_write[1][2], CURRENT_RELATION["relation_type"])
        self.assertEqual(blob_write[1][3], CURRENT_RELATION["directed"])
        self.assertEqual(blob_write[1][4], 0x123456)

    async def test_update_requires_world_edit_permission(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(result.connection.commit_count, 0)


class DeleteRelationTest(unittest.IsolatedAsyncioTestCase):
    async def _call(self, results=None):
        cursor = FakeCursor(
            results if results is not None else [ALLOWED, VERSION_3, CURRENT_RELATION]
        )
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection
        response = await relations.delete_relation(FakeRequest(payload=None))
        return SimpleNamespace(
            response=response,
            cursor=cursor,
            connection=connection,
        )

    async def test_soft_deletes_relation_in_current_version(self):
        result = await self._call()

        self.assertEqual(result.response, {"success": True})
        blob_write = next(
            query
            for query in result.cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        )
        self.assertIn("is_active = FALSE", blob_write[0])
        self.assertEqual(blob_write[1][0:2], (9, 3))
        self.assertEqual(result.connection.commit_count, 1)

    async def test_already_inactive_relation_is_not_found(self):
        inactive = {**CURRENT_RELATION, "is_active": False}
        result = await self._call(results=[ALLOWED, VERSION_3, inactive])

        self.assertEqual(result.response.status_code, 404)
        self.assertEqual(result.connection.commit_count, 0)


class CreateRelationTest(unittest.IsolatedAsyncioTestCase):
    async def _call(
        self,
        payload: Any = VALID_PAYLOAD,
        results: list[Any] | None = None,
        user_id: int = 1,
        world_id: Any = "1",
    ):
        cursor = FakeCursor(results if results is not None else happy_path_results())
        connection = FakeConnection(cursor)
        relations.database.get_db = lambda: connection

        response = await relations.create_relation(
            FakeRequest(payload=payload, user_id=user_id, world_id=world_id)
        )
        return SimpleNamespace(
            response=response,
            cursor=cursor,
            connection=connection,
        )

    async def test_creates_relation_in_current_version(self):
        result = await self._call()

        relation = result.response["relation"]
        self.assertEqual(relation["relation_id"], 9)
        self.assertEqual(relation["version"], 3)
        self.assertEqual(relation["relation_type"], "member of")
        self.assertEqual(result.connection.commit_count, 1)

        blob_insert = next(
            query
            for query in result.cursor.queries
            if "INSERT INTO entities_relations_blobs" in query[0]
        )
        self.assertEqual(blob_insert[1][1], 3)

    async def test_creation_does_not_create_a_version(self):
        result = await self._call()

        for query, _ in result.cursor.queries:
            self.assertNotIn("INSERT INTO versions", query)

    async def test_requires_world_edit_permission(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)
        self.assertIn("check_world_access", result.cursor.queries[0][0])

    async def test_world_without_version_is_conflict(self):
        result = await self._call(results=[ALLOWED, None])

        self.assertEqual(result.response.status_code, 409)
        self.assertFalse(
            any("INSERT INTO entities_relations" in q for q, _ in result.cursor.queries)
        )

    async def test_both_entities_must_be_active_in_the_world(self):
        result = await self._call(
            results=[ALLOWED, VERSION_3, {"active_count": 1}]
        )

        self.assertEqual(result.response.status_code, 404)
        self.assertFalse(
            any("INSERT INTO entities_relations" in q for q, _ in result.cursor.queries)
        )

    async def test_invalid_payload_never_touches_database(self):
        result = await self._call(
            payload={"entity_1": 10, "entity_2": 10, "relation_type": "ally"}
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_world_timestamp_is_updated(self):
        result = await self._call()

        self.assertTrue(
            any("UPDATE worlds" in query for query, _ in result.cursor.queries)
        )


if __name__ == "__main__":
    unittest.main()
