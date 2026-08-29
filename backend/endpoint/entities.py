from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from endpoint.worlds import get_or_create_image_hash
from endpoint.relations import read_entity_relations_payload, sync_entity_relations
from utils.logger import log_endpoint
from utils.session import require_session


router = APIRouter()

# Offered in the picker, but a world can invent whatever it needs beyond these.
ENTITY_TYPES = (
    "character",
    "location",
    "faction",
    "item",
    "event",
    "concept",
)

MAX_ENTITY_TYPE_LENGTH = 40

MAX_IMAGES = 10


def normalise_entity_type(value: object) -> str | None:
    """Fold a type down to its stored form, or None if it is unusable.

    Case and surrounding space are dropped so "Spaceship", "spaceship " and
    "SPACESHIP" cannot become three types that filters treat as unrelated.
    """
    if not isinstance(value, str):
        return None

    folded = " ".join(value.split()).lower()
    if not folded or len(folded) > MAX_ENTITY_TYPE_LENGTH:
        return None

    return folded

DEFAULT_LIMIT = 50
MAX_LIMIT = 200


LATEST_ENTITY_BLOB = """
    LEFT JOIN LATERAL (
        SELECT eb.name, eb.description, eb.tags, eb.entity_type, eb.is_active,
               eb.version
        FROM entities_blobs eb
        WHERE eb.entity_id = e.entity_id
          AND eb.version <= %s
        ORDER BY eb.version DESC
        LIMIT 1
    ) eb ON TRUE
"""


def latest_world_version(cursor, world_id: int) -> int | None:
    cursor.execute(
        """
        SELECT version
        FROM versions
        WHERE world_id = %s
        ORDER BY version DESC
        LIMIT 1;
        """,
        (world_id,),
    )
    row = cursor.fetchone()
    return row["version"] if row else None


def entity_images(cursor, entity_id: int, version: int) -> list[dict]:
    cursor.execute(
        """
        SELECT img.image_hash, img.image_url, img.caption, img.alt
        FROM entities_images ei
                 INNER JOIN images img ON img.image_hash = ei.image_hash
        WHERE ei.entity_id = %s
          AND ei.version <= %s
        ORDER BY ei.entity_image_id;
        """,
        (entity_id, version),
    )
    return cursor.fetchall()


def entity_relations(cursor, world_id: int, entity_id: int, version: int) -> list[dict]:
    """Return active relations and their opposite entity at a world version."""
    cursor.execute(
        """
        SELECT er.relation_id,
               er.entity_1,
               er.entity_2,
               CASE
                   WHEN er.entity_1 = %s THEN er.entity_2
                   ELSE er.entity_1
               END AS related_entity_id,
               relation_blob.relation_type,
               relation_blob.directed,
               relation_blob.color,
               relation_blob.version AS blob_version,
               related_blob.name AS related_entity_name,
               related_blob.entity_type AS related_entity_type
        FROM entities_relations er
        JOIN LATERAL (
            SELECT erb.relation_type,
                   erb.directed,
                   erb.color,
                   erb.is_active,
                   erb.version
            FROM entities_relations_blobs erb
            WHERE erb.relation_id = er.relation_id
              AND erb.version <= %s
            ORDER BY erb.version DESC
            LIMIT 1
        ) relation_blob ON TRUE
        JOIN entities related_entity
          ON related_entity.entity_id = CASE
              WHEN er.entity_1 = %s THEN er.entity_2
              ELSE er.entity_1
          END
         AND related_entity.world_id = er.world_id
        JOIN LATERAL (
            SELECT eb.name, eb.entity_type, eb.is_active
            FROM entities_blobs eb
            WHERE eb.entity_id = related_entity.entity_id
              AND eb.version <= %s
            ORDER BY eb.version DESC
            LIMIT 1
        ) related_blob ON TRUE
        WHERE er.world_id = %s
          AND (er.entity_1 = %s OR er.entity_2 = %s)
          AND relation_blob.is_active
          AND related_blob.is_active
        ORDER BY relation_blob.relation_type,
                 related_blob.name,
                 er.relation_id;
        """,
        (entity_id, version, entity_id, version, world_id, entity_id, entity_id),
    )
    return cursor.fetchall()


