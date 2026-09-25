import datetime
import decimal
import importlib.util
import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

from fastapi import BackgroundTasks

import json

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import users, worlds, entities, notifications
    from utils import cache

http_cache_spec = importlib.util.spec_from_file_location(
    "http_cache_under_test", os.path.join(TESTS_DIR, "..", "utils", "http_cache.py")
)
http_cache = importlib.util.module_from_spec(http_cache_spec)
http_cache_spec.loader.exec_module(http_cache)


class PermissionHttpCacheTest(unittest.TestCase):
    def test_world_permissions_cannot_be_reused_without_checking_membership(self):
        self.assertEqual(http_cache.cache_control_for("GET", 200, "/worlds/42"), "no-store")

    def test_version_lists_keep_their_cache_policy(self):
        self.assertEqual(http_cache.cache_control_for("GET", 200, "/worlds/42/versions"), "private, max-age=60")


class FakeRequest:
    def __init__(
        self,
        user_id: int | None,
        is_guest: bool = False,
        method: str = "GET",
        payload: Any = None,
        path_params: dict | None = None,
        query_params: dict | None = None,
    ):
        self.method = method
        self.url = "http://testserver/"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, is_guest=is_guest)
        self.payload = payload
        self.path_params = path_params or {}
        self.query_params = query_params or {}

    async def body(self) -> bytes:
        return b"" if self.payload is None else json.dumps(self.payload).encode()

    async def json(self) -> Any:
        if self.payload is None:
            raise ValueError("no body")
        return self.payload


class FakeCursor:
    def __init__(self, user=None, returned_world=None, results=None):
        self.user = user
        self.returned_world = returned_world
        self.results = list(results) if results is not None else None
        self.queries: list[tuple[str, Any]] = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def execute(self, query: str, params: Any = None) -> None:
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self) -> dict | None:
        if self.results is not None:
            if not self.results:
                return None
            return self.results.pop(0)
        if self.returned_world is not None:
            return dict(self.returned_world)
        if self.user is not None:
            return dict(self.user)
        return None

    def fetchall(self) -> list:
        if self.results is not None:
            if not self.results:
                return []
            item = self.results.pop(0)
            return item if isinstance(item, list) else [item]
        return []


class FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.commit_count = 0

    def cursor(self):
        return self._cursor

    def commit(self):
        self.commit_count += 1

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class TestCacheUtilities(unittest.TestCase):
    def test_malformed_cached_values_fail_open(self):
        for value in ("{not json", b"\xff"):
            with self.subTest(value=value), patch.object(cache, "get_redis") as get_redis:
                get_redis.return_value.get.return_value = value
                self.assertIsNone(cache.get_cache("broken"))

    def test_string_responses_and_custom_serialized_objects_round_trip(self):
        class Label:
            def __str__(self):
                return "custom label"
        with patch.object(cache, "get_redis") as get_redis:
            client = get_redis.return_value
            cache.set_cache("key", {"label": Label()}, ttl=15)
            serialized = client.set.call_args.args[1]
            client.get.return_value = serialized
            self.assertEqual(cache.get_cache("key"), {"label": "custom label"})
            self.assertEqual(client.set.call_args.kwargs, {"ex": 15})

    def test_delete_without_keys_does_not_contact_redis(self):
        with patch.object(cache, "get_redis") as get_redis:
            self.assertEqual(cache.delete_cache(), 0)
        get_redis.assert_not_called()

    def test_pattern_deletion_supports_legacy_clients_and_empty_results(self):
        for keys in ([b"cache:world:1", "cache:world:2"], [], None):
            client = MagicMock(spec=["keys", "delete"])
            client.keys.return_value = keys
            client.delete.return_value = 2
            with self.subTest(keys=keys), patch.object(cache, "get_redis", return_value=client):
                self.assertEqual(cache.delete_cache_pattern("cache:world:*"), 2 if keys else 0)
            if keys:
                client.delete.assert_called_once_with("cache:world:1", "cache:world:2")
            else:
                client.delete.assert_not_called()

    def setUp(self):
        self._ctx = auth_dependency_fakes()
        self._ctx.__enter__()
        self.redis = cache.get_redis()
        self.redis.store.clear()
        self.redis.expiries.clear()
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_get_cache_miss_returns_none(self):
        self.assertIsNone(cache.get_cache("nonexistent:key"))

    def test_an_entry_lives_for_a_day(self):
        cache.set_cache("k", {"a": 1})

        self.assertEqual(self.redis.ttl("k"), cache.DEFAULT_CACHE_TTL)

    def test_a_hit_does_not_push_the_expiry_back(self):
        """Expiry follows age, not inactivity: reading an entry does not extend TTL."""
        cache.set_cache("k", {"a": 1})
        self.redis.advance(cache.DEFAULT_CACHE_TTL - 10)

        self.assertIsNotNone(cache.get_cache("k"))
        self.assertEqual(self.redis.ttl("k"), 10)

    def test_an_untouched_entry_falls_out(self):
        cache.set_cache("k", {"a": 1})
        self.redis.advance(cache.DEFAULT_CACHE_TTL + 1)

        self.assertIsNone(cache.get_cache("k"))

    def test_set_cache_and_get_cache_roundtrip(self):
        data = {
            "name": "Test Item",
            "count": 42,
            "tags": ["alpha", "beta"],
            "date": datetime.date(2026, 9, 4),
            "datetime": datetime.datetime(2026, 9, 4, 12, 0, 0),
            "price": decimal.Decimal("19.99"),
            "id": uuid.UUID("12345678-1234-5678-1234-567812345678"),
        }
        self.assertTrue(cache.set_cache("test:roundtrip", data, ttl=100))
        retrieved = cache.get_cache("test:roundtrip")
        self.assertIsNotNone(retrieved)
        self.assertEqual(retrieved["name"], "Test Item")
        self.assertEqual(retrieved["count"], 42)
        self.assertEqual(retrieved["tags"], ["alpha", "beta"])
        self.assertEqual(retrieved["date"], "2026-09-04")
        self.assertEqual(retrieved["price"], 19.99)
        self.assertEqual(retrieved["id"], "12345678-1234-5678-1234-567812345678")

    def test_delete_cache(self):
        cache.set_cache("key1", "val1")
        cache.set_cache("key2", "val2")
        self.assertEqual(cache.delete_cache("key1", "key2"), 2)
        self.assertIsNone(cache.get_cache("key1"))
        self.assertIsNone(cache.get_cache("key2"))

    def test_delete_cache_pattern(self):
        cache.set_cache("cache:world:10:v:latest:u:1", "data1")
        cache.set_cache("cache:world:10:v:latest:u:2", "data2")
        cache.set_cache("cache:world:20:v:latest:u:1", "data3")

        removed = cache.delete_cache_pattern("cache:world:10:*")
        self.assertEqual(removed, 2)
        self.assertIsNone(cache.get_cache("cache:world:10:v:latest:u:1"))
        self.assertIsNone(cache.get_cache("cache:world:10:v:latest:u:2"))
        self.assertIsNotNone(cache.get_cache("cache:world:20:v:latest:u:1"))

    def test_graceful_degradation_on_redis_error(self):
        broken_client = MagicMock()
        broken_client.get.side_effect = Exception("Redis connection refused")
        broken_client.set.side_effect = Exception("Redis connection refused")
        broken_client.delete.side_effect = Exception("Redis connection refused")
        broken_client.scan_iter.side_effect = Exception("Redis connection refused")

        with patch.object(cache, "get_redis", return_value=broken_client):
            self.assertIsNone(cache.get_cache("any:key"))
            self.assertFalse(cache.set_cache("any:key", "val"))
            self.assertEqual(cache.delete_cache("any:key"), 0)
            self.assertEqual(cache.delete_cache_pattern("any:*"), 0)


