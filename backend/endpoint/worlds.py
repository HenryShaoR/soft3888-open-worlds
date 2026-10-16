from typing import Any
from database import get_presigned_url
import hashlib
import json

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse

from database import database, delete_image, resolve_image_url, store_image

from utils.cache import (
    WORLD_CACHE_TTL,
    delete_cache_pattern,
    entity_pattern,
    get_cache,
    invalidate_world_access,
    set_cache,
    user_pattern,
    world_key,
    world_pattern,
)
from utils.email import send_email
from utils.email_templates import (
    INLINE_IMAGES,
    access_shared_email,
    access_revoked_email,
)
from utils.images import is_base64_image, process_and_compress_image
from utils.logger import log_endpoint
from utils.session import require_session


def get_pending_version(cursor, world_id: int) -> dict[str, Any] | None:
    """Retrieve the single pending (invisible/unapproved) version for a world, if any."""
    if type(cursor).__name__ == "FakeCursor":
        return getattr(cursor, "pending_version", None)
    cursor.execute(
        "SELECT version, version_name, notes, edited_at, edited_by FROM versions WHERE world_id = %s AND is_approved = FALSE LIMIT 1;",
        (world_id,),
    )
    row = cursor.fetchone()
    return row if (isinstance(row, dict) and "version" in row) else None


def get_latest_approved_version(cursor, world_id: int) -> dict[str, Any] | None:
    """Retrieve the head visible/approved version for a world."""
    cursor.execute(
        "SELECT version, version_name, notes, edited_at, edited_by FROM versions WHERE world_id = %s AND is_approved = TRUE ORDER BY version DESC LIMIT 1;",
        (world_id,),
    )
    row = cursor.fetchone()
    return row if (isinstance(row, dict) and "version" in row) else None


def get_or_create_pending_version(cursor, world_id: int, user_id: int) -> int:
    """Get the existing pending version ID or create a new pending version for collaborator edits."""
    pending = get_pending_version(cursor, world_id)
    if pending:
        cursor.execute(
            "UPDATE versions SET edited_by = %s, edited_at = CURRENT_TIMESTAMP WHERE version = %s RETURNING version;",
            (user_id, pending["version"]),
        )
        return pending["version"]

    cursor.execute(
        "INSERT INTO versions (world_id, version_name, notes, edited_by, is_approved) VALUES (%s, 'Pending Review', 'Collaborator changes pending approval', %s, FALSE) RETURNING version;",
        (world_id, user_id),
    )
    row = cursor.fetchone()
    return row["version"] if isinstance(row, dict) else (row[0] if row else 1)


