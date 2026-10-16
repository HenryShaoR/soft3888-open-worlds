import json
import os
import sys
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from typing import Any

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes
from version_test_support import VersionServiceUnitMixin

with auth_dependency_fakes():
    from endpoint import entities


class FakeRequest:
    def __init__(
        self,
        payload: Any = None,
        user_id: int = 1,
        query_params: dict[str, str] | None = None,
        path_params: dict[str, Any] | None = None,
    ):
        self._payload = payload
        self.method = "POST" if payload is not None else "GET"
        self.url = "http://testserver/worlds/1/entities"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester")
        self.query_params = query_params or {}
        self.path_params = path_params or {"world_id": "1"}

    async def json(self) -> Any:
        return self._payload

    async def body(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


class FakeCursor:
    """Returns queued results in order; records every statement executed."""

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
        self.rollback_count = 0

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def commit(self) -> None:
        self.commit_count += 1

    def rollback(self) -> None:
        self.rollback_count += 1

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, *args: Any) -> None:
        pass


ALLOWED = {"allowed": True}
DENIED = {"allowed": False}
VERSION_3 = {"version": 3}
ENTITY_META = {
    "entity_id": 42,
    "world_id": 1,
    "created_at": "2026-08-25T00:00:00Z",
    "updated_at": "2026-08-25T00:00:00Z",
}
ENTITY_BLOB = {
    "name": "Alcazar",
    "description": "A citadel",
    "tags": ["stone"],
    "entity_type": "location",
    "glyph_shape": None,
    "glyph_color": None,
    "is_active": True,
}

VALID_PAYLOAD = {
    "name": "Alcazar",
    "entity_type": "location",
    "description": "A citadel",
    "tags": ["stone"],
}


def happy_path_results(images: list[Any] | None = None) -> list[Any]:
    return [ALLOWED, VERSION_3, ENTITY_META, ENTITY_BLOB, images or []]


class PayloadValidationTest(unittest.TestCase):
    def test_accepts_a_minimal_payload(self):
        entity, error = entities.read_entity_payload(
            {"name": "Alcazar", "entity_type": "location"}
        )

        self.assertIsNone(error)
        self.assertEqual(entity["description"], "")
        self.assertEqual(entity["tags"], [])
        self.assertEqual(entity["images"], [])

    def test_name_must_not_be_blank(self):
        for name in (None, "", "   ", 5):
            with self.subTest(name=name):
                _, error = entities.read_entity_payload(
                    {"name": name, "entity_type": "location"}
                )
                self.assertIn("name", error)

    def test_a_type_outside_the_presets_is_accepted(self):
        entity, error = entities.read_entity_payload(
            {"name": "Alcazar", "entity_type": "spaceship"}
        )

        self.assertIsNone(error)
        self.assertEqual(entity["entity_type"], "spaceship")

    def test_entity_type_is_normalised(self):
        """Case and spacing are folded so one type cannot split into several."""
        for raw in ("  LOCATION  ", "Location", "location"):
            with self.subTest(raw=raw):
                entity, error = entities.read_entity_payload(
                    {"name": "Alcazar", "entity_type": raw}
                )
                self.assertIsNone(error)
                self.assertEqual(entity["entity_type"], "location")

    def test_inner_whitespace_in_a_custom_type_is_collapsed(self):
        entity, error = entities.read_entity_payload(
            {"name": "Alcazar", "entity_type": "  Star   Ship "}
        )

        self.assertIsNone(error)
        self.assertEqual(entity["entity_type"], "star ship")

    def test_a_blank_or_oversized_type_is_rejected(self):
        oversized = "x" * (entities.MAX_ENTITY_TYPE_LENGTH + 1)
        for value in (None, "", "   ", 7, oversized):
            with self.subTest(value=value):
                _, error = entities.read_entity_payload(
                    {"name": "Alcazar", "entity_type": value}
                )
                self.assertIn("entity_type", error)

    def test_tags_must_be_a_list(self):
        _, error = entities.read_entity_payload(
            {"name": "A", "entity_type": "item", "tags": "stone"}
        )

        self.assertIn("tags", error)

    def test_images_must_be_a_list_of_non_empty_strings(self):
        for images in ("http://x", [""], [None], [123]):
            with self.subTest(images=images):
                _, error = entities.read_entity_payload(
                    {"name": "A", "entity_type": "item", "images": images}
                )
                self.assertIn("image", error)

    def test_too_many_images_are_rejected(self):
        images = [f"http://example.com/{i}.png" for i in range(entities.MAX_IMAGES + 1)]
        _, error = entities.read_entity_payload(
            {"name": "A", "entity_type": "item", "images": images}
        )

        self.assertIn(str(entities.MAX_IMAGES), error)

    def test_a_non_dict_body_is_rejected(self):
        _, error = entities.read_entity_payload(["not", "a", "dict"])

        self.assertIsNotNone(error)


class CreateEntityTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(self, payload=VALID_PAYLOAD, results=None, world_id="1", user_id=1):
        cursor = FakeCursor(results if results is not None else happy_path_results())
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.create_entity(
            request=FakeRequest(
                payload=payload, user_id=user_id, path_params={"world_id": world_id}
            )
        )
        return SimpleNamespace(
            response=response, cursor=cursor, connection=connection
        )

    async def test_creates_the_entity_and_returns_it(self):
        result = await self._call()

        entity = result.response["entity"]
        self.assertEqual(entity["entity_id"], 42)
        self.assertEqual(entity["name"], "Alcazar")
        self.assertEqual(entity["entity_type"], "location")
        self.assertEqual(entity["version"], 3)
        self.assertEqual(result.connection.commit_count, 1)

    async def test_permission_is_checked_before_anything_is_written(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)
        self.assertIn("check_world_access", result.cursor.queries[0][0])

    async def test_uses_can_edit_not_can_view(self):
        result = await self._call()

        query, params = result.cursor.queries[0]
        self.assertIn("check_world_access(%s, %s, 'edit')", query)
        self.assertNotIn("can_view", query)
        self.assertEqual(params, (1, 1))

    async def test_blob_is_attached_to_the_latest_world_version(self):
        result = await self._call()

        insert = next(q for q in result.cursor.queries if "INSERT INTO entities_blobs" in q[0])
        self.assertEqual(insert[1][1], 3)

    async def test_no_new_world_version_is_created(self):
        """Adding an entity edits the current version rather than bumping it."""
        result = await self._call()

        for query, _ in result.cursor.queries:
            self.assertNotIn("INSERT INTO versions", query)

    async def test_a_world_without_a_version_is_a_conflict(self):
        result = await self._call(results=[ALLOWED, None])

        self.assertEqual(result.response.status_code, 409)
        for query, _ in result.cursor.queries:
            self.assertNotIn("INSERT INTO entities", query)

    async def test_the_world_timestamp_is_refreshed(self):
        result = await self._call()

        self.assertTrue(
            any("UPDATE worlds" in q for q, _ in result.cursor.queries),
            "the world should look modified after gaining an entity",
        )

    async def test_invalid_world_id_is_rejected(self):
        result = await self._call(world_id="abc")

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_invalid_payload_never_touches_the_database(self):
        result = await self._call(payload={"name": "", "entity_type": "location"})

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_images_are_registered_and_linked(self):
        images = ["http://example.com/a.png", "http://example.com/b.png"]
        payload = {**VALID_PAYLOAD, "images": images}
        result = await self._call(payload=payload)

        linked = [q for q, _ in result.cursor.queries if "INSERT INTO entities_images" in q]
        self.assertEqual(len(linked), 2)
        self.assertTrue(any("INSERT INTO entity_image_sets" in q for q, _ in result.cursor.queries))

    async def test_entities_without_images_link_nothing(self):
        result = await self._call()

        linked = [q for q, _ in result.cursor.queries if "entities_images" in q and "INSERT" in q]
        self.assertEqual(linked, [])

    async def test_relation_sync_failure_rolls_back_entity_creation(self):
        payload = {**VALID_PAYLOAD, "relations": []}
        with patch.object(
            entities,
            "sync_entity_relations",
            side_effect=ValueError("bad relation"),
        ):
            result = await self._call(payload=payload)

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.connection.commit_count, 0)
        self.assertEqual(result.connection.rollback_count, 1)


class ListEntitiesTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(self, results=None, query_params=None, world_id="1", user_id=1):
        cursor = FakeCursor(results if results is not None else [ALLOWED, VERSION_3, []])
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.list_entities(
            request=FakeRequest(
                user_id=user_id,
                query_params=query_params or {},
                path_params={"world_id": world_id},
            )
        )
        return SimpleNamespace(response=response, cursor=cursor)

    async def test_returns_the_entities_of_the_latest_version(self):
        rows = [{"entity_id": 42, "name": "Alcazar", "entity_type": "location"}]
        result = await self._call(results=[ALLOWED, VERSION_3, rows, []])

        self.assertEqual(result.response["version"], 3)
        self.assertEqual(result.response["entities"][0]["name"], "Alcazar")

    async def test_uses_can_view_so_collaborators_and_the_public_can_read(self):
        result = await self._call()

        query, params = result.cursor.queries[0]
        self.assertIn("check_world_access(%s, %s, 'view')", query)
        self.assertEqual(params, (1, 1))

    async def test_an_unauthorised_reader_gets_403(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)

    async def test_a_world_without_versions_returns_an_empty_list(self):
        result = await self._call(results=[ALLOWED, None])

        self.assertEqual(result.response, {"entities": [], "version": None})

    async def test_soft_deleted_entities_are_hidden(self):
        result = await self._call()

        listing = result.cursor.queries[-1][0]
        self.assertIn("eb.is_active", listing)

    async def test_only_the_blob_at_or_below_the_version_is_used(self):
        result = await self._call()

        listing = result.cursor.queries[-1][0]
        self.assertIn("eb.version <= %s", listing)
        self.assertIn("ORDER BY eb.version DESC", listing)

    async def test_entity_type_filter_runs_in_sql_so_paging_stays_correct(self):
        """Filtering after LIMIT would silently return short pages."""
        result = await self._call(query_params={"entity_type": "location"})

        listing, params = result.cursor.queries[-1]
        self.assertIn("(%s = '' OR eb.entity_type = %s)", listing)
        self.assertIn("location", params)

    async def test_a_custom_type_can_be_filtered_on(self):
        result = await self._call(query_params={"entity_type": "  Star Ship "})

        _, params = result.cursor.queries[-1]
        self.assertIn("star ship", params)

    async def test_an_oversized_entity_type_filter_is_rejected(self):
        result = await self._call(
            query_params={"entity_type": "x" * (entities.MAX_ENTITY_TYPE_LENGTH + 1)}
        )

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_an_explicit_version_can_be_requested(self):
        result = await self._call(
            results=[ALLOWED, []], query_params={"version": "2"}
        )

        self.assertEqual(result.response["version"], 2)
        for query, _ in result.cursor.queries:
            self.assertNotIn("FROM versions", query)

    async def test_limit_is_capped_and_offset_passed_through(self):
        result = await self._call(query_params={"limit": "9999", "offset": "20"})

        _, params = result.cursor.queries[-1]
        self.assertEqual(params[-2:], (entities.MAX_LIMIT, 20))

    async def test_bad_paging_values_are_rejected(self):
        for params in ({"limit": "0"}, {"limit": "x"}, {"offset": "-1"}):
            with self.subTest(params=params):
                result = await self._call(query_params=params)
                self.assertEqual(result.response.status_code, 400)


if __name__ == "__main__":
    unittest.main()


