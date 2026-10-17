import asyncio
from contextlib import contextmanager
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services import versions
from services.snapshots import image_hashes, replace_image_set


class Cursor:
    def __init__(self, rows=()):
        self.rows = list(rows)
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((" ".join(query.split()), params))

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchall(self):
        row = self.fetchone()
        return row if isinstance(row, list) else ([] if row is None else [row])

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


class Connection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.rollback_count = 0

    def cursor(self):
        return self._cursor

    def rollback(self):
        self.rollback_count += 1

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


def request(user=1, token='"7:4:2"'):
    return SimpleNamespace(state=SimpleNamespace(user_id=user), headers={"If-Match": token} if token else {})


def version(version_id=4, revision=2, approved=True, **extra):
    return {"version": version_id, "revision": revision, "is_approved": approved, **extra}


class VersionHelpersTest(unittest.TestCase):
    def test_context_handles_missing_and_builds_quoted_write_token(self):
        self.assertIsNone(versions.context(7, None))
        self.assertEqual(versions.context(7, version()), {
            "version": 4, "revision": 2, "is_approved": True, "write_token": '"7:4:2"',
        })

    def test_simple_version_queries_use_world_scope_and_expected_order(self):
        for operation, expected in ((versions.get_pending_version, "NOT is_approved"),
                                    (versions.get_latest_approved_version, "is_approved ORDER BY version DESC"),
                                    (versions.head, "ORDER BY version DESC")):
            with self.subTest(operation=operation.__name__):
                row = {"version": 3}
                cursor = Cursor([row])
                self.assertIs(operation(cursor, 9), row)
                query, params = cursor.queries[0]
                self.assertIn(expected, query)
                self.assertEqual(params, (9,))

    def test_lock_world_checks_missing_owner_edit_and_success_paths(self):
        with self.assertRaises(versions.VersionError) as missing:
            versions.lock_world(Cursor([None]), 7, 1)
        self.assertEqual((missing.exception.status, missing.exception.code), (404, "WORLD_NOT_FOUND"))

        cursor = Cursor([{"creator_id": 1}])
        with self.assertRaises(versions.VersionError) as owner:
            versions.lock_world(cursor, 7, 2, owner_only=True)
        self.assertEqual(owner.exception.code, "OWNER_REQUIRED")
        self.assertEqual(len(cursor.queries), 1)  # Rejects before querying membership.

        cursor = Cursor([{"creator_id": 1}, {"allowed": False}])
        with self.assertRaises(versions.VersionError) as denied:
            versions.lock_world(cursor, 7, None)
        self.assertEqual(denied.exception.code, "EDIT_FORBIDDEN")

        cursor = Cursor([{"creator_id": 1}, {"allowed": True}])
        self.assertEqual(versions.lock_world(cursor, 7, "1", owner_only=True), {"creator_id": 1})

    def test_version_error_decorator_maps_only_version_errors(self):
        @versions.version_errors
        async def raises_version():
            raise versions.VersionError(409, "VERSION_CHANGED", "Reload")

        response = asyncio.run(raises_version())
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.body, b'{"error":"Reload","code":"VERSION_CHANGED"}')

        @versions.version_errors
        async def raises_other():
            raise RuntimeError("unexpected")

        with self.assertRaisesRegex(RuntimeError, "unexpected"):
            asyncio.run(raises_other())

    def test_write_transaction_rolls_back_on_success_and_early_errors(self):
        rows = [{"creator_id": 1}, {"allowed": True}, version()]
        cursor = Cursor(rows)
        conn = Connection(cursor)
        with patch.object(versions.database, "get_db", return_value=conn):
            with versions.version_transaction(request(), 7) as yielded:
                self.assertIs(yielded, conn)
        self.assertEqual(conn.rollback_count, 1)

        for headers, head_row, expected in (({}, version(), "VERSION_REQUIRED"),
                                           ({"If-Match": '"7:3:1"'}, version(), "VERSION_CHANGED"),
                                           ({"If-Match": '"7:4:2"'}, None, "VERSION_CHANGED")):
            with self.subTest(expected=expected):
                cursor = Cursor([{"creator_id": 1}, {"allowed": True}, head_row])
                conn = Connection(cursor)
                with patch.object(versions.database, "get_db", return_value=conn):
                    with self.assertRaises(versions.VersionError) as caught:
                        with versions.version_transaction(request(token=headers.get("If-Match")), 7):
                            self.fail("Invalid transaction must not yield")
                self.assertEqual(caught.exception.code, expected)
                self.assertEqual(conn.rollback_count, 1)

    def test_pending_version_reuses_existing_or_creates_under_a_release(self):
        existing = Cursor([{"creator_id": 1}, {"allowed": True}, {"version": 8}])
        self.assertEqual(versions.get_or_create_pending_version(existing, 7, 1), 8)
        self.assertEqual(len(existing.queries), 3)

        no_release = Cursor([{"creator_id": 1}, {"allowed": True}, None, None])
        with self.assertRaises(versions.VersionError) as caught:
            versions.get_or_create_pending_version(no_release, 7, 1)
        self.assertEqual(caught.exception.code, "NO_RELEASE")

        create = Cursor([{"creator_id": 1}, {"allowed": True}, None, version(4), {"version": 5}])
        self.assertEqual(versions.get_or_create_pending_version(create, 7, 1), 5)
        insert, params = create.queries[-1]
        self.assertIn("INSERT INTO versions", insert)
        self.assertEqual(params[0], 7)
        self.assertTrue(params[1].startswith("__pending__"))
        self.assertEqual(params[2], 1)

    def test_target_edit_version_selects_pending_collaborator_release_or_none(self):
        pending = Cursor([{"creator_id": 1}, {"allowed": True}, {"version": 6}])
        self.assertEqual(versions.get_target_edit_version(pending, 7, 1), 6)

        owner = Cursor([{"creator_id": 1}, {"allowed": True}, None, version(4)])
        self.assertEqual(versions.get_target_edit_version(owner, 7, 1), 4)

        empty_owner = Cursor([{"creator_id": 1}, {"allowed": True}, None, None])
        self.assertIsNone(versions.get_target_edit_version(empty_owner, 7, 1))

        collaborator = Cursor([
            {"creator_id": 1}, {"allowed": True}, None,
            {"creator_id": 1}, {"allowed": True}, None, version(4), {"version": 5},
        ])
        self.assertEqual(versions.get_target_edit_version(collaborator, 7, 2), 5)

    def test_touch_version_updates_and_returns_context(self):
        cursor = Cursor([version(revision=3)])
        self.assertEqual(versions.touch_version(cursor, 7, 4, 2)["write_token"], '"7:4:3"')
        self.assertEqual(cursor.queries[0][1], (2, 7, 4))

    def test_parse_requested_version_accepts_defaults_pending_ids_and_names(self):
        for blank in (None, "", "  "):
            self.assertIsNone(versions.parse_requested_version(blank))
        self.assertEqual(versions.parse_requested_version(" PeNdInG "), "pending")
        self.assertEqual(versions.parse_requested_version(" 42 "), 42)
        self.assertEqual(versions.parse_requested_version("release-beta"), "release-beta")
        for invalid in ("0", "-1", "9223372036854775808"):
            with self.subTest(invalid=invalid), self.assertRaises(versions.VersionError):
                versions.parse_requested_version(invalid)

    def test_resolve_version_checks_access_and_selects_pending_release_number_or_name(self):
        denied = Cursor([{"can_view": False, "can_edit": False}])
        with self.assertRaises(versions.VersionError) as caught:
            versions.resolve_world_version(denied, 7, None, None)
        self.assertEqual(caught.exception.code, "VIEW_FORBIDDEN")

        for selector, editable, expected in (("pending", False, "DRAFT_FORBIDDEN"),):
            with self.subTest(selector=selector):
                cursor = Cursor([{"can_view": True, "can_edit": editable}])
                with self.assertRaises(versions.VersionError) as caught:
                    versions.resolve_world_version(cursor, 7, 3, selector)
                self.assertEqual(caught.exception.code, expected)

        pending = version(8, approved=False)
        cursor = Cursor([{"can_view": True, "can_edit": True}, pending])
        self.assertEqual(versions.resolve_world_version(cursor, 7, 2, "PENDING"), (8, None))

        explicit_missing = Cursor([{"can_view": True, "can_edit": True}, None])
        with self.assertRaises(versions.VersionError) as caught:
            versions.resolve_world_version(explicit_missing, 7, 2, "pending")
        self.assertEqual(caught.exception.code, "VERSION_NOT_FOUND")

        for for_edit, rows, expected, query_text in (
            (True, [{"can_view": True, "can_edit": True}, None, version(4)], (4, None), "is_approved"),
            (False, [{"can_view": True, "can_edit": True}, version(4)], (4, None), "is_approved"),
            (False, [{"can_view": True, "can_edit": True}, version(9)], (9, None), "version = %s"),
            (False, [{"can_view": True, "can_edit": True}, version(4)], (4, None), "version_name = %s"),
        ):
            selector = None if query_text == "is_approved" else (9 if query_text == "version = %s" else "named")
            cursor = Cursor(rows)
            self.assertEqual(versions.resolve_world_version(cursor, 7, 1, selector, for_edit), expected)
            if query_text != "is_approved":
                self.assertIn(query_text, cursor.queries[-1][0])

        inaccessible_draft = Cursor([{"can_view": True, "can_edit": False}, version(8, approved=False)])
        with self.assertRaises(versions.VersionError) as caught:
            versions.resolve_world_version(inaccessible_draft, 7, 3, "draft-name")
        self.assertEqual(caught.exception.code, "DRAFT_FORBIDDEN")

    def test_read_context_and_release_name_validation(self):
        cursor = Cursor([version(5, revision=1)])
        self.assertEqual(versions.read_context(cursor, 7, 5)["version"], 5)
        cursor = Cursor([None])
        self.assertIsNone(versions.read_context(cursor, 7, 5))

        self.assertEqual(versions.validate_release_name("  Release 2 "), "Release 2")
        for invalid in (None, 7, "", "   ", "__pending__reserved"):
            with self.subTest(invalid=invalid), self.assertRaises(versions.VersionError):
                versions.validate_release_name(invalid)

    def test_read_snapshot_sets_repeatable_read_before_yield(self):
        cursor = Cursor()
        conn = Connection(cursor)
        with patch.object(versions.database, "get_db", return_value=conn):
            with versions.read_snapshot() as yielded:
                self.assertIs(yielded, conn)
                self.assertIn("REPEATABLE READ", cursor.queries[0][0])


class SnapshotHelpersTest(unittest.TestCase):
    def test_image_hashes_reads_the_inherited_image_set(self):
        cursor = Cursor([[{"image_hash": "a"}, {"image_hash": "b"}]])
        self.assertEqual(image_hashes(cursor, 3, 7), ["a", "b"])
        self.assertEqual(cursor.queries[0][1], (3, 3, 7))

    def test_replace_image_set_deduplicates_hashes_and_preserves_empty_sets(self):
        for hashes, expected_inserts in ((["a", "a", "b"], 2), ([], 0)):
            with self.subTest(hashes=hashes):
                cursor = Cursor()
                replace_image_set(cursor, 3, 8, hashes)
                self.assertIn("ON CONFLICT DO NOTHING", cursor.queries[0][0])
                self.assertIn("DELETE FROM entities_images", cursor.queries[1][0])
                inserts = [query for query, _ in cursor.queries if "INSERT INTO entities_images" in query]
                self.assertEqual(len(inserts), expected_inserts)


if __name__ == "__main__":
    unittest.main()