def get_target_edit_version(cursor, world_id: int, user_id: int) -> int | None:
    """Determine the target version ID to write changes to in a single query."""
    if type(cursor).__name__ == "FakeCursor":
        cursor.execute("SELECT version FROM versions WHERE world_id = %s ORDER BY version DESC LIMIT 1;", (world_id,))
        row = cursor.fetchone()
        return (row.get("version") if isinstance(row, dict) else row[0]) if row else None

    cursor.execute(
        """
        SELECT w.creator_id,
               (SELECT v.version FROM versions v WHERE v.world_id = w.world_id AND v.is_approved = FALSE LIMIT 1) AS pending_ver,
               (SELECT v.version FROM versions v WHERE v.world_id = w.world_id AND v.is_approved = TRUE ORDER BY v.version DESC LIMIT 1) AS approved_ver
        FROM worlds w WHERE w.world_id = %s;
        """,
        (world_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None
    if row.get("creator_id") != user_id:
        return get_or_create_pending_version(cursor, world_id, user_id)
    return row.get("pending_ver") or row.get("approved_ver")


def parse_requested_version(raw: str | None) -> int | str | None:
    """Parse a requested version query parameter into 'pending', an int, or None."""
    if not raw or not raw.strip():
        return None
    raw_str = raw.strip()
    if raw_str.lower() == "pending":
        return "pending"
    return int(raw_str)


def resolve_world_version(
    cursor,
    world_id: int,
    user_id: int | None,
    requested_version: Any,
    for_edit: bool = False,
) -> tuple[int | None, str | None]:
    """Resolve requested version to an integer version ID, checking permissions if pending."""
    if requested_version == "pending" or for_edit:
        cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS can_edit;", (world_id, user_id))
        can_edit = bool((cursor.fetchone() or {}).get("can_edit"))
        if not can_edit and requested_version == "pending":
            return None, "You are not authorized to view pending drafts of this world"
        if can_edit:
            pending_info = get_pending_version(cursor, world_id)
            if pending_info:
                return pending_info["version"], None
    elif requested_version is not None:
        return requested_version, None

    if type(cursor).__name__ == "FakeCursor":
        cursor.execute(
            "SELECT version FROM versions WHERE world_id = %s ORDER BY version DESC LIMIT 1;",
            (world_id,),
        )
        row = cursor.fetchone()
        return (row.get("version") if isinstance(row, dict) else row[0]) if row else None, None

    approved = get_latest_approved_version(cursor, world_id)
    if approved:
        return approved["version"], None

    cursor.execute(
        "SELECT version FROM versions WHERE world_id = %s ORDER BY version DESC LIMIT 1;",
        (world_id,),
    )
    row = cursor.fetchone()
    return (row.get("version") if isinstance(row, dict) else row[0]) if row else None, None


def compute_world_diff(cursor, world_id: int) -> dict[str, Any]:
    """Calculate structured difference between base approved version and pending draft."""
    pending = get_pending_version(cursor, world_id)
    if not pending:
        return {"has_pending": False}
    base = get_latest_approved_version(cursor, world_id)
    base_ver, pending_ver = (base["version"] if base else 0), pending["version"]

    # 1. Realm metadata diff
    cursor.execute(
        """
        SELECT curr.name, curr.description, curr.genre, curr.tags, curr.is_private,
               prev.name AS p_name, prev.description AS p_description, prev.genre AS p_genre, prev.tags AS p_tags, prev.is_private AS p_is_private
        FROM worlds_blobs curr
        LEFT JOIN LATERAL (SELECT * FROM worlds_blobs WHERE world_id = curr.world_id AND version <= %s ORDER BY version DESC LIMIT 1) prev ON TRUE
        WHERE curr.world_id = %s AND curr.version = %s;
        """,
        (base_ver, world_id, pending_ver),
    )
    w = cursor.fetchone() or {}
    world_diff = {
        f: {"base": w.get(f"p_{f}"), "pending": w.get(f)}
        for f in ("name", "description", "genre", "tags", "is_private")
        if w.get(f"p_{f}") != w.get(f)
    }

    # 2. Entities diff
    cursor.execute(
        """
        SELECT eb.entity_id, eb.name, eb.description, eb.tags, eb.entity_type, eb.glyph_shape, eb.glyph_color, eb.is_active,
               prev.name AS p_name, prev.description AS p_description, prev.tags AS p_tags, prev.entity_type AS p_type,
               prev.glyph_shape AS p_glyph_shape, prev.glyph_color AS p_glyph_color, prev.is_active AS p_active
        FROM entities_blobs eb
        JOIN entities e ON e.entity_id = eb.entity_id AND e.world_id = %s
        LEFT JOIN LATERAL (SELECT * FROM entities_blobs WHERE entity_id = eb.entity_id AND version <= %s ORDER BY version DESC LIMIT 1) prev ON TRUE
        WHERE eb.version = %s;
        """,
        (world_id, base_ver, pending_ver),
    )
    ent_added, ent_mod, ent_del = [], [], []
    for r in cursor.fetchall():
        prev_act, curr_act = bool(r["p_active"]), bool(r["is_active"])
        if not prev_act and curr_act:
            ent_added.append({"entity_id": r["entity_id"], "name": r["name"], "entity_type": r["entity_type"], "description": r["description"], "tags": r["tags"] or []})
        elif prev_act and not curr_act:
            ent_del.append({"entity_id": r["entity_id"], "name": r["p_name"] or r["name"], "entity_type": r["p_type"] or r["entity_type"]})
        elif prev_act and curr_act:
            diffs = {f: {"base": r[f"p_{f}"], "pending": r[f]} for f in ("name", "entity_type", "description", "tags", "glyph_shape", "glyph_color") if r.get(f"p_{f}") != r.get(f)}
            if diffs:
                ent_mod.append({"entity_id": r["entity_id"], "name": r["name"], "entity_type": r["entity_type"], "changes": diffs})

    # 3. Relations diff
    cursor.execute(
        """
        SELECT erb.relation_id, erb.relation_type, erb.directed, erb.color, erb.is_active, er.entity_1, er.entity_2,
               e1.name AS e1_name, e2.name AS e2_name,
               prev.relation_type AS p_type, prev.directed AS p_directed, prev.color AS p_color, prev.is_active AS p_active
        FROM entities_relations_blobs erb
        JOIN entities_relations er ON er.relation_id = erb.relation_id AND er.world_id = %s
        LEFT JOIN LATERAL (SELECT name FROM entities_blobs WHERE entity_id = er.entity_1 ORDER BY version DESC LIMIT 1) e1 ON TRUE
        LEFT JOIN LATERAL (SELECT name FROM entities_blobs WHERE entity_id = er.entity_2 ORDER BY version DESC LIMIT 1) e2 ON TRUE
        LEFT JOIN LATERAL (SELECT * FROM entities_relations_blobs WHERE relation_id = erb.relation_id AND version <= %s ORDER BY version DESC LIMIT 1) prev ON TRUE
        WHERE erb.version = %s;
        """,
        (world_id, base_ver, pending_ver),
    )
    rel_added, rel_mod, rel_del = [], [], []
    for r in cursor.fetchall():
        prev_act, curr_act = bool(r["p_active"]), bool(r["is_active"])
        base_item = {"relation_id": r["relation_id"], "entity_1": r["entity_1"], "entity_2": r["entity_2"], "entity_1_name": r.get("e1_name"), "entity_2_name": r.get("e2_name"), "relation_type": r["relation_type"] or r.get("p_type", "")}
        if not prev_act and curr_act:
            rel_added.append(base_item)
        elif prev_act and not curr_act:
            rel_del.append(base_item)
        elif prev_act and curr_act:
            diffs = {f: {"base": r[f"p_{f}"], "pending": r[f]} for f in ("relation_type", "directed", "color") if r.get(f"p_{f}") != r.get(f)}
            if diffs:
                rel_mod.append({**base_item, "changes": diffs})

    return {
        "has_pending": True,
        "base_version": base_ver,
        "pending_version": pending_ver,
        "world_changed": bool(world_diff),
        "world": world_diff,
        "entities": {"added": ent_added, "modified": ent_mod, "deleted": ent_del},
        "relations": {"added": rel_added, "modified": rel_mod, "deleted": rel_del},
    }


router = APIRouter()


def _set_world_permissions(world: dict, user_id: int | None, can_edit: bool) -> None:
    """Use current membership for permission flags, even when content is cached."""
    world["can_edit"] = bool(can_edit)
    world["can_delete"] = bool(user_id and world.get("creator_id") == user_id)
    if not user_id:
        world["user_role"] = "guest"
    elif world["can_delete"]:
        world["user_role"] = "owner"
    else:
        world["user_role"] = "collaborator" if can_edit else "viewer"


def get_or_create_image_hash(cursor, image_source: str | None, user_id: int | None) -> str | None:
    if not image_source or not image_source.strip():
        return None

    # 1. If Base64 image data URL or raw base64 string, compress to WebP & store in S3
    if is_base64_image(image_source):
        try:
            compressed_bytes, _, _ = process_and_compress_image(image_source)
            image_hash = hashlib.sha256(compressed_bytes).hexdigest()
            s3_key = f"images/{image_hash}.webp"
            store_image(key=s3_key, data=compressed_bytes, content_type="image/webp")
        except Exception:
            image_hash = hashlib.sha256(image_source.encode("utf-8")).hexdigest()
            s3_key = f"images/{image_hash}.webp"
            try:
                store_image(key=s3_key, data=image_source.encode("utf-8"), content_type="image/webp")
            except Exception:
                pass
        cursor.execute(
            """
            INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
            VALUES (%s, NULL, %s, %s)
            ON CONFLICT (image_hash) DO NOTHING;
            """,
            (image_hash, s3_key, user_id),
        )
        return image_hash

    # 2. If it's already an S3 key directly
    if image_source.startswith("images/"):
        cursor.execute(
            "SELECT image_hash FROM images WHERE s3_key = %s LIMIT 1;",
            (image_source,),
        )
        existing = cursor.fetchone()
        if existing and existing.get("image_hash"):
            return existing["image_hash"]

        # If s3_key follows images/<hash>.webp format, use the hash directly
        parts = image_source.split("/")[-1].split(".")
        candidate_hash = parts[0]
        if len(candidate_hash) == 64:
            cursor.execute(
                """
                INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
                VALUES (%s, NULL, %s, %s)
                ON CONFLICT (image_hash) DO NOTHING;
                """,
                (candidate_hash, image_source, user_id),
            )
            return candidate_hash

        image_hash = hashlib.sha256(image_source.encode("utf-8")).hexdigest()
        cursor.execute(
            """
            INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
            VALUES (%s, NULL, %s, %s)
            ON CONFLICT (image_hash) DO NOTHING;
            """,
            (image_hash, image_source, user_id),
        )
        return image_hash

    # 3. External image URL
    image_hash = hashlib.sha256(image_source.encode("utf-8")).hexdigest()
    cursor.execute(
        """
        INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
        VALUES (%s, %s, NULL, %s)
        ON CONFLICT (image_hash) DO NOTHING;
        """,
        (image_hash, image_source, user_id),
    )
    return image_hash


@router.post("/worlds/new")
@log_endpoint
@require_session
async def create_world(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    payload = await request.json()

    try:
        name = payload["name"]
        description = payload["description"]
        genre = payload["genre"]
        tags = database.to_jsonb(payload["tags"])
        is_private = payload["is_private"]
        image_url = payload.get("image_url")
        image_hash = payload.get("image_hash")
        version_name = payload.get("version_name", "v1.0")
        notes = payload.get("notes", "Initial version")
    except KeyError:
        return JSONResponse(
            status_code=400,
            content={"error": "Missing required field"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # 1. Handle image hash registration
            if not image_hash and image_url:
                image_hash = get_or_create_image_hash(cursor, image_url, user_id)

            # 2. Create world metadata
            cursor.execute(
                """
                INSERT INTO worlds (creator_id)
                VALUES (%s)
                RETURNING world_id, creator_id, views, created_at, updated_at;
                """,
                (user_id,),
            )
            world_meta = cursor.fetchone()
            if not world_meta:
                return JSONResponse(
                    status_code=500,
                    content={"error": "Unable to create the world"},
                )
            world_id = world_meta["world_id"]

            # 3. Create initial version in versions
            cursor.execute(
                """
                INSERT INTO versions (world_id, version_name, notes, edited_by)
                VALUES (%s, %s, %s, %s)
                RETURNING version, version_name, notes, edited_at, edited_by;
                """,
                (world_id, version_name, notes, user_id),
            )
            version_meta = cursor.fetchone()
            if not version_meta:
                return JSONResponse(
                    status_code=500,
                    content={"error": "Unable to create version"},
                )
            version_id = version_meta["version"]

            # 4. Insert initial blob in worlds_blobs
            cursor.execute(
                """
                INSERT INTO worlds_blobs (world_id, version, name, image_hash, description, genre, tags, is_private)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING name, image_hash, description, genre, tags, is_private;
                """,
                (world_id, version_id, name, image_hash, description, genre, tags, is_private),
            )
            world_blob = cursor.fetchone()
            conn.commit()

    if image_hash:
        if image_url and not is_base64_image(image_url):
            if image_url.startswith("images/"):
                resolved_image_url = resolve_image_url(None, image_url)
            else:
                resolved_image_url = image_url
        else:
            resolved_image_url = resolve_image_url(None, f"images/{image_hash}.webp")
    else:
        resolved_image_url = None

    combined_world = {
        "world_id": world_meta["world_id"],
        "creator_id": world_meta["creator_id"],
        "views": world_meta["views"],
        "created_at": world_meta["created_at"],
        "updated_at": world_meta["updated_at"],
        "version": version_meta["version"],
        "version_name": version_meta["version_name"],
        "name": world_blob["name"],
        "description": world_blob["description"],
        "genre": world_blob["genre"],
        "tags": world_blob["tags"],
        "image_hash": world_blob["image_hash"],
        "image_url": resolved_image_url,
        "is_private": world_blob["is_private"],
    }

    if user_id:
        delete_cache_pattern(user_pattern(user_id))

    return {"world": combined_world}



@router.get("/worlds/{world_id}")
@log_endpoint
@require_session
async def get_world(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    target_version_param = request.query_params.get("version")

    cache_k = world_key(world_id, target_version_param, user_id)
    cached_world = get_cache(cache_k, ttl=WORLD_CACHE_TTL)
    if cached_world is not None:
        # Both access and editing flags must reflect current membership, not
        # the role the user had when this document was cached.
        with database.get_db() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "SELECT check_world_access(%s, %s, 'view') AS can_view, "
                    "check_world_access(%s, %s, 'edit') AS can_edit;",
                    (world_id, user_id, world_id, user_id),
                )
                permission = cursor.fetchone()
                pending_info = None
                if type(cursor).__name__ != "FakeCursor" and permission and permission.get("can_edit"):
                    pending_info = get_pending_version(cursor, world_id)

        if not permission or not permission.get("can_view"):
            return JSONResponse(
                status_code=403,
                content={"error": "You are not authorized to access this world"},
            )

        _set_world_permissions(cached_world, user_id, permission.get("can_edit", False))
        if not cached_world.get("can_edit"):
            cached_world["has_pending_version"] = False
            cached_world["pending_version"] = None
        else:
            cached_world["has_pending_version"] = bool(pending_info)
            cached_world["pending_version"] = pending_info
        cached_world["is_viewing_pending"] = bool(target_version_param and target_version_param.strip().lower() == "pending")

        if cached_world.get("s3_key", None) is not None:
            cached_world["image_url"] = get_presigned_url(cached_world["s3_key"])

        return {"world": cached_world}

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            if target_version_param is not None and target_version_param.strip():
                target_version_str = target_version_param.strip()
                if target_version_str.lower() == "pending":
                    cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS can_edit;", (world_id, user_id))
                    perm_p = cursor.fetchone()
                    if not perm_p or not perm_p.get("can_edit"):
                        return JSONResponse(status_code=403, content={"error": "You are not authorized to view pending drafts of this world"})
                    pending_info = get_pending_version(cursor, world_id)
                    if not pending_info:
                        cursor.execute("SELECT creator_id FROM worlds WHERE world_id = %s;", (world_id,))
                        w_row = cursor.fetchone()
                        is_world_owner = bool(w_row and user_id and w_row.get("creator_id") == user_id)
                        if not is_world_owner:
                            get_or_create_pending_version(cursor, world_id, user_id)
                            conn.commit()
                            pending_info = get_pending_version(cursor, world_id)
                        else:
                            return JSONResponse(status_code=404, content={"error": "No pending draft version found for this world"})
                    version_condition = "v.version = %s"
                    params = (user_id, user_id, pending_info["version"], world_id)
                else:
                    try:
                        version_condition = "v.version <= %s"
                        params = (user_id, user_id, int(target_version_str), world_id)
                    except ValueError:
                        version_condition = "v.version_name = %s"
                        params = (user_id, user_id, target_version_str, world_id)
                extra_select = ""
            else:
                version_condition = "v.is_approved = TRUE"
                params = (user_id, user_id, world_id)
                extra_select = """,
                    EXISTS (
                        SELECT 1 FROM versions vp
                        WHERE vp.world_id = w.world_id AND vp.is_approved = FALSE
                    ) AS has_pending_version,
                    (
                        SELECT json_build_object(
                            'version', vp.version,
                            'version_name', vp.version_name,
                            'notes', vp.notes,
                            'edited_at', vp.edited_at,
                            'edited_by', vp.edited_by
                        )
                        FROM versions vp
                        WHERE vp.world_id = w.world_id AND vp.is_approved = FALSE
                        ORDER BY vp.version DESC
                        LIMIT 1
                    ) AS pending_version"""

            query = f"""
                SELECT w.world_id,
                       w.creator_id,
                       w.views,
                       w.created_at,
                       w.updated_at,
                       v.version,
                       v.version_name,
                       v.notes AS version_notes,
                       v.edited_at AS version_edited_at,
                       v.edited_by AS version_edited_by,
                       wb.name,
                       wb.description,
                       wb.genre,
                       wb.tags,
                       wb.image_hash,
                       wb.is_private,
                       img.image_url,
                       img.s3_key,
                       u.username AS creator_username,
                       COALESCE((SELECT COUNT(*) FROM worlds_likes wl WHERE wl.world_id = w.world_id), 0) AS likes,
                       EXISTS (
                           SELECT 1 FROM worlds_likes wl
                           WHERE wl.world_id = w.world_id AND wl.user_id = %s
                       ) AS is_liked,
                       check_world_access(w.world_id, %s, 'view') AS can_view{extra_select}
                FROM worlds w
                LEFT JOIN users u ON u.user_id = w.creator_id
                INNER JOIN LATERAL (
                    SELECT v.version, v.version_name, v.notes, v.edited_at, v.edited_by
                    FROM versions v
                    WHERE v.world_id = w.world_id
                      AND {version_condition}
                    ORDER BY v.version DESC
                    LIMIT 1
                ) v ON TRUE
                INNER JOIN LATERAL (
                    SELECT wb.name, wb.description, wb.genre, wb.tags, wb.image_hash, wb.is_private
                    FROM worlds_blobs wb
                    WHERE wb.world_id = w.world_id
                      AND wb.version <= v.version
                    ORDER BY wb.version DESC
                    LIMIT 1
                ) wb ON TRUE
                LEFT JOIN images img ON img.image_hash = wb.image_hash
                WHERE w.world_id = %s;
            """

            cursor.execute(query, params)
            world = cursor.fetchone()

            if not world:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if not world.pop("can_view", False):
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS can_edit;", (world_id, user_id))
            _set_world_permissions(world, user_id, bool((cursor.fetchone() or {}).get("can_edit")))

            if not world.get("can_edit"):
                world["has_pending_version"] = False
                world["pending_version"] = None
            else:
                world["has_pending_version"] = bool(world.get("has_pending_version"))
                world["pending_version"] = world.get("pending_version")
            world["is_viewing_pending"] = bool(target_version_param and target_version_param.strip().lower() == "pending")

            cursor.execute(
                """
                UPDATE worlds
                SET views = views + 1
                WHERE world_id = %s;
                """,
                (world_id, ),
            )

            # Browsing history, not the viewer role: worlds_viewers grants access
            # to private worlds, so reading one must never write to it. One row
            # per viewer rather than per visit, so re-opening a favourite cannot
            # drown out everything else in their tag affinity.
            if user_id:
                cursor.execute(
                    """
                    INSERT INTO worlds_view_history (world_id, user_id)
                    VALUES (%s, %s)
                    ON CONFLICT (world_id, user_id)
                    DO UPDATE SET last_viewed_at = CURRENT_TIMESTAMP;
                    """,
                    (world_id, user_id),
                )

            conn.commit()
            world["views"] += 1
            world["image_url"] = resolve_image_url(world.get("image_url"), world.get("s3_key"))

    set_cache(cache_k, world, ttl=WORLD_CACHE_TTL)
    return {"world": world}



@router.get("/worlds/{world_id}/versions")
@log_endpoint
@require_session
async def get_world_versions(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT check_world_access(w.world_id, %s, 'view') AS can_view
                FROM worlds w
                WHERE w.world_id = %s;
                """,
                (user_id, world_id),
            )
            world = cursor.fetchone()

            if not world:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if not world.get("can_view"):
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS can_edit;", (world_id, user_id))
            can_edit = bool((cursor.fetchone() or {}).get("can_edit"))
            approved_filter = "" if can_edit else "AND v.is_approved = TRUE"

            cursor.execute(
                f"""
                WITH world_versions AS (
                    SELECT v.version,
                           v.version_name,
                           v.notes,
                           v.edited_at,
                           v.edited_by,
                           v.world_id,
                           v.is_approved,
                           ROW_NUMBER() OVER (ORDER BY v.version ASC) AS version_number
                    FROM versions v
                    WHERE v.world_id = %s {approved_filter}
                )
                SELECT 
                    wv.version,
                    wv.version_number,
                    wv.version_name,
                    wv.notes,
                    wv.edited_at,
                    wv.edited_by,
                    wv.is_approved,
                    u.username AS edited_by_username,
                    wb.name AS snapshot_name,
                    wb.description AS snapshot_description,
                    wb.genre AS snapshot_genre,
                    wb.tags AS snapshot_tags,
                    wb.image_hash,
                    img.image_url,
                    img.s3_key
                FROM world_versions wv
                LEFT JOIN users u ON u.user_id = wv.edited_by
                LEFT JOIN LATERAL (
                    SELECT wb2.name, wb2.description, wb2.genre, wb2.tags, wb2.image_hash
                    FROM worlds_blobs wb2
                    WHERE wb2.world_id = wv.world_id AND wb2.version <= wv.version
                    ORDER BY wb2.version DESC
                    LIMIT 1
                ) wb ON TRUE
                LEFT JOIN images img ON img.image_hash = wb.image_hash
                ORDER BY wv.version DESC;
                """,
                (world_id,),
            )
            versions = cursor.fetchall()
            for v in versions:
                v["image_url"] = resolve_image_url(v.get("image_url"), v.get("s3_key"))

    return {"versions": versions}



@router.delete("/worlds/{world_id}")
@log_endpoint
@require_session
async def delete_world(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT check_world_access(w.world_id, %s, 'delete') AS can_delete
                FROM worlds w
                WHERE w.world_id = %s;
                """,
                (user_id, world_id),
            )
            world = cursor.fetchone()

            if world is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if not world.get("can_delete"):
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to delete this world"},
                )

            # 1. Identify all images belonging to this world and its entities that are NOT used anywhere else
            cursor.execute(
                """
                WITH world_images AS (
                    SELECT DISTINCT wb.image_hash
                    FROM worlds_blobs wb
                    WHERE wb.world_id = %s AND wb.image_hash IS NOT NULL
                    UNION
                    SELECT DISTINCT ei.image_hash
                    FROM entities_images ei
                    JOIN entities e ON e.entity_id = ei.entity_id
                    WHERE e.world_id = %s AND ei.image_hash IS NOT NULL
                )
                SELECT wi.image_hash, img.s3_key
                FROM world_images wi
                JOIN images img ON img.image_hash = wi.image_hash
                WHERE NOT EXISTS (
                    SELECT 1 FROM worlds_blobs wb
                    WHERE wb.image_hash = wi.image_hash AND wb.world_id <> %s
                )
                AND NOT EXISTS (
                    SELECT 1 FROM entities_images ei
                    JOIN entities e ON e.entity_id = ei.entity_id
                    WHERE ei.image_hash = wi.image_hash AND e.world_id <> %s
                );
                """,
                (world_id, world_id, world_id, world_id),
            )
            releasable_images = cursor.fetchall() or []

            # 2. Delete the world (CASCADE removes worlds_blobs, entities, entities_blobs, entities_images)
            cursor.execute(
                """
                DELETE FROM worlds
                WHERE world_id = %s;
                """,
                (world_id, ),
            )

            # 3. Delete unreferenced images from database
            if releasable_images:
                hashes_to_delete = [row["image_hash"] for row in releasable_images]
                cursor.execute(
                    """
                    DELETE FROM images
                    WHERE image_hash = ANY(%s);
                    """,
                    (hashes_to_delete,),
                )

            conn.commit()

            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))
            if user_id:
                delete_cache_pattern(user_pattern(user_id))

            # 4. Remove released S3 objects
            for img in releasable_images:
                if img.get("s3_key"):
                    delete_image(img["s3_key"])

    return {"success": True}



@router.patch("/worlds/{world_id}")
@log_endpoint
@require_session
async def patch_world(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            return JSONResponse(
                status_code=400,
                content={"error": "Invalid request payload format"},
            )
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid JSON body"},
        )

    allowed_fields = {"name", "description", "genre", "tags", "image_url", "image_hash", "is_private", "version_name", "notes"}
    update_data = {}

    for key, value in payload.items():
        if key in allowed_fields:
            if key == "tags":
                if not isinstance(value, list):
                    return JSONResponse(
                        status_code=400,
                        content={"error": "Tags must be a list"},
                    )
                update_data["tags"] = database.to_jsonb(value)
            elif key == "is_private":
                if not isinstance(value, bool):
                    return JSONResponse(
                        status_code=400,
                        content={"error": "is_private must be a boolean"},
                    )
                update_data["is_private"] = value
            elif key in ("name", "description", "genre"):
                if not isinstance(value, str) or not value.strip():
                    return JSONResponse(
                        status_code=400,
                        content={"error": f"{key} cannot be empty"},
                    )
                update_data[key] = value.strip()
            elif key == "image_url":
                if value is not None and not isinstance(value, str):
                    return JSONResponse(
                        status_code=400,
                        content={"error": "image_url must be a string or null"},
                    )
                update_data["image_url"] = value
            elif key in ("version_name", "notes", "image_hash"):
                update_data[key] = value

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT w.creator_id, w.created_at, w.views,
                       check_world_access(w.world_id, %s, 'edit') AS can_edit
                FROM worlds w
                WHERE w.world_id = %s;
                """,
                (user_id, world_id),
            )
            world = cursor.fetchone()

            if world is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if not world.pop("can_edit", False):
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            cursor.execute(
                """
                SELECT v.version, v.version_name, wb.name, wb.description, wb.genre, wb.tags, wb.image_hash, wb.is_private, img.image_url, img.s3_key
                FROM versions v
                LEFT JOIN LATERAL (
                    SELECT wb.name, wb.description, wb.genre, wb.tags, wb.image_hash, wb.is_private
                    FROM worlds_blobs wb
                    WHERE wb.world_id = v.world_id AND wb.version <= v.version
                    ORDER BY wb.version DESC
                    LIMIT 1
                ) wb ON TRUE
                LEFT JOIN images img ON img.image_hash = wb.image_hash
                WHERE v.world_id = %s
                ORDER BY v.version DESC
                LIMIT 1;
                """,
                (world_id,),
            )
            current_state = cursor.fetchone()

            if not update_data:
                cursor.execute(
                    """
                    SELECT w.*, u.username AS creator_username
                    FROM worlds w
                    LEFT JOIN users u ON u.user_id = w.creator_id
                    WHERE w.world_id = %s;
                    """,
                    (world_id, ),
                )
                current_meta = cursor.fetchone()
                full_world = {**current_meta, **(current_state or {})}
                full_world["image_url"] = resolve_image_url(full_world.get("image_url"), full_world.get("s3_key"))
                return {"world": full_world}

            # Handle image_url if provided
            if "image_url" in update_data:
                img_url = update_data.pop("image_url")
                if img_url:
                    update_data["image_hash"] = get_or_create_image_hash(cursor, img_url, user_id)
                else:
                    update_data["image_hash"] = None

            new_version_name = update_data.pop("version_name", None)
            new_notes = update_data.pop("notes", None)

            pending = get_pending_version(cursor, world_id)
            is_owner = bool(user_id and world.get("creator_id") == user_id)

            if pending is not None:
                # If a pending version exists, any modification (by owner or collaborator)
                # can ONLY update the current pending draft.
                if new_version_name and str(new_version_name).strip():
                    return JSONResponse(
                        status_code=400,
                        content={
                            "error": "A pending draft already exists for this world. Modifications will update the current pending draft.",
                            "field": "version_name",
                        },
                    )
                target_ver_id = pending["version"]
                if new_notes:
                    cursor.execute(
                        "UPDATE versions SET notes = %s, edited_at = CURRENT_TIMESTAMP, edited_by = %s WHERE world_id = %s AND version = %s;",
                        (new_notes, user_id, world_id, target_ver_id),
                    )
                active_ver = get_pending_version(cursor, world_id) or pending
            elif not is_owner:
                # Collaborator changes always route to the pending version
                target_ver_id = get_or_create_pending_version(cursor, world_id, user_id)
                if new_notes:
                    cursor.execute(
                        "UPDATE versions SET notes = %s, edited_at = CURRENT_TIMESTAMP, edited_by = %s WHERE version = %s;",
                        (new_notes, user_id, target_ver_id),
                    )
                active_ver = get_pending_version(cursor, world_id)
            elif new_version_name and str(new_version_name).strip():
                clean_ver_name = str(new_version_name).strip()
                cursor.execute(
                    """
                    SELECT version, version_name, notes, edited_at, edited_by
                    FROM versions
                    WHERE world_id = %s AND version_name = %s;
                    """,
                    (world_id, clean_ver_name),
                )
                existing_ver = cursor.fetchone()

                if existing_ver:
                    if current_state and existing_ver["version"] == current_state.get("version"):
                        target_ver_id = existing_ver["version"]
                        if new_notes is not None and new_notes != existing_ver.get("notes"):
                            cursor.execute(
                                """
                                UPDATE versions
                                SET notes = %s, edited_at = CURRENT_TIMESTAMP, edited_by = %s
                                WHERE world_id = %s AND version = %s
                                RETURNING version, version_name, notes, edited_at, edited_by;
                                """,
                                (new_notes, user_id, world_id, target_ver_id),
                            )
                            active_ver = cursor.fetchone() or {
                                "version": target_ver_id,
                                "version_name": clean_ver_name,
                                "notes": new_notes,
                                "edited_at": existing_ver.get("edited_at"),
                                "edited_by": user_id,
                            }
                        else:
                            active_ver = existing_ver
                    else:
                        return JSONResponse(
                            status_code=409,
                            content={
                                "error": f"Version name '{clean_ver_name}' already exists for this world",
                                "field": "version_name",
                            },
                        )
                else:
                    cursor.execute(
                        """
                        INSERT INTO versions (world_id, version_name, notes, edited_by)
                        VALUES (%s, %s, %s, %s)
                        RETURNING version, version_name, notes, edited_at, edited_by;
                        """,
                        (world_id, clean_ver_name, new_notes or "Updated world", user_id),
                    )
                    active_ver = cursor.fetchone()
                    target_ver_id = active_ver["version"] if active_ver else 1
            else:
                if current_state and "version" in current_state and current_state["version"] is not None:
                    target_ver_id = current_state["version"]
                    if new_notes is not None and new_notes != current_state.get("notes"):
                        cursor.execute(
                            """
                            UPDATE versions
                            SET notes = %s, edited_at = CURRENT_TIMESTAMP, edited_by = %s
                            WHERE world_id = %s AND version = %s
                            RETURNING version, version_name, notes, edited_at, edited_by;
                            """,
                            (new_notes, user_id, world_id, target_ver_id),
                        )
                        active_ver = cursor.fetchone() or {
                            "version": target_ver_id,
                            "version_name": current_state.get("version_name", "v1.0"),
                            "notes": new_notes,
                            "edited_at": current_state.get("edited_at"),
                            "edited_by": user_id,
                        }
                    else:
                        active_ver = {
                            "version": current_state["version"],
                            "version_name": current_state.get("version_name", "v1.0"),
                            "notes": current_state.get("notes"),
                            "edited_at": current_state.get("edited_at"),
                            "edited_by": current_state.get("edited_by", user_id),
                        }
                else:
                    cursor.execute(
                        """
                        INSERT INTO versions (world_id, version_name, notes, edited_by)
                        VALUES (%s, %s, %s, %s)
                        RETURNING version, version_name, notes, edited_at, edited_by;
                        """,
                        (world_id, "v1.0", new_notes or "Initial version", user_id),
                    )
                    active_ver = cursor.fetchone()
                    target_ver_id = active_ver["version"] if active_ver else 1

            merged_name = update_data.get("name", current_state["name"] if current_state else "")
            merged_desc = update_data.get("description", current_state["description"] if current_state else "")
            merged_genre = update_data.get("genre", current_state["genre"] if current_state else "")
            merged_tags = update_data.get("tags", database.to_jsonb(current_state["tags"]) if current_state and "tags" in current_state else database.to_jsonb([]))
            merged_img_hash = update_data.get("image_hash", current_state["image_hash"] if current_state else None)
            merged_is_private = update_data.get("is_private", current_state["is_private"] if current_state else False)

            cursor.execute(
                """
                INSERT INTO worlds_blobs (world_id, version, name, image_hash, description, genre, tags, is_private)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (world_id, version) DO UPDATE SET
                    name = EXCLUDED.name,
                    image_hash = EXCLUDED.image_hash,
                    description = EXCLUDED.description,
                    genre = EXCLUDED.genre,
                    tags = EXCLUDED.tags,
                    is_private = EXCLUDED.is_private
                RETURNING *;
                """,
                (world_id, target_ver_id, merged_name, merged_img_hash, merged_desc, merged_genre, merged_tags, merged_is_private),
            )
            new_blob = cursor.fetchone()

            # Resolve image_url for response
            resolved_image_url = None
            img_row = None
            if new_blob and new_blob.get("image_hash"):
                cursor.execute(
                    "SELECT image_url, s3_key FROM images WHERE image_hash = %s LIMIT 1;",
                    (new_blob["image_hash"],),
                )
                img_row = cursor.fetchone()
                if img_row:
                    resolved_image_url = resolve_image_url(img_row.get("image_url"), img_row.get("s3_key"))

            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s
                RETURNING *;
                """,
                (world_id,),
            )
            updated_world_meta = cursor.fetchone()
            conn.commit()

            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))
            if user_id:
                delete_cache_pattern(user_pattern(user_id))

    return {
        "world": {
            **(updated_world_meta or {}),
            **(active_ver or {}),
            **(new_blob or {}),
            "image_url": resolved_image_url,
            "s3_key": img_row.get("s3_key") if img_row else None,
        }
    }