EXISTING_ENTITY = {
    "entity_id": 42,
    "world_id": 1,
    "created_at": "2026-08-25T00:00:00Z",
    "updated_at": "2026-08-25T00:00:00Z",
    "name": "Alcazar",
    "description": "A citadel",
    "tags": ["stone"],
    "entity_type": "location",
    "glyph_shape": None,
    "glyph_color": None,
    "is_active": True,
    "blob_version": 3,
}


class GetEntityTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(self, results=None, world_id="1", entity_id="42", user_id=1,
                    query_params=None):
        cursor = FakeCursor(results if results is not None else [])
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.get_entity(
            request=FakeRequest(
                user_id=user_id,
                query_params=query_params or {},
                path_params={"world_id": world_id, "entity_id": entity_id},
            )
        )
        return SimpleNamespace(response=response, cursor=cursor)

    async def test_returns_the_entity_with_its_images(self):
        images = [{"image_hash": "h", "image_url": "u", "s3_key": None, "caption": None, "alt": None}]
        result = await self._call(
            results=[ALLOWED, VERSION_3, EXISTING_ENTITY, images, ALLOWED]
        )

        self.assertEqual(result.response["entity"]["name"], "Alcazar")
        self.assertEqual(result.response["entity"]["images"], images)
        self.assertEqual(result.response["version"], 3)
        self.assertTrue(result.response["can_delete"])

        delete_permission_query = result.cursor.queries[-1]
        self.assertIn("check_entity_access(%s, %s, 'delete')", delete_permission_query[0])
        self.assertEqual(delete_permission_query[1], (42, 1))

    async def test_reading_only_needs_view_rights(self):
        result = await self._call(results=[ALLOWED, VERSION_3, EXISTING_ENTITY, []])

        self.assertIn("check_entity_access", result.cursor.queries[0][0])

    async def test_an_unauthorised_reader_gets_403(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)

    async def test_a_missing_entity_is_404(self):
        result = await self._call(results=[ALLOWED, VERSION_3, None])

        self.assertEqual(result.response.status_code, 404)

    async def test_a_soft_deleted_entity_is_404(self):
        removed = {**EXISTING_ENTITY, "is_active": False}
        result = await self._call(results=[ALLOWED, VERSION_3, removed, []])

        self.assertEqual(result.response.status_code, 404)

    async def test_the_entity_must_belong_to_the_world_in_the_path(self):
        result = await self._call(results=[ALLOWED, VERSION_3, EXISTING_ENTITY, []])

        lookup, params = next(
            query for query in result.cursor.queries if "AND e.world_id = %s" in query[0]
        )
        self.assertIn("AND e.world_id = %s", lookup)
        self.assertEqual(params, (3, 42, 1))

    async def test_delete_permission_can_be_denied_without_hiding_the_entity(self):
        result = await self._call(
            results=[ALLOWED, VERSION_3, EXISTING_ENTITY, [], DENIED]
        )

        self.assertEqual(result.response["entity"]["name"], "Alcazar")
        self.assertFalse(result.response["can_delete"])

    async def test_historical_entity_versions_cannot_be_deleted(self):
        result = await self._call(
            results=[ALLOWED, EXISTING_ENTITY, []],
            query_params={"version": "2"},
        )

        self.assertEqual(result.response["version"], 2)
        self.assertFalse(result.response["can_delete"])
        self.assertFalse(
            any("'delete'" in query for query, _ in result.cursor.queries)
        )

    async def test_invalid_ids_are_rejected(self):
        for world_id, entity_id in (("abc", "42"), ("1", "abc")):
            with self.subTest(world_id=world_id, entity_id=entity_id):
                result = await self._call(world_id=world_id, entity_id=entity_id)
                self.assertEqual(result.response.status_code, 400)
                self.assertEqual(result.cursor.queries, [])


class UpdateEntityTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(self, payload=None, results=None, world_id="1", entity_id="42",
                    user_id=1):
        if results is None:
            results = [ALLOWED, VERSION_3, EXISTING_ENTITY, [], None, EXISTING_ENTITY, []]

        cursor = FakeCursor(results)
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.update_entity(
            request=FakeRequest(
                payload=payload if payload is not None else {"name": "Alcazar Prime"},
                user_id=user_id,
                path_params={"world_id": world_id, "entity_id": entity_id},
            )
        )
        return SimpleNamespace(
            response=response, cursor=cursor, connection=connection
        )

    async def test_editing_requires_edit_rights_on_the_world(self):
        result = await self._call(results=[DENIED])

        self.assertEqual(result.response.status_code, 403)
        self.assertEqual(len(result.cursor.queries), 1)
        self.assertIn("check_entity_access(%s, %s, 'edit')", result.cursor.queries[0][0])

    async def test_permission_ignores_who_created_the_entity(self):
        """A former collaborator is refused even on an entity they authored:
        can_edit only knows the world's current creator and collaborators."""
        result = await self._call(results=[DENIED], user_id=99)

        self.assertEqual(result.response.status_code, 403)
        _, params = result.cursor.queries[0]
        self.assertEqual(params, (42, 99))
        for query, _ in result.cursor.queries:
            self.assertNotIn("entities_blobs", query)

    async def test_a_partial_body_only_moves_the_named_fields(self):
        result = await self._call(payload={"name": "Alcazar Prime"})

        upsert = next(
            q for q in result.cursor.queries if "INSERT INTO entities_blobs" in q[0]
        )
        _, params = upsert
        self.assertEqual(params[2], "Alcazar Prime")
        self.assertEqual(params[3], EXISTING_ENTITY["description"])
        self.assertEqual(params[5], EXISTING_ENTITY["entity_type"])

    async def test_the_edit_lands_in_the_worlds_current_version(self):
        result = await self._call()

        upsert = next(
            q for q in result.cursor.queries if "INSERT INTO entities_blobs" in q[0]
        )
        self.assertEqual(upsert[1][1], 3)
        self.assertIn("ON CONFLICT (entity_id, version) DO UPDATE", upsert[0])

    async def test_no_new_world_version_is_created(self):
        result = await self._call()

        for query, _ in result.cursor.queries:
            self.assertNotIn("INSERT INTO versions", query)

    async def test_a_custom_type_can_be_set(self):
        result = await self._call(payload={"entity_type": "  Star Ship "})

        upsert = next(
            q for q in result.cursor.queries if "INSERT INTO entities_blobs" in q[0]
        )
        self.assertEqual(upsert[1][5], "star ship")

    async def test_an_invalid_field_is_rejected_before_writing(self):
        result = await self._call(payload={"name": "   "})

        self.assertEqual(result.response.status_code, 400)
        for query, _ in result.cursor.queries:
            self.assertNotIn("INSERT INTO entities_blobs", query)

    async def test_images_are_left_alone_when_not_mentioned(self):
        result = await self._call(payload={"name": "Alcazar Prime"})

        for query, _ in result.cursor.queries:
            self.assertNotIn("DELETE FROM entities_images", query)

    async def test_supplying_images_replaces_the_set_for_this_version(self):
        result = await self._call(
            payload={"images": ["http://example.com/a.png"]}
        )

        deletes = [q for q, _ in result.cursor.queries if "DELETE FROM entities_images" in q]
        inserts = [q for q, _ in result.cursor.queries if "INSERT INTO entities_images" in q]
        self.assertEqual(len(deletes), 1)
        self.assertEqual(len(inserts), 1)

    async def test_clearing_images_removes_them(self):
        result = await self._call(payload={"images": []})

        deletes = [q for q, _ in result.cursor.queries if "DELETE FROM entities_images" in q]
        inserts = [q for q, _ in result.cursor.queries if "INSERT INTO entities_images" in q]
        self.assertEqual(len(deletes), 1)
        self.assertEqual(inserts, [])

    async def test_a_missing_entity_is_404(self):
        result = await self._call(results=[ALLOWED, VERSION_3, None])

        self.assertEqual(result.response.status_code, 404)

    async def test_a_world_without_a_version_is_a_conflict(self):
        result = await self._call(results=[ALLOWED, None])

        self.assertEqual(result.response.status_code, 409)

    async def test_a_non_object_body_is_rejected(self):
        result = await self._call(payload=["nope"])

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_both_timestamps_are_refreshed(self):
        result = await self._call()

        queries = [q for q, _ in result.cursor.queries]
        self.assertTrue(any("UPDATE entities" in q for q in queries))
        self.assertTrue(any("UPDATE worlds" in q for q in queries))
        self.assertEqual(result.connection.commit_count, 1)


class ListEntityVersionsTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(
        self,
        world_id: str = "1",
        entity_id: str = "42",
        results: list[Any] | None = None,
    ) -> SimpleNamespace:
        cursor = FakeCursor(
            results
            if results is not None
            else [
                ALLOWED,
                [
                    {
                        "version": 45,
                        "version_number": 4,
                        "version_name": "v1.1",
                        "notes": "Updated citadel",
                        "edited_at": "2026-08-25T01:00:00Z",
                        "edited_by": 1,
                        "edited_by_username": "tester",
                        "snapshot_name": "Alcazar High",
                        "snapshot_description": "Updated",
                        "snapshot_tags": ["stone", "fort"],
                        "snapshot_entity_type": "location",
                        "is_active": True,
                    }
                ],
                [],  # images for version 45
                {"total_count": 10},
            ]
        )
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.list_entity_versions(
            FakeRequest(path_params={"world_id": world_id, "entity_id": entity_id})
        )

        return SimpleNamespace(
            response=response,
            cursor=cursor,
            connection=connection,
        )

    async def test_list_entity_versions_success(self):
        result = await self._call()
        self.assertEqual(result.response["total_world_versions"], 10)
        self.assertEqual(len(result.response["versions"]), 1)
        self.assertEqual(result.response["versions"][0]["version_number"], 4)
        self.assertEqual(result.response["versions"][0]["version_name"], "v1.1")

    async def test_list_entity_versions_forbidden(self):
        result = await self._call(results=[DENIED])
        self.assertEqual(result.response.status_code, 403)


class DeleteEntityTest(VersionServiceUnitMixin, unittest.IsolatedAsyncioTestCase):
    version_module = entities

    async def _call(self, results=None, world_id="1", entity_id="42", user_id=1):
        if results is None:
            results = [ALLOWED, VERSION_3, EXISTING_ENTITY, None]

        cursor = FakeCursor(results)
        connection = FakeConnection(cursor)
        entities.database.get_db = lambda: connection

        response = await entities.delete_entity(
            request=FakeRequest(
                user_id=user_id,
                path_params={"world_id": world_id, "entity_id": entity_id},
            )
        )
        return SimpleNamespace(
            response=response, cursor=cursor, connection=connection
        )

    async def test_delete_entity_success(self):
        result = await self._call()
        self.assertTrue(result.response["success"])
        self.assertEqual(result.connection.commit_count, 1)

        permission_query, permission_params = result.cursor.queries[0]
        self.assertIn("check_entity_access(%s, %s, 'delete')", permission_query)
        self.assertEqual(permission_params, (42, 1))

        insert = next(
            q for q in result.cursor.queries if "INSERT INTO entities_blobs" in q[0]
        )
        self.assertEqual(insert[1][0], 42)
        self.assertEqual(insert[1][1], 3)
        self.assertTrue(
            any(
                "INSERT INTO entities_relations_blobs" in query
                for query, _ in result.cursor.queries
            )
        )

    async def test_delete_entity_forbidden(self):
        result = await self._call(results=[DENIED])
        self.assertEqual(result.response.status_code, 403)

    async def test_delete_entity_not_found_when_already_inactive(self):
        inactive = {**EXISTING_ENTITY, "is_active": False}
        result = await self._call(results=[ALLOWED, VERSION_3, inactive])
        self.assertEqual(result.response.status_code, 404)