def read_entity_payload(payload: dict) -> tuple[dict | None, str | None]:
    if not isinstance(payload, dict):
        return None, "Invalid request payload format"

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        return None, "name cannot be empty"

    entity_type = normalise_entity_type(payload.get("entity_type"))
    if not entity_type:
        return None, (
            "entity_type cannot be empty and must be at most "
            f"{MAX_ENTITY_TYPE_LENGTH} characters"
        )

    description = payload.get("description", "")
    if not isinstance(description, str):
        return None, "description must be a string"

    tags = payload.get("tags", [])
    if not isinstance(tags, list):
        return None, "tags must be a list"

    images = payload.get("images", [])
    if not isinstance(images, list):
        return None, "images must be a list"
    if len(images) > MAX_IMAGES:
        return None, f"at most {MAX_IMAGES} images are allowed"
    for image in images:
        if not isinstance(image, str) or not image.strip():
            return None, "each image must be a non-empty URL"

    return {
        "name": name.strip(),
        "entity_type": entity_type,
        "description": description,
        "tags": tags,
        "images": [image.strip() for image in images],
    }, None


@router.post("/worlds/{world_id}/entities")
@log_endpoint
@require_session
async def create_entity(request: Request):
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

    entity, error = read_entity_payload(payload)
    if error:
        return JSONResponse(status_code=400, content={"error": error})
    requested_relations = None
    if "relations" in payload:
        requested_relations, error = read_entity_relations_payload(payload["relations"])
        if error:
            return JSONResponse(status_code=400, content={"error": error})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT can_edit_world(%s, %s) AS allowed;", (world_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            version = latest_world_version(cursor, world_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to attach the entity to"},
                )

            cursor.execute(
                """
                INSERT INTO entities (world_id)
                VALUES (%s)
                RETURNING entity_id, world_id, created_at, updated_at;
                """,
                (world_id,),
            )
            entity_meta = cursor.fetchone()
            if not entity_meta:
                return JSONResponse(
                    status_code=500,
                    content={"error": "Unable to create the entity"},
                )
            entity_id = entity_meta["entity_id"]

            cursor.execute(
                """
                INSERT INTO entities_blobs (entity_id, version, name, description,
                                            tags, entity_type, is_active)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                RETURNING name, description, tags, entity_type, is_active;
                """,
                (
                    entity_id,
                    version,
                    entity["name"],
                    entity["description"],
                    database.to_jsonb(entity["tags"]),
                    entity["entity_type"],
                ),
            )
            entity_blob = cursor.fetchone()

            for image_url in entity["images"]:
                image_hash = get_or_create_image_hash(cursor, image_url, user_id)
                if not image_hash:
                    continue
                cursor.execute(
                    """
                    INSERT INTO entities_images (entity_id, version, image_hash)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (entity_id, version, image_hash) DO NOTHING;
                    """,
                    (entity_id, version, image_hash),
                )

            if requested_relations is not None:
                try:
                    sync_entity_relations(
                        cursor,
                        world_id,
                        entity_id,
                        version,
                        requested_relations,
                    )
                except ValueError as relation_error:
                    conn.rollback()
                    return JSONResponse(
                        status_code=400,
                        content={"error": str(relation_error)},
                    )

            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )

            images = entity_images(cursor, entity_id, version)
            cursor.execute("SELECT username FROM users WHERE user_id = %s;", (user_id,))
            user_row = cursor.fetchone()
            creator_username = user_row["username"] if user_row else None
            conn.commit()

    return {
        "entity": {
            "entity_id": entity_id,
            "world_id": entity_meta["world_id"],
            "version": version,
            "name": entity_blob["name"],
            "description": entity_blob["description"],
            "tags": entity_blob["tags"],
            "entity_type": entity_blob["entity_type"],
            "is_active": entity_blob["is_active"],
            "images": images,
            "creator_id": user_id,
            "creator_username": creator_username,
            "created_at": entity_meta["created_at"],
            "updated_at": entity_meta["updated_at"],
        }
    }