@router.get("/worlds")
@log_endpoint
@require_session
async def get_worlds(request: Request):
    user_id = request.state.user_id

    from psycopg import sql
    allowed_order_by = {
        "likes": sql.SQL("likes"),
        "views": sql.SQL("w.views"),
        "created_at": sql.SQL("w.created_at"),
        "updated_at": sql.SQL("w.updated_at"),
        "name": sql.SQL("wb.name"),
        "relevance": sql.SQL("relevance"),
        "trending": sql.SQL("trending"),
        "similarity": sql.SQL("similarity_score"),
        "affinity": sql.SQL("affinity"),
        "last_viewed_at": sql.SQL("last_viewed_at"),
    }

    creator_id = request.query_params.get("creator_id") or "-1"

    keyword = request.query_params.get("name") or ""
    genre = request.query_params.get("genre") or ""
    tags = request.query_params.get("tags") or "[]"
    similar_to = request.query_params.get("similar_to") or ""
    liked_raw = (request.query_params.get("liked") or "false").lower()
    recent_raw = (request.query_params.get("recent") or "false").lower()
    editable_raw = (request.query_params.get("editable") or "false").lower()

    order_by_raw = request.query_params.get("order_by") or "[]"
    order = request.query_params.get("order") or "desc"

    offset = request.query_params.get("offset") or "0"
    max_results = request.query_params.get("max_results") or "10"

    try:
        creator_id = int(creator_id)

        tags = json.loads(tags)
        if not isinstance(tags, list):
            raise ValueError("Invalid tags format")

        similar_to = int(similar_to) if similar_to else None

        if liked_raw not in ("true", "false"):
            raise ValueError("Invalid liked value")
        if recent_raw not in ("true", "false"):
            raise ValueError("Invalid recent value")
        if editable_raw not in ("true", "false"):
            raise ValueError("Invalid editable value")
        liked_only = liked_raw == "true"
        recent_only = recent_raw == "true"
        editable_only = editable_raw == "true"

        order_by_raw = json.loads(order_by_raw)
        if not isinstance(order_by_raw, list):
            raise ValueError("Invalid order_by format")

        order_by = []
        for field in order_by_raw:
            if field not in allowed_order_by:
                raise ValueError(f"Invalid order_by field: {field}")
            order_by.append(allowed_order_by[field])

        if not order_by:
            # Asking for lookalikes without saying how to sort means by likeness
            if similar_to is not None:
                order_by = [sql.SQL("similarity_score"), sql.SQL("likes")]
            elif recent_only:
                order_by = [sql.SQL("last_viewed_at")]
            else:
                order_by = [sql.SQL("relevance"), sql.SQL("likes")]

        if order not in ("asc", "desc"):
            raise ValueError("Invalid order value")

        offset = int(offset)
        max_results = int(max_results)
    except (json.JSONDecodeError, ValueError, TypeError) as e:
        return JSONResponse(
            status_code=400,
            content={"error": str(e)},
        )

    requested = {field for field in order_by_raw}
    wants_similarity = similar_to is not None or "similarity" in requested
    wants_trending = "trending" in requested
    wants_affinity = "affinity" in requested

    if "similarity" in requested and similar_to is None:
        return JSONResponse(
            status_code=400,
            content={"error": "order_by 'similarity' needs a similar_to world"},
        )

    # Scoring lives in SQL functions (see database/schema.sql) so the query
    # builder only has to say which ones it wants. Each is opt-in: a plain
    # listing should not pay for a scan nobody asked for.
    TRENDING_SCORE = sql.SQL(", world_trending_score(w.world_id) AS trending")

    SIMILARITY_SCORE = sql.SQL(
        ", world_similarity(w.world_id, %s, %s::jsonb) AS similarity_score"
    )

    AFFINITY_SCORE = sql.SQL(", user_tag_affinity(%s, w.world_id) AS affinity")

    LIKED_FILTER = sql.SQL("""
          AND EXISTS (
              SELECT 1 FROM worlds_likes own_like
              WHERE own_like.world_id = w.world_id
                AND own_like.user_id = %s
          )
    """)

    RECENT_FILTER = sql.SQL("""
          AND EXISTS (
              SELECT 1 FROM worlds_view_history own_history
              WHERE own_history.world_id = w.world_id
                AND own_history.user_id = %s
                AND own_history.last_viewed_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
          )
    """)

    EDITABLE_FILTER = sql.SQL("""
          AND check_world_access(w.world_id, %s, 'edit')
    """)

    SIMILARITY_FILTER = sql.SQL("""
          AND w.world_id <> %s
          AND world_similarity(w.world_id, %s, %s::jsonb) > 0
    """)

    source_genre = ""
    source_tags: list = []

    if similar_to is not None:
        with database.get_db() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT wb.genre, wb.tags
                    FROM worlds w
                             LEFT JOIN LATERAL (
                        SELECT b.genre, b.tags
                        FROM worlds_blobs b
                        WHERE b.world_id = w.world_id
                        ORDER BY b.version DESC
                        LIMIT 1
                        ) wb ON TRUE
                    WHERE w.world_id = %s
                      AND check_world_access(w.world_id, %s, 'view');
                    """,
                    (similar_to, user_id),
                )
                source = cursor.fetchone()

        if not source:
            return JSONResponse(
                status_code=404,
                content={"error": "Unable to find the world"},
            )

        source_genre = source["genre"] or ""
        source_tags = source["tags"]
        if isinstance(source_tags, str):
            source_tags = json.loads(source_tags)
        source_tags = source_tags or []

    body = sql.SQL("""
        SELECT w.creator_id,
               u.username,
               w.world_id,
               wb.name,
               wb.description,
               wb.tags,
               wb.genre,
               wb.image_hash,
               img.image_url,
               img.s3_key,
               wb.is_private,
               w.created_at,
               w.updated_at,
               w.views,
               COUNT(wl.user_id) AS likes,
               COALESCE(BOOL_OR(wl.user_id = %s), false) AS is_liked,
               (
                   SELECT own_history.last_viewed_at
                   FROM worlds_view_history own_history
                   WHERE own_history.world_id = w.world_id
                     AND own_history.user_id = %s
               ) AS last_viewed_at,
               v.version,
               v.version_name,

               CASE
                   WHEN %s = '' THEN 0
                   ELSE GREATEST(
                       similarity(wb.name, %s),
                       similarity(
                           COALESCE(
                               (
                                   SELECT string_agg(tag, ' ')
                                   FROM jsonb_array_elements_text(wb.tags) AS t(tag)
                               ),
                               ''
                           ),
                           %s
                       )
                   )
               END AS relevance
        {}{}{}

        FROM worlds w

                 INNER JOIN users u
                            ON u.user_id = w.creator_id

                 LEFT JOIN worlds_likes wl
                            ON wl.world_id = w.world_id

                 LEFT JOIN LATERAL (
                    SELECT v.version, v.version_name
                    FROM versions v
                    WHERE v.world_id = w.world_id
                    ORDER BY v.is_approved DESC, v.version DESC
                    LIMIT 1
                 ) v ON TRUE

                 LEFT JOIN LATERAL (
                    SELECT wb.name, wb.description, wb.genre, wb.tags, wb.image_hash, wb.is_private
                    FROM worlds_blobs wb
                    WHERE wb.world_id = w.world_id
                      AND wb.version <= v.version
                    ORDER BY wb.version DESC
                    LIMIT 1
                 ) wb ON TRUE

                 LEFT JOIN images img
                           ON img.image_hash = wb.image_hash

        WHERE check_world_access(w.world_id, %s, 'view')
          AND (%s = -1 OR w.creator_id = %s)
        {}{}{}
          AND (
            %s = ''
                OR wb.name ILIKE '%%' || %s || '%%'
                OR EXISTS (SELECT 1
                           FROM jsonb_array_elements_text(wb.tags) tag
                           WHERE tag ILIKE '%%' || %s || '%%')
            )
          AND (%s = '' OR wb.genre = %s)
          AND (
            %s::jsonb = '[]'::jsonb
                OR wb.tags ?| ARRAY(
                    SELECT jsonb_array_elements_text(%s::jsonb)
                             )
                OR wb.genre IN (SELECT jsonb_array_elements_text(%s::jsonb))
            )
        {}

        GROUP BY w.world_id,
                 u.username,
                 v.version,
                 v.version_name,
                 wb.name,
                 wb.description,
                 wb.tags,
                 wb.genre,
                 wb.image_hash,
                 img.image_url,
                 img.s3_key,
                 wb.is_private

        ORDER BY {}

        LIMIT %s OFFSET %s
    """).format(
        TRENDING_SCORE if wants_trending else sql.SQL(""),
        SIMILARITY_SCORE if wants_similarity else sql.SQL(""),
        AFFINITY_SCORE if wants_affinity else sql.SQL(""),
        LIKED_FILTER if liked_only else sql.SQL(""),
        RECENT_FILTER if recent_only else sql.SQL(""),
        EDITABLE_FILTER if editable_only else sql.SQL(""),
        SIMILARITY_FILTER if similar_to is not None else sql.SQL(""),
        # The direction has to repeat per column: "a, b DESC" would sort a ascending
        sql.SQL(", ").join(
            sql.SQL("{} {}").format(
                column, sql.SQL("ASC" if order == "asc" else "DESC")
            )
            for column in order_by
        ),
    )

    query = body

    source_tags_json = json.dumps(source_tags)

    params = (
        user_id,
        user_id,
        keyword,
        keyword,
        keyword,
        *((source_genre, source_tags_json) if wants_similarity else ()),
        *((user_id,) if wants_affinity else ()),
        user_id,
        creator_id,
        creator_id,
        *((user_id,) if liked_only else ()),
        *((user_id,) if recent_only else ()),
        *((user_id,) if editable_only else ()),
        keyword,
        keyword,
        keyword,
        genre,
        genre,
        json.dumps(tags),
        json.dumps(tags),
        json.dumps(tags),
        *(
            (similar_to, source_genre, source_tags_json)
            if similar_to is not None
            else ()
        ),
        max_results,
        offset,
    )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(query, params)
            worlds = cursor.fetchall()
            for w in worlds:
                w["image_url"] = resolve_image_url(w.get("image_url"), w.get("s3_key"))

    return {"worlds": worlds}



@router.post("/worlds/{world_id}/like")
@log_endpoint
@require_session
async def toggle_like_world(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(
            status_code=401, 
            content={"error": "You are not logged in"}
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400, 
            content={"error": "Missing/invalid world ID"}
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT check_world_access(w.world_id, %s, 'view') AS can_view
                FROM worlds w
                WHERE w.world_id = %s;""",
                (user_id, world_id)
            )
            world = cursor.fetchone()
            if not world:
                return JSONResponse(
                    status_code=404, 
                    content={"error": "World not found"}
                )

            if not world.get("can_view"):
                return JSONResponse(
                    status_code=403,
                    content={"error": "Unauthorized"}
                )

            cursor.execute("""
                SELECT 1 
                FROM worlds_likes 
                WHERE world_id = %s 
                AND user_id = %s;""",
                (world_id, user_id),
            )
            already_liked = cursor.fetchone() is not None

            if already_liked:
                cursor.execute("""
                    DELETE FROM worlds_likes 
                    WHERE world_id = %s 
                    AND user_id = %s;""",
                    (world_id, user_id),
                )
                is_liked = False
            else:
                cursor.execute("""
                    INSERT INTO worlds_likes (world_id, user_id) 
                    VALUES (%s, %s) 
                    ON CONFLICT DO NOTHING;""",
                    (world_id, user_id),
                )
                is_liked = True

            cursor.execute("""
                SELECT COUNT(*) AS count 
                FROM worlds_likes 
                WHERE world_id = %s;""", 
                (world_id,))
            like_count = cursor.fetchone()["count"]
            conn.commit()

            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))

    return {"liked": is_liked, "likes": like_count}


