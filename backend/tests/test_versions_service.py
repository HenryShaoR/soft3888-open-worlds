"""Unit coverage for the linear world-history state machine.

The version service owns write-token preconditions, world locking, draft
creation and release selection. These tests drive it with a queued fake cursor,
so no PostgreSQL instance is required. Endpoint payload validation and
permission guards stay covered by test_version_approval.py and test_revert.py.
"""
import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from util import auth_dependency_fakes

with auth_dependency_fakes():
    from services import versions


class FakeCursor:
    def __init__(self, results=()):
        self.results = list(results)
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((" ".join(str(query).split()), params))

    def fetchone(self):
        return self.results.pop(0) if self.results else None

    def fetchall(self):
        return self.results.pop(0) if self.results else []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class FakeConnection:
    def __init__(self, cursor=None):
        self.cursor_instance = cursor or FakeCursor()
        self.commits = 0
        self.rollbacks = 0

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


def request(token=None, user_id=1):
    return SimpleNamespace(
        state=SimpleNamespace(user_id=user_id),
        headers={} if token is None else {"If-Match": token},
    )


def version_row(version=3, revision=2, is_approved=True):
    return {"version": version, "revision": revision, "is_approved": is_approved}


def access(can_view=True, can_edit=True):
    return {"can_view": can_view, "can_edit": can_edit}


class WriteTokenTest(unittest.TestCase):
    def test_no_row_means_no_context(self):
        self.assertIsNone(versions.context(7, None))

    def test_write_token_binds_world_version_and_revision(self):
        context = versions.context(7, version_row(version=3, revision=2, is_approved=False))
        self.assertEqual(context, {"version": 3, "revision": 2, "is_approved": False, "write_token": '"7:3:2"'})

    def test_release_names_are_trimmed_and_guarded(self):
        self.assertEqual(versions.validate_release_name("  v2  "), "v2")
        for invalid in ("", "   ", None, 7, ["v2"], "__pending__abc", "__pending__"):
            with self.subTest(invalid=invalid):
                with self.assertRaises(versions.VersionError) as raised:
                    versions.validate_release_name(invalid)
                self.assertEqual((raised.exception.status, raised.exception.code), (400, "INVALID_NAME"))

    def test_requested_versions_are_parsed_by_kind(self):
        for blank in (None, "", "   "):
            self.assertIsNone(versions.parse_requested_version(blank))
        for pending in ("pending", "PENDING", " pending "):
            self.assertEqual(versions.parse_requested_version(pending), "pending")
        self.assertEqual(versions.parse_requested_version("12"), 12)
        self.assertEqual(versions.parse_requested_version(12), 12)
        self.assertEqual(versions.parse_requested_version("v2"), "v2")
        for invalid in ("0", "-1", str(2**63), 2**63):
            with self.subTest(invalid=invalid):
                with self.assertRaises(versions.VersionError) as raised:
                    versions.parse_requested_version(invalid)
                self.assertEqual((raised.exception.status, raised.exception.code), (400, "INVALID_VERSION"))


