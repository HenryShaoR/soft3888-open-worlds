"""Isolate endpoint unit tests from the version service's SQL protocol.

The service itself (authorization, locking, preconditions, snapshot selection)
is covered by test_versions_service.py against a fake cursor. These stubs let
the existing queued-cursor endpoint tests keep testing payloads and content SQL.
"""
from contextlib import contextmanager
from unittest.mock import patch


class VersionServiceUnitMixin:
    def setUp(self):
        super().setUp()
        module = self.version_module

        @contextmanager
        def transaction(*args, **kwargs):
            with module.database.get_db() as conn:
                if kwargs.get("owner_only") and args:
                    owner = getattr(conn.cursor(), "world_creator", None)
                    if owner and owner["creator_id"] != args[0].state.user_id:
                        from services.versions import VersionError
                        raise VersionError(403, "OWNER_REQUIRED", "Only the world owner can perform this action")
                yield conn

        def target(cursor, world_id, user_id):
            cursor.execute("SELECT version FROM versions WHERE world_id = %s ORDER BY version DESC LIMIT 1;", (world_id,))
            row = cursor.fetchone()
            return row.get("version") if row else None

        def resolve(cursor, world_id, user_id, requested_version, **kwargs):
            if module.__name__.endswith("worlds"):
                return int(requested_version) if str(requested_version).isdigit() else 1, None
            return (requested_version, None) if requested_version is not None else (target(cursor, world_id, user_id), None)

        stubs = {
            "version_transaction": transaction, "read_snapshot": transaction,
            "touch_version": lambda cursor, world, version, user: {"version": version, "revision": 1},
            "read_context": lambda cursor, world, version: {"version": version, "revision": 0},
            "resolve_world_version": resolve,
        }
        if not module.__name__.endswith("worlds"):
            stubs["get_target_edit_version"] = target
        else:
            stubs["get_pending_version"] = lambda cursor, world: getattr(cursor, "pending_version", None)
            stubs["image_hashes"] = lambda *args: []
            stubs["get_target_edit_version"] = lambda *args: 1
        if hasattr(module, "ensure_unique_name"):
            stubs["ensure_unique_name"] = lambda *args: None
        for name, stub in stubs.items():
            if hasattr(module, name):
                patcher = patch.object(module, name, stub)
                patcher.start()
                self.addCleanup(patcher.stop)