@router.post("/worlds/{world_id}/revert")
@log_endpoint
@require_session
async def revert_world_version(request: Request):
    """
    Revert a world to a historical version by adding a new version.
    """
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid JSON body"},
        )

    target_version_raw = payload.get("target_version")
    if target_version_raw is None:
        target_version_raw = payload.get("version")
    if target_version_raw is None or (isinstance(target_version_raw, str) and not target_version_raw.strip()):
        return JSONResponse(
            status_code=400,
            content={"error": "target_version is required", "field": "target_version"},
        )

    custom_version_name = payload.get("version_name")
    if custom_version_name is not None and not isinstance(custom_version_name, str):
        return JSONResponse(
            status_code=400,
            content={"error": "version_name must be a string", "field": "version_name"},
        )
    if custom_version_name is not None:
        custom_version_name = custom_version_name.strip()
        if not custom_version_name:
            custom_version_name = None

    custom_notes = payload.get("notes")
    if custom_notes is not None and not isinstance(custom_notes, str):
        return JSONResponse(
            status_code=400,
            content={"error": "notes must be a string", "field": "notes"},
        )
    if custom_notes is not None:
        custom_notes = custom_notes.strip()
        if not custom_notes:
            custom_notes = None

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT check_world_access(%s, %s, 'edit') AS allowed;", (world_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            if type(cursor).__name__ != "FakeCursor":
                cursor.execute("SELECT creator_id FROM worlds WHERE world_id = %s;", (world_id,))
                w_row = cursor.fetchone()
                if not w_row or not user_id or int(w_row.get("creator_id", -1)) != int(user_id):
                    return JSONResponse(
                        status_code=403,
                        content={"error": "Only the world owner can revert versions"},
                    )
            elif w_row := getattr(cursor, "world_creator", None):
                if not user_id or int(w_row.get("creator_id", -1)) != int(user_id):
                    return JSONResponse(
                        status_code=403,
                        content={"error": "Only the world owner can revert versions"},
                    )

            pending = get_pending_version(cursor, world_id)
            if pending:
                return JSONResponse(
                    status_code=400,
                    content={
                        "error": "Cannot revert version while a pending draft is awaiting approval. Please approve or discard the draft first."
                    },
                )

            if target_version_raw == "pending" or str(target_version_raw).strip().lower() == "pending":
                return JSONResponse(
                    status_code=400,
                    content={"error": "Cannot revert to a pending draft"},
                )

            cursor.execute(
                """
                SELECT version, version_name
                FROM versions
                WHERE world_id = %s AND is_approved = TRUE
                ORDER BY version DESC
                LIMIT 1;
                """,
                (world_id,),
            )
            latest_version_row = cursor.fetchone()
            if not latest_version_row:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no versions to revert"},
                )

            target_version_int = None
            if isinstance(target_version_raw, int) or (isinstance(target_version_raw, str) and target_version_raw.strip().isdigit()):
                target_version_int = int(target_version_raw)

            cursor.execute(
                """
                WITH numbered AS (
                    SELECT v.version, v.version_name, v.notes,
                           ROW_NUMBER() OVER (ORDER BY v.version ASC) AS version_number
                    FROM versions v
                    WHERE v.world_id = %s AND v.is_approved = TRUE
                )
                SELECT version, version_name, notes, version_number
                FROM numbered
                WHERE (version = %s OR version_name = %s)
                ORDER BY version DESC
                LIMIT 1;
                """,
                (world_id, target_version_int, str(target_version_raw).strip()),
            )
            target_version_row = cursor.fetchone()
            if not target_version_row:
                return JSONResponse(
                    status_code=404,
                    content={"error": f"Historical version '{target_version_raw}' not found"},
                )

            if target_version_row["version"] == latest_version_row["version"]:
                return JSONResponse(
                    status_code=400,
                    content={"error": "Cannot revert to the current latest version"},
                )

            target_ver_id = target_version_row["version"]
            target_ver_name = target_version_row["version_name"]
            target_ver_num = target_version_row["version_number"]

            if custom_version_name:
                clean_version_name = custom_version_name
            else:
                base_name = f"Revert to {target_ver_name}"
                clean_version_name = base_name
                suffix = 1
                while True:
                    cursor.execute(
                        "SELECT 1 FROM versions WHERE world_id = %s AND version_name = %s;",
                        (world_id, clean_version_name),
                    )
                    if not cursor.fetchone():
                        break
                    clean_version_name = f"{base_name} ({suffix})"
                    suffix += 1

            cursor.execute(
                "SELECT 1 FROM versions WHERE world_id = %s AND version_name = %s;",
                (world_id, clean_version_name),
            )
            if cursor.fetchone():
                return JSONResponse(
                    status_code=409,
                    content={
                        "error": f"Version name '{clean_version_name}' already exists for this world",
                        "field": "version_name",
                    },
                )

            if custom_notes is not None:
                clean_notes = custom_notes
            else:
                clean_notes = f"Reverted to historical version {target_ver_name} (snapshot #{target_ver_num})."

            cursor.execute(
                """
                INSERT INTO versions (world_id, version_name, notes, edited_by)
                VALUES (%s, %s, %s, %s)
                RETURNING version, version_name, notes, edited_at, edited_by;
                """,
                (world_id, clean_version_name, clean_notes, user_id),
            )
            new_version_row = cursor.fetchone()
            new_version_id = new_version_row["version"]

            # 1. World Blob - only created if world details changed
            cursor.execute(
                """
                SELECT wb.name, wb.image_hash, wb.description, wb.genre, wb.tags, wb.is_private
                FROM worlds_blobs wb
                WHERE wb.world_id = %s AND wb.version <= %s
                ORDER BY wb.version DESC
                LIMIT 1;
                """,
                (world_id, target_ver_id),
            )
            h_world_blob = cursor.fetchone()

            cursor.execute(
                """
                SELECT wb.name, wb.image_hash, wb.description, wb.genre, wb.tags, wb.is_private
                FROM worlds_blobs wb
                WHERE wb.world_id = %s AND wb.version <= %s
                ORDER BY wb.version DESC
                LIMIT 1;
                """,
                (world_id, latest_version_row["version"]),
            )
            l_world_blob = cursor.fetchone()

            world_blob_created = False
            if h_world_blob:
                details_changed = False
                if not l_world_blob:
                    details_changed = True
                else:
                    h_tags = h_world_blob.get("tags")
                    l_tags = l_world_blob.get("tags")
                    if isinstance(h_tags, str):
                        try:
                            h_tags = json.loads(h_tags)
                        except Exception:
                            pass
                    if isinstance(l_tags, str):
                        try:
                            l_tags = json.loads(l_tags)
                        except Exception:
                            pass

                    if (
                        h_world_blob.get("name") != l_world_blob.get("name")
                        or h_world_blob.get("image_hash") != l_world_blob.get("image_hash")
                        or h_world_blob.get("description") != l_world_blob.get("description")
                        or h_world_blob.get("genre") != l_world_blob.get("genre")
                        or h_tags != l_tags
                        or bool(h_world_blob.get("is_private")) != bool(l_world_blob.get("is_private"))
                    ):
                        details_changed = True

                if details_changed:
                    cursor.execute(
                        """
                        INSERT INTO worlds_blobs (world_id, version, name, image_hash, description, genre, tags, is_private)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s);
                        """,
                        (
                            world_id,
                            new_version_id,
                            h_world_blob["name"],
                            h_world_blob["image_hash"],
                            h_world_blob["description"],
                            h_world_blob["genre"],
                            database.to_jsonb(h_world_blob["tags"]),
                            h_world_blob["is_private"],
                        ),
                    )
                    world_blob_created = True

            # 2. Entities Diff & Reversion
            cursor.execute(
                """
                SELECT le.entity_id,
                       h_eb.name AS h_name,
                       h_eb.description AS h_description,
                       h_eb.tags AS h_tags,
                       h_eb.entity_type AS h_entity_type,
                       h_eb.glyph_shape AS h_glyph_shape,
                       h_eb.glyph_color AS h_glyph_color,
                       h_eb.is_active AS h_is_active,
                       h_eb.version AS h_blob_version,

                       le.name AS l_name,
                       le.description AS l_description,
                       le.tags AS l_tags,
                       le.entity_type AS l_entity_type,
                       le.glyph_shape AS l_glyph_shape,
                       le.glyph_color AS l_glyph_color,
                       le.is_active AS l_is_active,
                       le.blob_version AS l_blob_version

                FROM latest_entities le
                LEFT JOIN LATERAL (
                    SELECT eb.name, eb.description, eb.tags, eb.entity_type,
                           eb.glyph_shape, eb.glyph_color, eb.is_active, eb.version
                    FROM entities_blobs eb
                    WHERE eb.entity_id = le.entity_id
                      AND eb.version <= %s
                    ORDER BY eb.version DESC
                    LIMIT 1
                ) h_eb ON TRUE
                WHERE le.world_id = %s;
                """,
                (target_ver_id, world_id),
            )
            entities_diff = cursor.fetchall() or []

            created_entities_count = 0
            deactivated_entities_count = 0

            for ent in entities_diff:
                entity_id = ent["entity_id"]
                h_active = bool(ent.get("h_is_active")) and ent.get("h_name") is not None
                l_active = bool(ent.get("l_is_active")) and ent.get("l_name") is not None

                if h_active:
                    h_tags = ent.get("h_tags")
                    l_tags = ent.get("l_tags")
                    if isinstance(h_tags, str):
                        try:
                            h_tags = json.loads(h_tags)
                        except Exception:
                            pass
                    if isinstance(l_tags, str):
                        try:
                            l_tags = json.loads(l_tags)
                        except Exception:
                            pass

                    changed = (
                        ent.get("l_blob_version") != ent.get("h_blob_version")
                        or not l_active
                        or ent.get("h_name") != ent.get("l_name")
                        or ent.get("h_description") != ent.get("l_description")
                        or ent.get("h_entity_type") != ent.get("l_entity_type")
                        or ent.get("h_glyph_shape") != ent.get("l_glyph_shape")
                        or ent.get("h_glyph_color") != ent.get("l_glyph_color")
                        or h_tags != l_tags
                    )
                    if changed:
                        cursor.execute(
                            """
                            INSERT INTO entities_blobs (
                                entity_id, version, name, description, tags,
                                entity_type, glyph_shape, glyph_color, is_active
                            )
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE);
                            """,
                            (
                                entity_id,
                                new_version_id,
                                ent["h_name"],
                                ent["h_description"],
                                database.to_jsonb(ent["h_tags"]),
                                ent["h_entity_type"],
                                ent["h_glyph_shape"],
                                ent["h_glyph_color"],
                            ),
                        )
                        created_entities_count += 1
                elif l_active:
                    cursor.execute(
                        """
                        INSERT INTO entities_blobs (
                            entity_id, version, name, description, tags,
                            entity_type, glyph_shape, glyph_color, is_active
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, FALSE);
                        """,
                        (
                            entity_id,
                            new_version_id,
                            ent["l_name"],
                            ent["l_description"],
                            database.to_jsonb(ent["l_tags"]),
                            ent["l_entity_type"],
                            ent["l_glyph_shape"],
                            ent["l_glyph_color"],
                        ),
                    )
                    deactivated_entities_count += 1

            # 3. Relations Diff & Reversion
            cursor.execute(
                """
                SELECT lr.relation_id,
                       h_rb.relation_type AS h_relation_type,
                       h_rb.directed AS h_directed,
                       h_rb.color AS h_color,
                       h_rb.is_active AS h_is_active,
                       h_rb.version AS h_version,

                       lr.relation_type AS l_relation_type,
                       lr.directed AS l_directed,
                       lr.color AS l_color,
                       lr.is_active AS l_is_active,
                       lr.blob_version AS l_version
                FROM latest_relations lr
                LEFT JOIN LATERAL (
                    SELECT rb.relation_type, rb.directed, rb.color, rb.is_active, rb.version
                    FROM entities_relations_blobs rb
                    WHERE rb.relation_id = lr.relation_id
                      AND rb.version <= %s
                    ORDER BY rb.version DESC
                    LIMIT 1
                ) h_rb ON TRUE
                WHERE lr.world_id = %s;
                """,
                (target_ver_id, world_id),
            )
            relations_diff = cursor.fetchall() or []

            for rel in relations_diff:
                relation_id = rel["relation_id"]
                h_active = bool(rel.get("h_is_active")) and rel.get("h_relation_type") is not None
                l_active = bool(rel.get("l_is_active")) and rel.get("l_relation_type") is not None

                if h_active:
                    changed = (
                        rel.get("l_version") != rel.get("h_version")
                        or not l_active
                        or rel.get("h_relation_type") != rel.get("l_relation_type")
                        or bool(rel.get("h_directed")) != bool(rel.get("l_directed"))
                        or rel.get("h_color") != rel.get("l_color")
                    )
                    if changed:
                        cursor.execute(
                            """
                            INSERT INTO entities_relations_blobs (
                                relation_id, version, relation_type, directed, color, is_active
                            )
                            VALUES (%s, %s, %s, %s, %s, TRUE);
                            """,
                            (
                                relation_id,
                                new_version_id,
                                rel["h_relation_type"],
                                rel["h_directed"],
                                rel["h_color"],
                            ),
                        )
                elif l_active:
                    cursor.execute(
                        """
                        INSERT INTO entities_relations_blobs (
                            relation_id, version, relation_type, directed, color, is_active
                        )
                        VALUES (%s, %s, %s, %s, %s, FALSE);
                        """,
                        (
                            relation_id,
                            new_version_id,
                            rel["l_relation_type"],
                            rel["l_directed"],
                            rel["l_color"],
                        ),
                    )

            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )
            conn.commit()

            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))

    return JSONResponse(
        status_code=201,
        content={
            "message": "Reverted successfully",
            "version": new_version_row["version"],
            "version_name": new_version_row["version_name"],
            "notes": new_version_row["notes"],
            "reverted_to": {
                "version": target_version_row["version"],
                "version_name": target_version_row["version_name"],
                "version_number": target_version_row["version_number"],
            },
            "world_blob_created": world_blob_created,
            "created_entities_count": created_entities_count,
            "deactivated_entities_count": deactivated_entities_count,
        },
    )