class TestUserCaching(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._ctx = auth_dependency_fakes()
        self._ctx.__enter__()
        self.redis = cache.get_redis()
        self.redis.store.clear()
        self.redis.expiries.clear()
        self.addAsyncCleanup(self._async_cleanup)

    async def _async_cleanup(self):
        self._ctx.__exit__(None, None, None)

    async def test_get_current_user_caches_response(self):
        user_row = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
            "phone": None,
            "dob": "1990-01-01",
            "first_name": "Alice",
            "last_name": "Smith",
            "is_active": True,
            "last_login_at": None,
            "created_at": "2026-08-01T00:00:00",
            "updated_at": "2026-08-01T00:00:00",
        }
        cursor = FakeCursor(user_row)
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1)

        # 1st request: Cache miss -> executes database query
        with patch.object(users.database, "get_db", return_value=conn):
            resp1 = await users.get_current_user(request=req)
        self.assertEqual(resp1["user"]["username"], "alice")
        self.assertEqual(len(cursor.queries), 1)

        # 2nd request: Cache hit -> should NOT query the database
        cursor.queries.clear()
        with patch.object(users.database, "get_db", return_value=conn):
            resp2 = await users.get_current_user(request=req)
        self.assertEqual(resp2["user"]["username"], "alice")
        self.assertEqual(len(cursor.queries), 0)

    async def test_update_current_user_invalidates_cache(self):
        user_row = {
            "user_id": 1,
            "username": "alice",
            "email": "alice@example.com",
            "phone": None,
            "dob": "1990-01-01",
            "first_name": "Alice",
            "last_name": "Smith",
            "is_active": True,
            "last_login_at": None,
            "created_at": "2026-08-01T00:00:00",
            "updated_at": "2026-08-01T00:00:00",
        }
        cursor = FakeCursor(user_row)
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1)

        # Prime cache
        with patch.object(users.database, "get_db", return_value=conn):
            await users.get_current_user(request=req)
        self.assertIsNotNone(cache.get_cache(cache.user_me_key(1)))

        # Update user
        updated_row = {**user_row, "first_name": "Alicia"}
        update_cursor = FakeCursor(user=updated_row)
        update_conn = FakeConnection(update_cursor)
        patch_req = FakeRequest(user_id=1, payload={"first_name": "Alicia"})

        with patch.object(users.database, "get_db", return_value=update_conn):
            patch_resp = await users.update_current_user(request=patch_req)
        self.assertTrue(patch_resp["updated"])

        # Cache should now be invalidated
        self.assertIsNone(cache.get_cache(cache.user_me_key(1)))


