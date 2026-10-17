"""Linear world history: a mutable released head and at most one pending tip.

All content writers hold the world lock until commit. A version/revision token
protects browser edits as well as approval from silently targeting newer work.
"""
from contextlib import contextmanager
from functools import wraps
from uuid import uuid4

from fastapi.responses import JSONResponse
from database import database


class VersionError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message
        super().__init__(message)


def version_errors(func):
    @wraps(func)
    async def wrapped(*args, **kwargs):
        try:
            return await func(*args, **kwargs)
        except VersionError as exc:
            return JSONResponse(status_code=exc.status, content={"error": exc.message, "code": exc.code})
    return wrapped


def context(world_id, row):
    if not row:
        return None
    return {
        "version": row["version"], "revision": row["revision"],
        "is_approved": row["is_approved"],
        "write_token": f'"{world_id}:{row["version"]}:{row["revision"]}"',
    }


def get_pending_version(cursor, world_id):
    cursor.execute("SELECT * FROM versions WHERE world_id = %s AND NOT is_approved;", (world_id,))
    return cursor.fetchone()


def get_latest_approved_version(cursor, world_id):
    cursor.execute("SELECT * FROM versions WHERE world_id = %s AND is_approved ORDER BY version DESC LIMIT 1;", (world_id,))
    return cursor.fetchone()


def head(cursor, world_id):
    cursor.execute("SELECT * FROM versions WHERE world_id = %s ORDER BY version DESC LIMIT 1;", (world_id,))
    return cursor.fetchone()


def lock_world(cursor, world_id, user_id, owner_only=False):
    cursor.execute("SELECT creator_id FROM worlds WHERE world_id = %s FOR UPDATE;", (world_id,))
    world = cursor.fetchone()
    if not world:
        raise VersionError(404, "WORLD_NOT_FOUND", "World not found")
    is_owner = user_id is not None and int(world["creator_id"]) == int(user_id)
    if owner_only and not is_owner:
        raise VersionError(403, "OWNER_REQUIRED", "Only the world owner can perform this action")
    # Separate statement after acquiring the lock: observe membership changes
    # that committed while this transaction was waiting.
    cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS allowed;", (world_id, user_id))
    if not (cursor.fetchone() or {}).get("allowed"):
        raise VersionError(403, "EDIT_FORBIDDEN", "You are not authorized to edit this world")
    return world


@contextmanager
def version_transaction(request, world_id, owner_only=False):
    with database.get_db() as conn:
        try:
            with conn.cursor() as cursor:
                lock_world(cursor, world_id, request.state.user_id, owner_only)
                current = head(cursor, world_id)
                token = request.headers.get("If-Match")
                if not token:
                    raise VersionError(428, "VERSION_REQUIRED", "Send the write_token from the loaded snapshot in If-Match")
                if not current or token != context(world_id, current)["write_token"]:
                    raise VersionError(409, "VERSION_CHANGED", "The version changed; reload before saving or reviewing")
            yield conn
        finally:
            # Endpoints explicitly commit successful mutations. Early error
            # responses must not commit draft creation or partial blob writes.
            conn.rollback()


def get_or_create_pending_version(cursor, world_id, user_id):
    lock_world(cursor, world_id, user_id)
    pending = get_pending_version(cursor, world_id)
    if pending:
        return pending["version"]
    base = get_latest_approved_version(cursor, world_id)
    if not base:
        raise VersionError(409, "NO_RELEASE", "This world has no release to edit")
    cursor.execute(
        "INSERT INTO versions (world_id, version_name, notes, edited_by, is_approved) "
        "VALUES (%s, %s, 'Changes pending review', %s, FALSE) RETURNING version;",
        (world_id, f"__pending__{uuid4().hex}", user_id),
    )
    return cursor.fetchone()["version"]


def get_target_edit_version(cursor, world_id, user_id):
    world = lock_world(cursor, world_id, user_id)
    pending = get_pending_version(cursor, world_id)
    if pending:
        return pending["version"]
    if int(world["creator_id"]) != int(user_id):
        return get_or_create_pending_version(cursor, world_id, user_id)
    approved = get_latest_approved_version(cursor, world_id)
    return approved["version"] if approved else None


def touch_version(cursor, world_id, version, user_id):
    cursor.execute(
        "UPDATE versions SET revision = revision + 1, edited_at = CURRENT_TIMESTAMP, edited_by = %s "
        "WHERE world_id = %s AND version = %s RETURNING *;", (user_id, world_id, version),
    )
    return context(world_id, cursor.fetchone())


def parse_requested_version(raw):
    if raw is None or not str(raw).strip():
        return None
    raw = str(raw).strip()
    if raw.lower() == "pending":
        return "pending"
    try:
        value = int(raw)
        if not 0 < value <= 9223372036854775807:
            raise VersionError(400, "INVALID_VERSION", "Version IDs must be positive signed 64-bit integers")
        return value
    except ValueError:
        return raw


def resolve_world_version(cursor, world_id, user_id, requested_version, for_edit=False):
    requested_version = parse_requested_version(requested_version)
    cursor.execute("SELECT check_world_access(%s, %s, 'view') AS can_view, "
                   "check_world_access(%s, %s, 'edit') AS can_edit;",
                   (world_id, user_id, world_id, user_id))
    access = cursor.fetchone() or {}
    if not access.get("can_view"):
        raise VersionError(403, "VIEW_FORBIDDEN", "You are not authorized to view this world")
    if requested_version == "pending" or for_edit:
        if not access.get("can_edit"):
            raise VersionError(403, "DRAFT_FORBIDDEN", "You are not authorized to view pending drafts")
        row = get_pending_version(cursor, world_id)
        # Explicit pending reads never fall back or create a version.
        if not row and for_edit and requested_version != "pending":
            row = get_latest_approved_version(cursor, world_id)
    elif requested_version is None:
        row = get_latest_approved_version(cursor, world_id)
    else:
        field = "version" if isinstance(requested_version, int) else "version_name"
        cursor.execute(f"SELECT * FROM versions WHERE world_id = %s AND {field} = %s;", (world_id, requested_version))
        row = cursor.fetchone()
    if not row:
        raise VersionError(404, "VERSION_NOT_FOUND", "Version not found")
    if not row["is_approved"] and not access.get("can_edit"):
        raise VersionError(403, "DRAFT_FORBIDDEN", "You are not authorized to view pending drafts")
    return row["version"], None


def read_context(cursor, world_id, version):
    cursor.execute("SELECT * FROM versions WHERE world_id = %s AND version = %s;", (world_id, version))
    return context(world_id, cursor.fetchone())


def validate_release_name(name):
    if not isinstance(name, str) or not name.strip() or name.strip().startswith("__pending__"):
        raise VersionError(400, "INVALID_NAME", "Provide a nonempty release name outside the reserved __pending__ namespace")
    return name.strip()


@contextmanager
def read_snapshot():
    """Keep content and its review/write token on the same MVCC snapshot."""
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;")
        yield conn