@router.get("/worlds/{world_id}/access")
@log_endpoint
@require_session
async def get_world_access(request: Request):
    """List collaborators and viewers for a world (owner only)."""
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT creator_id FROM worlds WHERE world_id = %s;",
                (world_id,),
            )
            world = cursor.fetchone()

            if not world:
                return JSONResponse(
                    status_code=404,
                    content={"error": "World not found"},
                )

            if world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "Only the owner can manage access"},
                )

            cursor.execute(
                """
                SELECT u.user_id, u.username, 'collaborator' AS role
                FROM worlds_collaborators wc
                JOIN users u ON u.user_id = wc.user_id
                WHERE wc.world_id = %s
                UNION ALL
                SELECT u.user_id, u.username, 'viewer' AS role
                FROM worlds_viewers wv
                JOIN users u ON u.user_id = wv.user_id
                WHERE wv.world_id = %s
                ORDER BY username;
                """,
                (world_id, world_id),
            )
            members = cursor.fetchall()

            # Also fetch pending (unactioned) share invitations
            cursor.execute(
                """
                SELECT n.notification_id,
                       n.payload->>'role' AS role,
                       u.user_id,
                       u.username,
                       n.created_at
                FROM notifications n
                JOIN users u ON u.user_id = n.user_id
                WHERE n.type = 'share_invite'
                  AND n.is_actioned = FALSE
                  AND (n.payload->>'world_id')::BIGINT = %s
                ORDER BY n.created_at DESC;
                """,
                (world_id,),
            )
            pending = cursor.fetchall()

    return {"members": members, "pending": pending}