class LockWorldTest(unittest.TestCase):
    def lock(self, results, user_id=1, owner_only=False):
        cursor = FakeCursor(results)
        return versions.lock_world(cursor, 5, user_id, owner_only), cursor

    def test_missing_world_is_404(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.lock([None])
        self.assertEqual((raised.exception.status, raised.exception.code), (404, "WORLD_NOT_FOUND"))

    def test_owner_only_rejects_before_checking_edit_access(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.lock([{"creator_id": 2}], user_id=1, owner_only=True)
        self.assertEqual((raised.exception.status, raised.exception.code), (403, "OWNER_REQUIRED"))

    def test_edit_access_is_checked_after_the_row_lock(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": False}])
        with self.assertRaises(versions.VersionError) as raised:
            versions.lock_world(cursor, 5, 2)
        self.assertEqual((raised.exception.status, raised.exception.code), (403, "EDIT_FORBIDDEN"))
        self.assertIn("FOR UPDATE", cursor.queries[0][0])
        self.assertEqual(cursor.queries[1][1], (5, 2))

    def test_allowed_edit_returns_the_world(self):
        world, cursor = self.lock([{"creator_id": 1}, {"allowed": True}], user_id=1)
        self.assertEqual(world, {"creator_id": 1})
        self.assertEqual(len(cursor.queries), 2)


class VersionTransactionTest(unittest.TestCase):
    def enter(self, results, token=None, user_id=1):
        conn = FakeConnection(FakeCursor(results))
        stack = patch.object(versions.database, "get_db", return_value=conn)
        stack.start()
        self.addCleanup(stack.stop)
        return versions.version_transaction(request(token, user_id), 5), conn

    def test_missing_precondition_is_428_and_rolls_back(self):
        transaction, conn = self.enter([{"creator_id": 1}, {"allowed": True}, version_row()])
        with self.assertRaises(versions.VersionError) as raised:
            with transaction:
                pass
        self.assertEqual((raised.exception.status, raised.exception.code), (428, "VERSION_REQUIRED"))
        self.assertEqual((conn.commits, conn.rollbacks), (0, 1))

    def test_stale_token_is_409(self):
        transaction, conn = self.enter([{"creator_id": 1}, {"allowed": True}, version_row()], token='"5:3:1"')
        with self.assertRaises(versions.VersionError) as raised:
            with transaction:
                pass
        self.assertEqual((raised.exception.status, raised.exception.code), (409, "VERSION_CHANGED"))
        self.assertEqual((conn.commits, conn.rollbacks), (0, 1))

    def test_world_without_versions_must_be_reloaded(self):
        transaction, _ = self.enter([{"creator_id": 1}, {"allowed": True}, None], token='"5:3:2"')
        with self.assertRaises(versions.VersionError) as raised:
            with transaction:
                pass
        self.assertEqual(raised.exception.code, "VERSION_CHANGED")

    def test_matching_token_yields_the_connection_and_never_commits(self):
        transaction, conn = self.enter([{"creator_id": 1}, {"allowed": True}, version_row()], token='"5:3:2"')
        with transaction as yielded:
            self.assertIs(yielded, conn)
        self.assertEqual((conn.commits, conn.rollbacks), (0, 1))

    def test_owner_only_transaction_blocks_collaborators(self):
        transaction, _ = self.enter([{"creator_id": 1}], user_id=2)
        with self.assertRaises(versions.VersionError) as raised:
            with versions.version_transaction(request('"5:3:2"', 2), 5, owner_only=True):
                pass
        self.assertEqual(raised.exception.code, "OWNER_REQUIRED")


class PendingVersionTest(unittest.TestCase):
    def test_an_existing_pending_version_is_reused(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": True}, version_row(version=9, is_approved=False)])
        self.assertEqual(versions.get_or_create_pending_version(cursor, 5, 1), 9)
        self.assertFalse(any("INSERT INTO versions" in query for query, _ in cursor.queries))

    def test_a_new_pending_version_is_branched_from_the_latest_release(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": True}, None, version_row(version=3), version_row(version=10)])
        self.assertEqual(versions.get_or_create_pending_version(cursor, 5, 2), 10)
        insert_sql, params = cursor.queries[-1]
        self.assertIn("INSERT INTO versions", insert_sql)
        self.assertIn("FALSE", insert_sql)
        self.assertEqual((params[0], params[2]), (5, 2))
        self.assertTrue(params[1].startswith("__pending__"))

    def test_editing_requires_a_release(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": True}, None, None])
        with self.assertRaises(versions.VersionError) as raised:
            versions.get_or_create_pending_version(cursor, 5, 1)
        self.assertEqual((raised.exception.status, raised.exception.code), (409, "NO_RELEASE"))


class TargetEditVersionTest(unittest.TestCase):
    def test_a_pending_version_always_wins(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": True}, version_row(version=9, is_approved=False)])
        self.assertEqual(versions.get_target_edit_version(cursor, 5, 1), 9)

    def test_the_owner_edits_the_released_head_in_place(self):
        cursor = FakeCursor([{"creator_id": 1}, {"allowed": True}, None, version_row(version=4)])
        self.assertEqual(versions.get_target_edit_version(cursor, 5, 1), 4)
        self.assertFalse(any("INSERT INTO versions" in query for query, _ in cursor.queries))

    def test_a_collaborator_without_a_draft_gets_one(self):
        cursor = FakeCursor([
            {"creator_id": 1}, {"allowed": True}, None,
            {"creator_id": 1}, {"allowed": True}, None, version_row(version=3), version_row(version=11),
        ])
        self.assertEqual(versions.get_target_edit_version(cursor, 5, 2), 11)
        self.assertTrue(any("INSERT INTO versions" in query for query, _ in cursor.queries))


class TouchVersionTest(unittest.TestCase):
    def test_touch_bumps_the_revision_and_reports_a_new_token(self):
        cursor = FakeCursor([version_row(version=5, revision=3, is_approved=False)])
        context = versions.touch_version(cursor, 5, 5, 2)
        query, params = cursor.queries[0]
        self.assertIn("revision = revision + 1", query)
        self.assertIn("edited_by = %s", query)
        self.assertEqual(params, (2, 5, 5))
        self.assertEqual(context["write_token"], '"5:5:3"')

    def test_touch_of_a_missing_version_has_no_context(self):
        self.assertIsNone(versions.touch_version(FakeCursor([None]), 5, 5, 1))

    def test_read_context_returns_the_requested_version(self):
        context = versions.read_context(FakeCursor([version_row(version=4, revision=1)]), 5, 4)
        self.assertEqual(context["write_token"], '"5:4:1"')
        self.assertIsNone(versions.read_context(FakeCursor([None]), 5, 4))


class VersionErrorsTest(unittest.IsolatedAsyncioTestCase):
    async def test_version_errors_become_coded_responses(self):
        @versions.version_errors
        async def failing():
            raise versions.VersionError(409, "PENDING_EXISTS", "A draft is already open")

        response = await failing()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(json.loads(response.body), {"error": "A draft is already open", "code": "PENDING_EXISTS"})

    async def test_successful_results_pass_through(self):
        @versions.version_errors
        async def succeeding():
            return {"ok": True}

        self.assertEqual(await succeeding(), {"ok": True})


class ResolveWorldVersionTest(unittest.TestCase):
    def resolve(self, results, requested=None, user_id=1, for_edit=False):
        cursor = FakeCursor(results)
        return versions.resolve_world_version(cursor, 5, user_id, requested, for_edit=for_edit), cursor

    def test_viewers_without_access_are_forbidden(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.resolve([access(can_view=False, can_edit=False)])
        self.assertEqual((raised.exception.status, raised.exception.code), (403, "VIEW_FORBIDDEN"))

    def test_pending_reads_require_edit_access(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.resolve([access(can_view=True, can_edit=False)], requested="pending")
        self.assertEqual(raised.exception.code, "DRAFT_FORBIDDEN")

    def test_explicit_pending_read_returns_the_draft(self):
        (version, context), cursor = self.resolve(
            [access(), version_row(version=9, is_approved=False)], requested="pending",
        )
        self.assertEqual((version, context), (9, None))
        self.assertIn("NOT is_approved", cursor.queries[1][0])

    def test_an_explicit_pending_read_never_falls_back(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.resolve([access(), None], requested="pending")
        self.assertEqual((raised.exception.status, raised.exception.code), (404, "VERSION_NOT_FOUND"))

    def test_edit_reads_fall_back_to_the_release_when_no_draft_exists(self):
        (version, _), _ = self.resolve([access(), None, version_row(version=3)], for_edit=True)
        self.assertEqual(version, 3)

    def test_default_reads_the_latest_approved_release(self):
        (version, _), cursor = self.resolve([access(), version_row(version=3)])
        self.assertEqual(version, 3)
        self.assertIn("is_approved ORDER BY version DESC LIMIT 1", cursor.queries[1][0])

    def test_numeric_and_named_selection_use_the_matching_column(self):
        (version, _), cursor = self.resolve([access(), version_row(version=4)], requested=4)
        self.assertEqual(version, 4)
        self.assertIn("version = %s", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], (5, 4))

        (version, _), cursor = self.resolve([access(), version_row(version=2)], requested="v2")
        self.assertEqual(version, 2)
        self.assertIn("version_name = %s", cursor.queries[1][0])
        self.assertEqual(cursor.queries[1][1], (5, "v2"))

    def test_an_unapproved_version_needs_edit_access(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.resolve([access(can_view=True, can_edit=False), version_row(version=2, is_approved=False)], requested="v2")
        self.assertEqual(raised.exception.code, "DRAFT_FORBIDDEN")

    def test_editing_a_world_without_a_release_is_404(self):
        with self.assertRaises(versions.VersionError) as raised:
            self.resolve([access(), None, None], for_edit=True)
        self.assertEqual(raised.exception.code, "VERSION_NOT_FOUND")


class ReadSnapshotTest(unittest.TestCase):
    def test_snapshots_use_repeatable_read(self):
        conn = FakeConnection()
        with patch.object(versions.database, "get_db", return_value=conn):
            with versions.read_snapshot() as yielded:
                self.assertIs(yielded, conn)
        self.assertIn("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;", conn.cursor_instance.queries[0][0])


if __name__ == "__main__":
    unittest.main()