@router.get("/worlds/{world_id}/entities")
@log_endpoint
@require_session
async def list_entities(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    requested_type = request.query_params.get("entity_type") or ""
    entity_type = normalise_entity_type(requested_type) or "" if requested_type.strip() else ""
    if requested_type.strip() and not entity_type:
        return JSONResponse(
            status_code=400,
            content={
                "error": (
                    "entity_type must be at most "
                    f"{MAX_ENTITY_TYPE_LENGTH} characters"
                )
            },
        )

    try:
        limit = min(int(request.query_params.get("limit") or DEFAULT_LIMIT), MAX_LIMIT)
        offset = int(request.query_params.get("offset") or 0)
        if limit < 1 or offset < 0:
            raise ValueError
        requested_version = request.query_params.get("version")
        requested_version = int(requested_version) if requested_version else None
    except (ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid limit, offset or version"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT can_view_world(%s, %s) AS allowed;", (world_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            version = requested_version
            if version is None:
                version = latest_world_version(cursor, world_id)
            if version is None:
                return {"entities": [], "version": None}

            cursor.execute(
                f"""
                SELECT e.entity_id,
                       e.created_at,
                       e.updated_at,
                       eb.name,
                       eb.description,
                       eb.tags,
                       eb.entity_type,
                       eb.version AS blob_version,
                       v.edited_by AS creator_id,
                       u.username AS creator_username

                FROM entities e

                {LATEST_ENTITY_BLOB}
                LEFT JOIN versions v ON v.version = eb.version
                LEFT JOIN users u ON u.user_id = v.edited_by

                WHERE e.world_id = %s
                  AND eb.is_active
                  AND (%s = '' OR eb.entity_type = %s)

                ORDER BY eb.entity_type, eb.name, e.entity_id

                LIMIT %s OFFSET %s
                """,
                (version, world_id, entity_type, entity_type, limit, offset),
            )
            entities = cursor.fetchall()

            for entity in entities:
                entity["images"] = entity_images(cursor, entity["entity_id"], version)

    return {"entities": entities, "version": version}


def load_entity(cursor, world_id: int, entity_id: int, version: int) -> dict | None:
    """Reads an entity as it stands at a version, or None if it is not there."""
    cursor.execute(
        f"""
        SELECT e.entity_id,
               e.world_id,
               e.created_at,
               e.updated_at,
               eb.name,
               eb.description,
               eb.tags,
               eb.entity_type,
               eb.is_active,
               eb.version AS blob_version,
               v.edited_by AS creator_id,
               u.username AS creator_username

        FROM entities e

        {LATEST_ENTITY_BLOB}
        LEFT JOIN versions v ON v.version = eb.version
        LEFT JOIN users u ON u.user_id = v.edited_by

        WHERE e.entity_id = %s
          AND e.world_id = %s
        """,
        (version, entity_id, world_id),
    )
    entity = cursor.fetchone()

    if not entity or entity["name"] is None:
        return None

    entity["images"] = entity_images(cursor, entity_id, version)
    return entity


@router.get("/worlds/{world_id}/entities/{entity_id}")
@log_endpoint
@require_session
async def get_entity(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world or entity ID"},
        )

    try:
        requested_version = request.query_params.get("version")
        requested_version = int(requested_version) if requested_version else None
    except (ValueError, TypeError):
        return JSONResponse(status_code=400, content={"error": "Invalid version"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT can_view_entity(%s, %s) AS allowed;", (entity_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            version = requested_version
            if version is None:
                version = latest_world_version(cursor, world_id)
            if version is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the entity"},
                )

            entity = load_entity(cursor, world_id, entity_id, version)

            can_delete = False
            if entity and entity["is_active"] and requested_version is None:
                cursor.execute(
                    "SELECT can_delete_entity(%s, %s) AS allowed;",
                    (entity_id, user_id),
                )
                delete_permission = cursor.fetchone()
                can_delete = bool(
                    delete_permission and delete_permission["allowed"]
                )

    if not entity or not entity["is_active"]:
        return JSONResponse(
            status_code=404,
            content={"error": "Unable to find the entity"},
        )

    return {"entity": entity, "version": version, "can_delete": can_delete}


@router.get("/worlds/{world_id}/entities/{entity_id}/relations")
@log_endpoint
@require_session
async def list_entity_relations(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
        requested_version = request.query_params.get("version")
        requested_version = int(requested_version) if requested_version else None
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world, entity or version"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT can_view_entity(%s, %s) AS allowed;",
                (entity_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this entity"},
                )

            version = requested_version
            if version is None:
                version = latest_world_version(cursor, world_id)
            if version is None:
                return {"relations": [], "version": None}

            current = load_entity(cursor, world_id, entity_id, version)
            if not current or not current["is_active"]:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the entity"},
                )

            relations = entity_relations(cursor, world_id, entity_id, version)

    return {"relations": relations, "version": version}


@router.get("/worlds/{world_id}/entities/{entity_id}/versions")
@log_endpoint
@require_session
async def list_entity_versions(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world or entity ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT can_view_entity(%s, %s) AS allowed;", (entity_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            cursor.execute(
                """
                WITH world_versions AS (
                    SELECT v.version,
                           v.version_name,
                           v.notes,
                           v.edited_at,
                           v.edited_by,
                           v.world_id,
                           ROW_NUMBER() OVER (ORDER BY v.version ASC) AS version_number
                    FROM versions v
                    WHERE v.world_id = %s
                )
                SELECT wv.version,
                       wv.version_number,
                       wv.version_name,
                       wv.notes,
                       wv.edited_at,
                       wv.edited_by,
                       u.username AS edited_by_username,
                       eb.name AS snapshot_name,
                       eb.description AS snapshot_description,
                       eb.tags AS snapshot_tags,
                       eb.entity_type AS snapshot_entity_type,
                       eb.is_active
                FROM world_versions wv
                JOIN entities_blobs eb ON eb.version = wv.version AND eb.entity_id = %s
                LEFT JOIN users u ON u.user_id = wv.edited_by
                ORDER BY wv.version DESC;
                """,
                (world_id, entity_id),
            )
            versions = cursor.fetchall()
            for v in versions:
                v["images"] = entity_images(cursor, entity_id, v["version"])

            cursor.execute("SELECT COUNT(*) AS total_count FROM versions WHERE world_id = %s;", (world_id,))
            count_res = cursor.fetchone()
            total_world_versions = count_res["total_count"] if count_res else len(versions)

    return {"versions": versions, "total_world_versions": total_world_versions}


@router.patch("/worlds/{world_id}/entities/{entity_id}")
@log_endpoint
@require_session
async def update_entity(request: Request):
    """Edits an entity in the world's current version.

    Permission follows the world, not the entity: whoever wrote it originally
    has no standing here once they are no longer a creator or collaborator.
    """
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world or entity ID"},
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

    requested_relations = None
    if "relations" in payload:
        requested_relations, error = read_entity_relations_payload(payload["relations"])
        if error:
            return JSONResponse(status_code=400, content={"error": error})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT can_edit_entity(%s, %s) AS allowed;", (entity_id, user_id))
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            version = latest_world_version(cursor, world_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to edit"},
                )

            current = load_entity(cursor, world_id, entity_id, version)
            if not current or not current["is_active"]:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the entity"},
                )

            # Merge onto what is already there so a partial body only moves the
            # fields it names, then validate the whole thing as one entity.
            merged = {
                "name": payload.get("name", current["name"]),
                "entity_type": payload.get("entity_type", current["entity_type"]),
                "description": payload.get("description", current["description"]),
                "tags": payload.get("tags", current["tags"]),
                "images": payload.get(
                    "images", [image["image_url"] for image in current["images"]]
                ),
            }

            entity, error = read_entity_payload(merged)
            if error:
                return JSONResponse(status_code=400, content={"error": error})

            cursor.execute(
                """
                INSERT INTO entities_blobs (entity_id, version, name, description,
                                            tags, entity_type, is_active)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                ON CONFLICT (entity_id, version) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    tags = EXCLUDED.tags,
                    entity_type = EXCLUDED.entity_type,
                    is_active = EXCLUDED.is_active
                RETURNING name, description, tags, entity_type, is_active;
                """,
                (
                    entity_id,
                    version,
                    entity["name"],
                    entity["description"],
                    database.to_jsonb(entity["tags"]),
                    entity["entity_type"],
                ),
            )

            if "images" in payload:
                # The row set for this version is replaced wholesale; earlier
                # versions keep the pictures they were saved with.
                cursor.execute(
                    """
                    DELETE FROM entities_images
                    WHERE entity_id = %s
                      AND version = %s;
                    """,
                    (entity_id, version),
                )
                for image_url in entity["images"]:
                    image_hash = get_or_create_image_hash(cursor, image_url, user_id)
                    if not image_hash:
                        continue
                    cursor.execute(
                        """
                        INSERT INTO entities_images (entity_id, version, image_hash)
                        VALUES (%s, %s, %s)
                        ON CONFLICT (entity_id, version, image_hash) DO NOTHING;
                        """,
                        (entity_id, version, image_hash),
                    )

            if requested_relations is not None:
                try:
                    sync_entity_relations(
                        cursor,
                        world_id,
                        entity_id,
                        version,
                        requested_relations,
                    )
                except ValueError as relation_error:
                    conn.rollback()
                    return JSONResponse(
                        status_code=400,
                        content={"error": str(relation_error)},
                    )

            cursor.execute(
                """
                UPDATE entities
                SET updated_at = CURRENT_TIMESTAMP
                WHERE entity_id = %s;
                """,
                (entity_id,),
            )
            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )

            updated = load_entity(cursor, world_id, entity_id, version)
            conn.commit()

    return {"entity": updated, "version": version}


@router.delete("/worlds/{world_id}/entities/{entity_id}")
@log_endpoint
@require_session
async def delete_entity(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world or entity ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT can_delete_entity(%s, %s) AS allowed;",
                (entity_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to delete this entity"},
                )

            version = latest_world_version(cursor, world_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to delete the entity from"},
                )

            current = load_entity(cursor, world_id, entity_id, version)
            if not current or not current["is_active"]:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the entity"},
                )

            cursor.execute(
                """
                INSERT INTO entities_blobs (entity_id, version, name, description, tags, entity_type, is_active)
                VALUES (%s, %s, %s, %s, %s, %s, FALSE)
                ON CONFLICT (entity_id, version) DO UPDATE SET is_active = FALSE;
                """,
                (
                    entity_id,
                    version,
                    current["name"],
                    current["description"],
                    database.to_jsonb(current["tags"]),
                    current["entity_type"],
                ),
            )
            cursor.execute(
                """
                INSERT INTO entities_relations_blobs (
                    relation_id, version, relation_type, directed, color, is_active
                )
                SELECT er.relation_id,
                       %s,
                       current.relation_type,
                       current.directed,
                       current.color,
                       FALSE
                FROM entities_relations er
                JOIN LATERAL (
                    SELECT rb.relation_type,
                           rb.directed,
                           rb.color,
                           rb.is_active
                    FROM entities_relations_blobs rb
                    WHERE rb.relation_id = er.relation_id
                      AND rb.version <= %s
                    ORDER BY rb.version DESC
                    LIMIT 1
                ) current ON TRUE
                WHERE er.world_id = %s
                  AND (er.entity_1 = %s OR er.entity_2 = %s)
                  AND current.is_active
                ON CONFLICT (relation_id, version) DO UPDATE SET is_active = FALSE;
                """,
                (version, version, world_id, entity_id, entity_id),
            )
            cursor.execute(
                """
                UPDATE entities_relations
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s
                  AND (entity_1 = %s OR entity_2 = %s);
                """,
                (world_id, entity_id, entity_id),
            )
            cursor.execute(
                """
                UPDATE entities
                SET updated_at = CURRENT_TIMESTAMP
                WHERE entity_id = %s;
                """,
                (entity_id,),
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

    return {"success": True}