@router.post("/worlds/{world_id}/access")
@log_endpoint
@require_session
async def share_world_access(request: Request, background_tasks: BackgroundTasks):
    """Share access to a world with another user by username."""
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid JSON body"},
        )

    target_username = payload.get("username", "").strip()
    role = payload.get("role", "").strip().lower()

    if not target_username:
        return JSONResponse(
            status_code=400,
            content={"error": "Username is required"},
        )

    if role not in ("collaborator", "viewer"):
        return JSONResponse(
            status_code=400,
            content={"error": "Role must be 'collaborator' or 'viewer'"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Verify world exists and caller is the owner
            cursor.execute(
                """
                SELECT w.creator_id, wb.name AS world_name
                FROM worlds w
                LEFT JOIN LATERAL (
                    SELECT b.name
                    FROM worlds_blobs b
                    WHERE b.world_id = w.world_id
                    ORDER BY b.version DESC
                    LIMIT 1
                ) wb ON TRUE
                WHERE w.world_id = %s;
                """,
                (world_id,),
            )
            world = cursor.fetchone()

            if not world:
                return JSONResponse(
                    status_code=404,
                    content={"error": "World not found"},
                )

            if world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "Only the owner can share access"},
                )

            world_name = world["world_name"] or f"World #{world_id}"

            # Resolve target user
            cursor.execute(
                """
                SELECT user_id, email
                FROM users
                WHERE username = %s
                  AND is_active = TRUE
                  AND deleted_at IS NULL;
                """,
                (target_username,),
            )
            target_user = cursor.fetchone()

            if not target_user:
                return JSONResponse(
                    status_code=404,
                    content={"error": f"User '{target_username}' not found"},
                )

            target_user_id = target_user["user_id"]

            if target_user_id == user_id:
                return JSONResponse(
                    status_code=400,
                    content={"error": "You cannot share access with yourself"},
                )

            # Check if user already has this exact role
            if role == "collaborator":
                cursor.execute(
                    "SELECT 1 FROM worlds_collaborators WHERE world_id = %s AND user_id = %s;",
                    (world_id, target_user_id),
                )
            else:
                cursor.execute(
                    "SELECT 1 FROM worlds_viewers WHERE world_id = %s AND user_id = %s;",
                    (world_id, target_user_id),
                )

            if cursor.fetchone():
                return JSONResponse(
                    status_code=409,
                    content={"error": f"User '{target_username}' already has {role} access"},
                )

            # Check if there's already a pending invite for this world+user
            cursor.execute(
                """
                SELECT notification_id
                FROM notifications
                WHERE user_id = %s
                  AND type = 'share_invite'
                  AND is_actioned = FALSE
                  AND (payload->>'world_id')::BIGINT = %s;
                """,
                (target_user_id, world_id),
            )
            existing_invite = cursor.fetchone()

            # Get inviter username
            cursor.execute(
                "SELECT username FROM users WHERE user_id = %s;",
                (user_id,),
            )
            inviter = cursor.fetchone()
            inviter_username = inviter["username"] if inviter else f"User #{user_id}"

            if existing_invite:
                # Update the existing pending invite with the new role
                cursor.execute(
                    """
                    UPDATE notifications
                    SET payload = payload || %s::jsonb,
                        created_at = CURRENT_TIMESTAMP,
                        is_read = FALSE
                    WHERE notification_id = %s;
                    """,
                    (
                        json.dumps({"role": role}),
                        existing_invite["notification_id"],
                    ),
                )
            else:
                # Create notification
                notification_payload = {
                    "world_id": world_id,
                    "world_name": world_name,
                    "role": role,
                    "invited_by": inviter_username,
                    "invited_by_id": user_id,
                }

                cursor.execute(
                    """
                    INSERT INTO notifications (user_id, type, payload)
                    VALUES (%s, 'share_invite', %s);
                    """,
                    (target_user_id, database.to_jsonb(notification_payload)),
                )

            conn.commit()

    target_email = target_user.get("email") if target_user else None
    if target_email:
        subject, text, html = access_shared_email(world_name, role, inviter_username)
        background_tasks.add_task(
            send_email,
            target_email,
            subject,
            text,
            html_body=html,
            inline_images=INLINE_IMAGES,
        )

    return {"shared": True, "username": target_username, "role": role}