class TestWorldCaching(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._ctx = auth_dependency_fakes()
        self._ctx.__enter__()
        self.redis = cache.get_redis()
        self.redis.store.clear()
        self.redis.expiries.clear()
        self.addAsyncCleanup(self._async_cleanup)

    async def _async_cleanup(self):
        self._ctx.__exit__(None, None, None)

    async def test_get_world_caches_response(self):
        world_row = {
            "world_id": 42,
            "creator_id": 1,
            "views": 10,
            "created_at": "2026-08-21T01:00:00",
            "updated_at": "2026-08-21T01:00:00",
            "version": 1,
            "version_name": "v1.0",
            "version_notes": "Initial",
            "version_edited_at": "2026-08-21T01:00:00",
            "version_edited_by": 1,
            "name": "Narnia",
            "description": "Magic world",
            "genre": "Fantasy",
            "tags": ["Magic"],
            "image_hash": "hash1",
            "image_url": "https://example.com/img.jpg",
            "is_private": False,
            "creator_username": "alice",
            "likes": 5,
            "is_liked": False,
            "can_view": True,
        }
        cursor = FakeCursor(returned_world=world_row)
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        # First request: Cache miss -> executes queries and stores in cache
        with patch.object(worlds.database, "get_db", return_value=conn):
            resp1 = await worlds.get_world(request=req)
        self.assertEqual(resp1["world"]["name"], "Narnia")
        self.assertTrue(len(cursor.queries) > 0)

        # Cache key should now exist
        k = cache.world_key(42, None, 1)
        self.assertIsNotNone(cache.get_cache(k))

        # Second request: served from cache, so the world itself is not re-read.
        # The one remaining query is the authorisation re-check, which is
        # deliberately never cached.
        cursor.queries.clear()
        with patch.object(worlds.database, "get_db", return_value=conn):
            resp2 = await worlds.get_world(request=req)
        self.assertEqual(resp2["world"]["name"], "Narnia")
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("check_world_access", cursor.queries[0][0])

    async def test_a_cache_hit_still_checks_authorisation(self):
        """A viewer who has lost access must be refused at once, not when the
        entry expires: worlds turn private and collaborators get removed."""
        cache.set_cache(cache.world_key(42, None, 1), {"name": "Narnia"})

        cursor = FakeCursor(user=None, results=[{"can_view": False}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=conn):
            response = await worlds.get_world(request=req)

        self.assertEqual(response.status_code, 403)

    async def test_cached_world_refreshes_roles_after_promotion_and_demotion(self):
        for version in (None, "2"):
            for can_edit, expected_role in ((True, "collaborator"), (False, "viewer")):
                with self.subTest(version=version, role=expected_role):
                    cache.set_cache(cache.world_key(42, version, 2), {
                        "name": "Narnia", "creator_id": 1, "can_edit": not can_edit,
                        "can_delete": False, "user_role": "viewer" if can_edit else "collaborator",
                    })
                    cursor = FakeCursor(results=[{"can_view": True, "can_edit": can_edit}])
                    req = FakeRequest(user_id=2, path_params={"world_id": "42"},
                                      query_params={"version": version} if version else {})
                    with patch.object(worlds.database, "get_db", return_value=FakeConnection(cursor)):
                        response = await worlds.get_world(request=req)
                    self.assertEqual(response["world"]["can_edit"], can_edit)
                    self.assertEqual(response["world"]["user_role"], expected_role)
                    self.assertFalse(response["world"]["can_delete"])
                    self.assertEqual(len(cursor.queries), 1)
                    self.assertIn("check_world_access(%s, %s, 'edit') AS can_edit", cursor.queries[0][0])
                    self.assertEqual(cursor.queries[0][1], (42, 2, 42, 2))

    async def test_cached_world_preserves_owner_and_guest_permissions(self):
        for user_id, can_edit, role, can_delete in ((1, True, "owner", True),
                                                  (None, False, "guest", False)):
            with self.subTest(role=role):
                cache.set_cache(cache.world_key(42, None, user_id), {
                    "name": "Narnia", "creator_id": 1, "can_edit": not can_edit,
                    "can_delete": not can_delete, "user_role": "viewer",
                })
                cursor = FakeCursor(results=[{"can_view": True, "can_edit": can_edit}])
                with patch.object(worlds.database, "get_db", return_value=FakeConnection(cursor)):
                    response = await worlds.get_world(request=FakeRequest(
                        user_id=user_id, path_params={"world_id": "42"}))
                self.assertEqual(response["world"]["user_role"], role)
                self.assertEqual(response["world"]["can_edit"], can_edit)
                self.assertEqual(response["world"]["can_delete"], can_delete)

    def prime_access_caches(self):
        affected = [cache.world_key(42, version, user) for version in (None, 2) for user in (1, 2)]
        affected += [cache.entity_key(42, 99, version, 2) for version in (None, 2)]
        affected += [cache.user_me_key(2), cache.user_profile_key(2, 2)]
        unaffected = [cache.world_key(43, None, 2), cache.entity_key(43, 100, None, 2),
                      cache.user_me_key(1), "session:2"]
        for key in affected + unaffected:
            cache.set_cache(key, {"stale": True})
        return affected, unaffected

    async def test_accepting_each_role_invalidates_access_caches_only_after_commit(self):
        for role in ("collaborator", "viewer"):
            with self.subTest(role=role):
                affected, unaffected = self.prime_access_caches()
                cursor = FakeCursor(results=[{
                    "notification_id": 10, "type": "share_invite", "is_actioned": False,
                    "payload": {"world_id": 42, "role": role},
                }, {"world_id": 42}])
                conn = FakeConnection(cursor)
                def commit():
                    for key in affected:
                        self.assertIsNotNone(cache.get_cache(key))
                    conn.commit_count += 1
                conn.commit = commit
                with patch.object(notifications.database, "get_db", return_value=conn):
                    response = await notifications.accept_notification(request=FakeRequest(
                        user_id=2, path_params={"notification_id": "10"}))
                self.assertTrue(response["accepted"])
                self.assertEqual(conn.commit_count, 1)
                for key in affected:
                    self.assertIsNone(cache.get_cache(key), key)
                for key in unaffected:
                    self.assertIsNotNone(cache.get_cache(key), key)

    async def test_failed_accept_does_not_invalidate_access_caches(self):
        affected, _ = self.prime_access_caches()
        cursor = FakeCursor(results=[{
            "notification_id": 10, "type": "share_invite", "is_actioned": False,
            "payload": {"world_id": 42, "role": "collaborator"},
        }, {"world_id": 42}])
        conn = FakeConnection(cursor)
        with patch.object(notifications.database, "get_db", return_value=conn), \
                patch.object(conn, "commit", side_effect=RuntimeError("Commit failed")):
            with self.assertRaises(RuntimeError):
                await notifications.accept_notification(request=FakeRequest(
                    user_id=2, path_params={"notification_id": "10"}))
        for key in affected:
            self.assertIsNotNone(cache.get_cache(key), key)

    async def test_rejected_accept_does_not_invalidate_access_caches(self):
        affected, _ = self.prime_access_caches()
        cursor = FakeCursor(results=[{"is_actioned": True}])
        conn = FakeConnection(cursor)
        with patch.object(notifications.database, "get_db", return_value=conn):
            response = await notifications.accept_notification(request=FakeRequest(
                user_id=2, path_params={"notification_id": "10"}))
        self.assertEqual(response.status_code, 409)
        self.assertEqual(conn.commit_count, 0)
        for key in affected:
            self.assertIsNotNone(cache.get_cache(key), key)

    async def test_revoking_access_invalidates_world_entity_and_user_caches(self):
        affected, unaffected = self.prime_access_caches()
        cursor = FakeCursor(results=[
            {"creator_id": 1, "world_name": "Narnia"}, {"username": "owner"},
            {"user_id": 2, "username": "collaborator", "email": None},
            {"exists": True}, None,
        ])
        conn = FakeConnection(cursor)
        def commit():
            for key in affected:
                self.assertIsNotNone(cache.get_cache(key))
            conn.commit_count += 1
        conn.commit = commit
        with patch.object(worlds.database, "get_db", return_value=conn):
            response = await worlds.revoke_world_access(request=FakeRequest(
                user_id=1, path_params={"world_id": "42", "target_user_id": "2"}),
                background_tasks=BackgroundTasks())
        self.assertTrue(response["revoked"])
        self.assertEqual(conn.commit_count, 1)
        for key in affected:
            self.assertIsNone(cache.get_cache(key), key)
        for key in unaffected:
            self.assertIsNotNone(cache.get_cache(key), key)

    async def test_like_world_invalidates_world_cache(self):
        # Set dummy world cache
        k = cache.world_key(42, None, 1)
        cache.set_cache(k, {"name": "Narnia"})
        self.assertIsNotNone(cache.get_cache(k))

        cursor = FakeCursor(
            user=None,
            results=[
                {"can_view": True},
                None,  # not already liked
                {"count": 6},
            ],
        )
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42"})

        with patch.object(worlds.database, "get_db", return_value=conn):
            await worlds.toggle_like_world(request=req)

        # Cache should be invalidated
        self.assertIsNone(cache.get_cache(k))


class TestEntityCaching(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._ctx = auth_dependency_fakes()
        self._ctx.__enter__()
        self.redis = cache.get_redis()
        self.redis.store.clear()
        self.redis.expiries.clear()
        self.addAsyncCleanup(self._async_cleanup)

    async def _async_cleanup(self):
        self._ctx.__exit__(None, None, None)

    async def test_get_entity_caches_response(self):
        entity_row = {
            "entity_id": 99,
            "world_id": 42,
            "name": "Excalibur",
            "description": "Sword",
            "tags": ["weapon"],
            "entity_type": "item",
            "is_active": True,
            "blob_version": 1,
            "creator_id": 1,
            "creator_username": "alice",
            "created_at": "2026-08-21T01:00:00",
            "updated_at": "2026-08-21T01:00:00",
        }
        cursor = FakeCursor(
            user=None,
            results=[
                {"allowed": True},  # check_entity_access 'view'
                {"version": 1},      # latest_world_version
                entity_row,         # load_entity
                [],                 # entity_images
                {"allowed": True},  # check_entity_access 'delete'
                {"allowed": True, "can_delete": True},  # fresh permissions on cache hit
            ],
        )
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42", "entity_id": "99"})

        # First request: Cache miss -> queries DB
        with patch.object(entities.database, "get_db", return_value=conn):
            resp1 = await entities.get_entity(request=req)
        self.assertEqual(resp1["entity"]["name"], "Excalibur")
        self.assertTrue(len(cursor.queries) > 0)

        # Check cache is set
        k = cache.entity_key(42, 99, None, 1)
        self.assertIsNotNone(cache.get_cache(k))

        # Second request: served from cache, so the entity itself is not
        # re-read. The one remaining query is the authorisation re-check, which
        # is deliberately never cached.
        cursor.queries.clear()
        with patch.object(entities.database, "get_db", return_value=conn):
            resp2 = await entities.get_entity(request=req)
        self.assertEqual(resp2["entity"]["name"], "Excalibur")
        self.assertEqual(resp2["can_delete"], resp1["can_delete"])
        self.assertEqual(len(cursor.queries), 1)
        self.assertIn("check_entity_access", cursor.queries[0][0])

    async def test_a_cached_entity_still_checks_authorisation(self):
        cache.set_cache(cache.entity_key(42, 99, None, 1), {"entity": {"name": "Excalibur"}})

        cursor = FakeCursor(user=None, results=[{"allowed": False}])
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42", "entity_id": "99"})

        with patch.object(entities.database, "get_db", return_value=conn):
            response = await entities.get_entity(request=req)

        self.assertEqual(response.status_code, 403)

    async def test_cached_entity_refreshes_delete_permission_and_preserves_history_restriction(self):
        for version in (None, "2"):
            for can_delete in (True, False):
                with self.subTest(version=version, can_delete=can_delete):
                    cache.set_cache(cache.entity_key(42, 99, version, 2), {
                        "entity": {"name": "Excalibur", "is_active": True, "images": []},
                        "can_delete": not can_delete,
                    })
                    cursor = FakeCursor(results=[{"allowed": True, "can_delete": can_delete}])
                    req = FakeRequest(user_id=2, path_params={"world_id": "42", "entity_id": "99"},
                                      query_params={"version": version} if version else {})
                    with patch.object(entities.database, "get_db", return_value=FakeConnection(cursor)):
                        response = await entities.get_entity(request=req)
                    self.assertEqual(response["can_delete"], can_delete if version is None else False)
                    self.assertIn("check_entity_access(%s, %s, 'delete') AS can_delete", cursor.queries[0][0])

    async def test_delete_entity_invalidates_cache(self):
        # Populate entity and world cache
        e_key = cache.entity_key(42, 99, None, 1)
        w_key = cache.world_key(42, None, 1)
        cache.set_cache(e_key, {"name": "Excalibur"})
        cache.set_cache(w_key, {"name": "Camelot"})

        entity_row = {
            "name": "Excalibur",
            "description": "Sword",
            "tags": ["weapon"],
            "entity_type": "item",
            "glyph_shape": None,
            "glyph_color": None,
            "is_active": True,
            "version": 1,
        }
        cursor = FakeCursor(
            user=None,
            results=[
                {"allowed": True},  # check_entity_access 'delete'
                {"version": 1},      # latest_world_version
                entity_row,         # load_entity
                [],                 # entity_images
            ],
        )
        conn = FakeConnection(cursor)
        req = FakeRequest(user_id=1, path_params={"world_id": "42", "entity_id": "99"})

        with patch.object(entities.database, "get_db", return_value=conn):
            await entities.delete_entity(request=req)

        # Both entity and world caches should be invalidated
        self.assertIsNone(cache.get_cache(e_key))
        self.assertIsNone(cache.get_cache(w_key))


if __name__ == "__main__":
    unittest.main()