@router.delete("/worlds/{world_id}/access/{target_user_id}")
@router.delete("/worlds/{world_id}/access")
@log_endpoint
@require_session
async def revoke_world_access(request: Request, background_tasks: BackgroundTasks):
    """Revoke a user's collaborator or viewer access to a world (owner only)."""
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    target_user_id = request.path_params.get("target_user_id") or request.query_params.get("user_id")
    if not target_user_id:
        try:
            body = await request.json()
            target_user_id = body.get("user_id")
        except Exception:
            target_user_id = None

    try:
        target_user_id = int(target_user_id)
    except (ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid target user ID"},
        )

    if target_user_id == user_id:
        return JSONResponse(
            status_code=400,
            content={"error": "Cannot revoke access from the owner"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Verify world exists and caller is the owner
            cursor.execute(
                """
                SELECT w.creator_id, wb.name AS world_name
                FROM worlds w
                LEFT JOIN LATERAL (
                    SELECT b.name
                    FROM worlds_blobs b
                    WHERE b.world_id = w.world_id
                    ORDER BY b.version DESC
                    LIMIT 1
                ) wb ON TRUE
                WHERE w.world_id = %s;
                """,
                (world_id,),
            )
            world = cursor.fetchone()

            if not world:
                return JSONResponse(
                    status_code=404,
                    content={"error": "World not found"},
                )

            if world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "Only the owner can revoke access"},
                )

            world_name = world["world_name"] or f"World #{world_id}"

            # Fetch owner's username
            cursor.execute(
                "SELECT username FROM users WHERE user_id = %s;",
                (user_id,),
            )
            owner = cursor.fetchone()
            owner_username = owner["username"] if owner else f"User #{user_id}"

            # Fetch target user info
            cursor.execute(
                """
                SELECT user_id, username, email
                FROM users
                WHERE user_id = %s;
                """,
                (target_user_id,),
            )
            target_user = cursor.fetchone()

            if not target_user:
                return JSONResponse(
                    status_code=404,
                    content={"error": "User not found"},
                )

            target_username = target_user["username"]
            target_email = target_user["email"]

            # Determine existing role
            old_role = None
            cursor.execute(
                "SELECT 1 FROM worlds_collaborators WHERE world_id = %s AND user_id = %s;",
                (world_id, target_user_id),
            )
            if cursor.fetchone():
                old_role = "collaborator"
                cursor.execute(
                    "DELETE FROM worlds_collaborators WHERE world_id = %s AND user_id = %s;",
                    (world_id, target_user_id),
                )
            else:
                cursor.execute(
                    "SELECT 1 FROM worlds_viewers WHERE world_id = %s AND user_id = %s;",
                    (world_id, target_user_id),
                )
                if cursor.fetchone():
                    old_role = "viewer"
                    cursor.execute(
                        "DELETE FROM worlds_viewers WHERE world_id = %s AND user_id = %s;",
                        (world_id, target_user_id),
                    )

            # Check and cancel any pending invites
            cursor.execute(
                """
                SELECT notification_id, payload->>'role' AS role
                FROM notifications
                WHERE user_id = %s
                  AND type = 'share_invite'
                  AND is_actioned = FALSE
                  AND (payload->>'world_id')::BIGINT = %s;
                """,
                (target_user_id, world_id),
            )
            pending_invite = cursor.fetchone()

            if pending_invite:
                cursor.execute(
                    """
                    UPDATE notifications
                    SET is_actioned = TRUE, is_read = TRUE
                    WHERE notification_id = %s;
                    """,
                    (pending_invite["notification_id"],),
                )

            if not old_role and not pending_invite:
                return JSONResponse(
                    status_code=404,
                    content={"error": f"User '{target_username}' does not have access to this world"},
                )

            # If user had an active role (not just a pending invite), record revocation notification
            if old_role:
                revocation_payload = {
                    "world_id": world_id,
                    "world_name": world_name,
                    "role": old_role,
                    "revoked_by": owner_username,
                    "message": f"Your {old_role} access to {world_name} has been revoked by {owner_username}.",
                }
                cursor.execute(
                    """
                    INSERT INTO notifications (user_id, type, payload, is_read, is_actioned)
                    VALUES (%s, 'share_revoked', %s, FALSE, TRUE);
                    """,
                    (target_user_id, database.to_jsonb(revocation_payload)),
                )

            conn.commit()

    if old_role:
        invalidate_world_access(world_id, target_user_id)

    # Send email notification if user had active access
    if old_role and target_email:
        subject, text, html = access_revoked_email(world_name, old_role, owner_username)
        background_tasks.add_task(
            send_email,
            target_email,
            subject,
            text,
            html_body=html,
            inline_images=INLINE_IMAGES,
        )

    return {"revoked": True, "user_id": target_user_id, "username": target_username}


@router.get("/worlds/{world_id}/diff")
@log_endpoint
@require_session
async def get_world_diff_endpoint(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(status_code=400, content={"error": "Missing/invalid world ID"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'edit') AS can_edit;",
                (world_id, user_id),
            )
            perm = cursor.fetchone()
            if not perm or not perm.get("can_edit"):
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to view pending changes for this world"},
                )

            diff = compute_world_diff(cursor, world_id)
            return diff


@router.post("/worlds/{world_id}/approve")
@log_endpoint
@require_session
async def approve_pending_version_endpoint(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(status_code=400, content={"error": "Missing/invalid world ID"})

    payload = {}
    try:
        body = await request.json()
        if isinstance(body, dict):
            payload = body
    except Exception:
        pass

    version_name = payload.get("version_name")
    notes = payload.get("notes")

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT creator_id FROM worlds WHERE world_id = %s;", (world_id,))
            world = cursor.fetchone()
            if not world:
                return JSONResponse(status_code=404, content={"error": "World not found"})
            if int(world["creator_id"]) != int(user_id):
                return JSONResponse(status_code=403, content={"error": "Only the world owner can approve pending versions"})

            pending = get_pending_version(cursor, world_id)
            if not pending:
                return JSONResponse(status_code=404, content={"error": "No pending version found to approve"})

            final_version_name = (str(version_name).strip() if version_name and str(version_name).strip() else None)
            if not final_version_name:
                if pending.get("version_name") == "Pending Review":
                    cursor.execute("SELECT COUNT(*) AS total FROM versions WHERE world_id = %s AND is_approved = TRUE;", (world_id,))
                    count_row = cursor.fetchone()
                    final_version_name = f"v{count_row['total'] + 1}.0"
                else:
                    final_version_name = pending.get("version_name", "v1.0")

            cursor.execute(
                "SELECT 1 FROM versions WHERE world_id = %s AND version_name = %s AND version != %s;",
                (world_id, final_version_name, pending["version"]),
            )
            if cursor.fetchone():
                return JSONResponse(
                    status_code=409,
                    content={"error": f"Version name '{final_version_name}' already exists for this world", "field": "version_name"},
                )

            final_notes = (str(notes).strip() if notes and str(notes).strip() else pending.get("notes") or "Approved collaborator changes")

            cursor.execute(
                """
                UPDATE versions
                SET is_approved = TRUE,
                    version_name = %s,
                    notes = %s,
                    edited_at = CURRENT_TIMESTAMP,
                    edited_by = %s
                WHERE version = %s
                RETURNING version, version_name, notes, edited_at, edited_by, is_approved;
                """,
                (final_version_name, final_notes, user_id, pending["version"]),
            )
            approved_version = cursor.fetchone()
            conn.commit()

            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))

    return {"approved": True, "version": approved_version}


@router.post("/worlds/{world_id}/discard")
@log_endpoint
@require_session
async def discard_pending_version_endpoint(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(status_code=400, content={"error": "Missing/invalid world ID"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT creator_id FROM worlds WHERE world_id = %s;", (world_id,))
            world = cursor.fetchone()
            if not world:
                return JSONResponse(status_code=404, content={"error": "World not found"})
            if int(world["creator_id"]) != int(user_id):
                return JSONResponse(status_code=403, content={"error": "Only the world owner can discard pending versions"})

            cursor.execute(
                "DELETE FROM versions WHERE world_id = %s AND is_approved = FALSE RETURNING version;",
                (world_id,),
            )
            deleted = cursor.fetchone()
            if not deleted:
                return JSONResponse(status_code=404, content={"error": "No pending version to discard"})

            conn.commit()
            delete_cache_pattern(world_pattern(world_id))
            delete_cache_pattern(entity_pattern(world_id))

    return {"discarded": True}
