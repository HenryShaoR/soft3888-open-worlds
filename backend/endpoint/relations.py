from services.versions import read_snapshot
from services.versions import version_transaction, version_errors, touch_version, read_context
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.cache import delete_cache_pattern, entity_pattern, world_pattern
from utils.logger import log_endpoint
from utils.session import require_session
from services.versions import (
    get_target_edit_version,
    parse_requested_version,
    resolve_world_version,
)


router = APIRouter()

MAX_RELATION_TYPE_LENGTH = 80
MAX_RELATIONS_PER_ENTITY = 50
DEFAULT_RELATION_COLOR = 0x8D74FF
MAX_RGB_COLOR = 0xFFFFFF


def read_relation_payload(payload: object) -> tuple[dict | None, str | None]:
    """Validate and normalise the fields needed to create one relation."""
    if not isinstance(payload, dict):
        return None, "Invalid request payload format"

    entity_1 = payload.get("entity_1")
    entity_2 = payload.get("entity_2")
    if (
        not isinstance(entity_1, int)
        or isinstance(entity_1, bool)
        or not isinstance(entity_2, int)
        or isinstance(entity_2, bool)
        or entity_1 < 1
        or entity_2 < 1
    ):
        return None, "entity_1 and entity_2 must be positive integer IDs"
    if entity_1 == entity_2:
        return None, "a relation must connect two different entities"

    relation_type = payload.get("relation_type")
    if not isinstance(relation_type, str) or not relation_type.strip():
        return None, "relation_type cannot be empty"
    relation_type = " ".join(relation_type.split())
    if len(relation_type) > MAX_RELATION_TYPE_LENGTH:
        return None, (
            "relation_type must be at most "
            f"{MAX_RELATION_TYPE_LENGTH} characters"
        )

    directed = payload.get("directed", False)
    if not isinstance(directed, bool):
        return None, "directed must be a boolean"

    color = payload.get("color", DEFAULT_RELATION_COLOR)
    if (
        not isinstance(color, int)
        or isinstance(color, bool)
        or color < 0
        or color > MAX_RGB_COLOR
    ):
        return None, "color must be an RGB integer from 0 to 16777215"

    return {
        "entity_1": entity_1,
        "entity_2": entity_2,
        "relation_type": relation_type,
        "directed": directed,
        "color": color,
    }, None


def read_entity_relations_payload(
    payload: object,
) -> tuple[list[dict] | None, str | None]:
    """Validate the relation list embedded in an entity create/edit request."""
    if not isinstance(payload, list):
        return None, "relations must be a list"
    if len(payload) > MAX_RELATIONS_PER_ENTITY:
        return None, f"at most {MAX_RELATIONS_PER_ENTITY} relations are allowed"

    cleaned: list[dict] = []
    seen_relation_ids: set[int] = set()

    for index, item in enumerate(payload):
        if not isinstance(item, dict):
            return None, f"relations[{index}] must be an object"

        relation_id = item.get("relation_id")
        if relation_id is not None:
            if (
                not isinstance(relation_id, int)
                or isinstance(relation_id, bool)
                or relation_id < 1
            ):
                return None, f"relations[{index}].relation_id must be a positive integer"
            if relation_id in seen_relation_ids:
                return None, f"relation_id {relation_id} is duplicated"
            seen_relation_ids.add(relation_id)

        other_entity_id = item.get("other_entity_id")
        direction = item.get("direction", "outgoing")
        if relation_id is None:
            if (
                not isinstance(other_entity_id, int)
                or isinstance(other_entity_id, bool)
                or other_entity_id < 1
            ):
                return None, (
                    f"relations[{index}].other_entity_id must be a positive integer"
                )
            if direction not in ("outgoing", "incoming"):
                return None, (
                    f"relations[{index}].direction must be outgoing or incoming"
                )

        relation_type = item.get("relation_type")
        if not isinstance(relation_type, str) or not relation_type.strip():
            return None, f"relations[{index}].relation_type cannot be empty"
        relation_type = " ".join(relation_type.split())
        if len(relation_type) > MAX_RELATION_TYPE_LENGTH:
            return None, (
                f"relations[{index}].relation_type must be at most "
                f"{MAX_RELATION_TYPE_LENGTH} characters"
            )

        directed = item.get("directed", False)
        if not isinstance(directed, bool):
            return None, f"relations[{index}].directed must be a boolean"

        color = item.get("color", DEFAULT_RELATION_COLOR)
        if (
            not isinstance(color, int)
            or isinstance(color, bool)
            or color < 0
            or color > MAX_RGB_COLOR
        ):
            return None, (
                f"relations[{index}].color must be an RGB integer from 0 to 16777215"
            )

        cleaned.append(
            {
                "relation_id": relation_id,
                "other_entity_id": other_entity_id,
                "direction": direction,
                "relation_type": relation_type,
                "directed": directed,
                "color": color,
            }
        )

    return cleaned, None


def load_active_entity_relations(
    cursor,
    world_id: int,
    entity_id: int,
    version: int,
) -> list[dict]:
    """Read every active edge touching an entity at a version."""
    cursor.execute(
        """
        SELECT er.relation_id,
               er.world_id,
               er.entity_1,
               er.entity_2,
               er.created_at,
               er.updated_at,
               erb.version AS blob_version,
               erb.relation_type,
               erb.directed,
               erb.color,
               erb.is_active,
               entity_1_blob.name AS entity_1_name,
               entity_1_blob.entity_type AS entity_1_type,
               entity_2_blob.name AS entity_2_name,
               entity_2_blob.entity_type AS entity_2_type
        FROM entities_relations er
        JOIN LATERAL (
            SELECT rb.version,
                   rb.relation_type,
                   rb.directed,
                   rb.color,
                   rb.is_active
            FROM entities_relations_blobs rb
            WHERE rb.relation_id = er.relation_id
              AND rb.version <= %s
            ORDER BY rb.version DESC
            LIMIT 1
        ) erb ON TRUE
        JOIN LATERAL (
            SELECT eb.name,
                   eb.entity_type,
                   eb.is_active
            FROM entities_blobs eb
            WHERE eb.entity_id = er.entity_1
              AND eb.version <= %s
            ORDER BY eb.version DESC
            LIMIT 1
        ) entity_1_blob ON TRUE
        JOIN LATERAL (
            SELECT eb.name,
                   eb.entity_type,
                   eb.is_active
            FROM entities_blobs eb
            WHERE eb.entity_id = er.entity_2
              AND eb.version <= %s
            ORDER BY eb.version DESC
            LIMIT 1
        ) entity_2_blob ON TRUE
        WHERE er.world_id = %s
          AND (er.entity_1 = %s OR er.entity_2 = %s)
          AND erb.is_active
          AND entity_1_blob.is_active
          AND entity_2_blob.is_active
        ORDER BY er.relation_id;
        """,
        (version, version, version, world_id, entity_id, entity_id),
    )
    relation_rows = cursor.fetchall()

    # Keep one response contract for every consumer of the entity-relations
    # endpoint.  The edit/detail pages use the two endpoint fields while the
    # Wiki graph wants the entity on the opposite end of the current node.
    for relation in relation_rows:
        # Sync unit-of-work callers only need relation content and may provide
        # a deliberately reduced row shape. API reads always include endpoints.
        if "entity_1" not in relation or "entity_2" not in relation:
            continue
        current_is_source = relation["entity_1"] == entity_id
        related_prefix = "entity_2" if current_is_source else "entity_1"
        relation["related_entity_id"] = relation[related_prefix]
        relation["related_entity_name"] = relation.get(f"{related_prefix}_name")
        relation["related_entity_type"] = relation.get(f"{related_prefix}_type")

    return relation_rows


def load_relation(
    cursor,
    world_id: int,
    relation_id: int,
    version: int,
) -> dict | None:
    """Read one relation as it stands at a version."""
    cursor.execute(
        """
        SELECT er.relation_id,
               er.world_id,
               er.entity_1,
               er.entity_2,
               er.created_at,
               er.updated_at,
               erb.version AS blob_version,
               erb.relation_type,
               erb.directed,
               erb.color,
               erb.is_active
        FROM entities_relations er
        JOIN LATERAL (
            SELECT rb.version,
                   rb.relation_type,
                   rb.directed,
                   rb.color,
                   rb.is_active
            FROM entities_relations_blobs rb
            WHERE rb.relation_id = er.relation_id
              AND rb.version <= %s
            ORDER BY rb.version DESC
            LIMIT 1
        ) erb ON TRUE
        WHERE er.world_id = %s
          AND er.relation_id = %s
          AND (SELECT is_active FROM entities_blobs WHERE entity_id = er.entity_1 AND version <= %s ORDER BY version DESC LIMIT 1)
          AND (SELECT is_active FROM entities_blobs WHERE entity_id = er.entity_2 AND version <= %s ORDER BY version DESC LIMIT 1);
        """,
        (version, world_id, relation_id, version, version),
    )
    return cursor.fetchone()


def sync_entity_relations(
    cursor,
    world_id: int,
    entity_id: int,
    version: int,
    requested_relations: list[dict],
) -> None:
    """Make an entity's active edges match a validated form submission."""
    current_relations = load_active_entity_relations(
        cursor, world_id, entity_id, version
    )
    current_by_id = {
        relation["relation_id"]: relation for relation in current_relations
    }

    requested_existing_ids = {
        relation["relation_id"]
        for relation in requested_relations
        if relation["relation_id"] is not None
    }
    unknown_ids = requested_existing_ids - set(current_by_id)
    if unknown_ids:
        raise ValueError(
            "Unknown or inactive relation IDs: "
            + ", ".join(str(value) for value in sorted(unknown_ids))
        )

    new_relations = [
        relation
        for relation in requested_relations
        if relation["relation_id"] is None
    ]
    other_entity_ids = {
        relation["other_entity_id"] for relation in new_relations
    }
    if entity_id in other_entity_ids:
        raise ValueError("an entity cannot be related to itself")

    if other_entity_ids:
        cursor.execute(
            """
            SELECT COUNT(*) AS active_count
            FROM entities e
            JOIN LATERAL (
                SELECT eb.is_active
                FROM entities_blobs eb
                WHERE eb.entity_id = e.entity_id
                  AND eb.version <= %s
                ORDER BY eb.version DESC
                LIMIT 1
            ) latest ON TRUE
            WHERE e.world_id = %s
              AND e.entity_id = ANY(%s)
              AND latest.is_active;
            """,
            (version, world_id, list(other_entity_ids)),
        )
        active_entities = cursor.fetchone()
        if (
            not active_entities
            or active_entities["active_count"] != len(other_entity_ids)
        ):
            raise ValueError(
                "Every related entity must exist, be active, and belong to this world"
            )

    for relation in requested_relations:
        relation_id = relation["relation_id"]
        if relation_id is not None:
            cursor.execute(
                """
                INSERT INTO entities_relations_blobs (
                    relation_id, version, relation_type, directed, color, is_active
                )
                VALUES (%s, %s, %s, %s, %s, TRUE)
                ON CONFLICT (relation_id, version) DO UPDATE SET
                    relation_type = EXCLUDED.relation_type,
                    directed = EXCLUDED.directed,
                    color = EXCLUDED.color,
                    is_active = TRUE;
                """,
                (
                    relation_id,
                    version,
                    relation["relation_type"],
                    relation["directed"],
                    relation["color"],
                ),
            )
            cursor.execute(
                """
                UPDATE entities_relations
                SET updated_at = CURRENT_TIMESTAMP
                WHERE relation_id = %s;
                """,
                (relation_id,),
            )
            continue

        if relation["direction"] == "incoming":
            entity_1, entity_2 = relation["other_entity_id"], entity_id
        else:
            entity_1, entity_2 = entity_id, relation["other_entity_id"]

        cursor.execute(
            """
            INSERT INTO entities_relations (world_id, entity_1, entity_2)
            VALUES (%s, %s, %s)
            RETURNING relation_id;
            """,
            (world_id, entity_1, entity_2),
        )
        created = cursor.fetchone()
        if not created:
            raise ValueError("Unable to create a relation")
        cursor.execute(
            """
            INSERT INTO entities_relations_blobs (
                relation_id, version, relation_type, directed, color, is_active
            )
            VALUES (%s, %s, %s, %s, %s, TRUE);
            """,
            (
                created["relation_id"],
                version,
                relation["relation_type"],
                relation["directed"],
                relation["color"],
            ),
        )

    for relation_id, relation in current_by_id.items():
        if relation_id in requested_existing_ids:
            continue
        cursor.execute(
            """
            INSERT INTO entities_relations_blobs (
                relation_id, version, relation_type, directed, color, is_active
            )
            VALUES (%s, %s, %s, %s, %s, FALSE)
            ON CONFLICT (relation_id, version) DO UPDATE SET is_active = FALSE;
            """,
            (
                relation_id,
                version,
                relation["relation_type"],
                relation["directed"],
                relation["color"],
            ),
        )
        cursor.execute(
            """
            UPDATE entities_relations
            SET updated_at = CURRENT_TIMESTAMP
            WHERE relation_id = %s;
            """,
            (relation_id,),
        )


@router.get("/worlds/{world_id}/entities/{entity_id}/relations")
@log_endpoint
@require_session
@version_errors
async def list_entity_relations(request: Request):
    """List the active edges touching an entity at a requested version."""
    user_id = request.state.user_id
    try:
        world_id = int(request.path_params["world_id"])
        entity_id = int(request.path_params["entity_id"])
        requested_version = parse_requested_version(request.query_params.get("version"))
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world, entity, or version"},
        )

    with read_snapshot() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_entity_access(%s, %s, 'view') AS allowed;",
                (entity_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this entity"},
                )

            version, err = resolve_world_version(cursor, world_id, user_id, requested_version)
            if err:
                return JSONResponse(status_code=403, content={"error": err})

            if version is None:
                return {"relations": [], "version": None}

            relations = load_active_entity_relations(
                cursor, world_id, entity_id, version
            )

    return {"relations": relations, "version": version}


@router.get("/worlds/{world_id}/relations")
@log_endpoint
@require_session
@version_errors
async def list_relations(request: Request):
    """List a world's active relations at a requested version."""
    user_id = request.state.user_id
    try:
        world_id = int(request.path_params["world_id"])
        requested_version = parse_requested_version(request.query_params.get("version"))
        requested_entity = request.query_params.get("entity_id")
        entity_id = int(requested_entity) if requested_entity else None
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world, entity, or version"},
        )

    with read_snapshot() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'view') AS allowed;",
                (world_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            version, err = resolve_world_version(cursor, world_id, user_id, requested_version)
            if err:
                return JSONResponse(status_code=403, content={"error": err})

            if version is None:
                return {"relations": [], "version": None}

            if requested_version is None:
                cursor.execute(
                    """
                    SELECT lr.relation_id,
                           lr.world_id,
                           lr.entity_1,
                           lr.entity_2,
                           lr.created_at,
                           lr.updated_at,
                           lr.blob_version,
                           lr.relation_type,
                           lr.directed,
                           lr.color,
                           lr.is_active
                    FROM latest_relations lr
                    WHERE lr.world_id = %s
                      AND (%s::BIGINT IS NULL OR lr.entity_1 = %s OR lr.entity_2 = %s)
                      AND lr.is_active
                    ORDER BY lr.relation_id;
                    """,
                    (world_id, entity_id, entity_id, entity_id),
                )
            else:
                cursor.execute(
                    """
                    SELECT er.relation_id,
                           er.world_id,
                           er.entity_1,
                           er.entity_2,
                           er.created_at,
                           er.updated_at,
                           erb.version AS blob_version,
                           erb.relation_type,
                           erb.directed,
                           erb.color,
                           erb.is_active
                    FROM entities_relations er
                    JOIN LATERAL (
                        SELECT rb.version,
                               rb.relation_type,
                               rb.directed,
                               rb.color,
                               rb.is_active
                        FROM entities_relations_blobs rb
                        WHERE rb.relation_id = er.relation_id
                          AND rb.version <= %s
                        ORDER BY rb.version DESC
                        LIMIT 1
                    ) erb ON TRUE
                    WHERE er.world_id = %s
                      AND (%s::BIGINT IS NULL OR er.entity_1 = %s OR er.entity_2 = %s)
                      AND erb.is_active
                    ORDER BY er.relation_id;
                    """,
                    (version, world_id, entity_id, entity_id, entity_id),
                )
            relation_rows = cursor.fetchall()

    return {"relations": relation_rows, "version": version}


@router.get("/worlds/{world_id}/relations/{relation_id}")
@log_endpoint
@require_session
@version_errors
async def get_relation(request: Request):
    """Get one active relation at a requested version."""
    user_id = request.state.user_id
    try:
        world_id = int(request.path_params["world_id"])
        relation_id = int(request.path_params["relation_id"])
        requested_version = request.query_params.get("version")
        requested_version = parse_requested_version(requested_version)
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world, relation, or version"},
        )

    with read_snapshot() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'view') AS allowed;",
                (world_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            version, _ = resolve_world_version(cursor, world_id, user_id, requested_version)
            version_context = read_context(cursor, world_id, version)
            if version is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the relation"},
                )

            relation = load_relation(cursor, world_id, relation_id, version)

    if not relation or not relation["is_active"]:
        return JSONResponse(
            status_code=404,
            content={"error": "Unable to find the relation"},
        )
    return {"relation": relation, "version": version, "version_context": version_context}


@router.patch("/worlds/{world_id}/relations/{relation_id}")
@log_endpoint
@require_session
@version_errors
async def update_relation(request: Request):
    """Update a relation's versioned content in the working version."""
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
        relation_id = int(request.path_params["relation_id"])
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world, relation, or JSON body"},
        )

    with version_transaction(request, world_id) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'edit') AS allowed;",
                (world_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            version = get_target_edit_version(cursor, world_id, user_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to edit"},
                )

            current = load_relation(cursor, world_id, relation_id, version)
            if not current or not current["is_active"]:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the relation"},
                )

            merged = {
                "relation_id": relation_id,
                "relation_type": payload.get(
                    "relation_type", current["relation_type"]
                ),
                "directed": payload.get("directed", current["directed"]),
                "color": payload.get("color", current["color"]),
            }
            cleaned, error = read_entity_relations_payload([merged])
            if error:
                return JSONResponse(status_code=400, content={"error": error})
            updated_content = cleaned[0]

            cursor.execute(
                """
                INSERT INTO entities_relations_blobs (
                    relation_id, version, relation_type, directed, color, is_active
                )
                VALUES (%s, %s, %s, %s, %s, TRUE)
                ON CONFLICT (relation_id, version) DO UPDATE SET
                    relation_type = EXCLUDED.relation_type,
                    directed = EXCLUDED.directed,
                    color = EXCLUDED.color,
                    is_active = TRUE;
                """,
                (
                    relation_id,
                    version,
                    updated_content["relation_type"],
                    updated_content["directed"],
                    updated_content["color"],
                ),
            )
            cursor.execute(
                """
                UPDATE entities_relations
                SET updated_at = CURRENT_TIMESTAMP
                WHERE relation_id = %s;
                """,
                (relation_id,),
            )
            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )
            updated = load_relation(cursor, world_id, relation_id, version)
            version_context = touch_version(cursor, world_id, version, user_id)
            conn.commit()

    delete_cache_pattern(world_pattern(world_id))
    delete_cache_pattern(entity_pattern(world_id))

    return {"relation": updated, "version": version, "version_context": version_context}


@router.delete("/worlds/{world_id}/relations/{relation_id}")
@log_endpoint
@require_session
@version_errors
async def delete_relation(request: Request):
    """Soft-delete a relation in the world's current working version."""
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        world_id = int(request.path_params["world_id"])
        relation_id = int(request.path_params["relation_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world or relation ID"},
        )

    with version_transaction(request, world_id) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'edit') AS allowed;",
                (world_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            version = get_target_edit_version(cursor, world_id, user_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to delete from"},
                )

            current = load_relation(cursor, world_id, relation_id, version)
            if not current or not current["is_active"]:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the relation"},
                )

            cursor.execute(
                """
                INSERT INTO entities_relations_blobs (
                    relation_id, version, relation_type, directed, color, is_active
                )
                VALUES (%s, %s, %s, %s, %s, FALSE)
                ON CONFLICT (relation_id, version) DO UPDATE SET is_active = FALSE;
                """,
                (
                    relation_id,
                    version,
                    current["relation_type"],
                    current["directed"],
                    current["color"],
                ),
            )
            cursor.execute(
                """
                UPDATE entities_relations
                SET updated_at = CURRENT_TIMESTAMP
                WHERE relation_id = %s;
                """,
                (relation_id,),
            )
            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )
            version_context = touch_version(cursor, world_id, version, user_id)
            conn.commit()

    delete_cache_pattern(world_pattern(world_id))
    delete_cache_pattern(entity_pattern(world_id))

    return {"success": True, "version_context": version_context}


@router.post("/worlds/{world_id}/relations")
@log_endpoint
@require_session
@version_errors
async def create_relation(request: Request):
    """Connect two active entities in the world's current working version."""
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

    relation, error = read_relation_payload(payload)
    if error:
        return JSONResponse(status_code=400, content={"error": error})

    with version_transaction(request, world_id) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT check_world_access(%s, %s, 'edit') AS allowed;",
                (world_id, user_id),
            )
            permission = cursor.fetchone()
            if not permission or not permission["allowed"]:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

            version = get_target_edit_version(cursor, world_id, user_id)
            if version is None:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This world has no version to attach the relation to"},
                )

            cursor.execute(
                """
                SELECT COUNT(*) AS active_count
                FROM entities e JOIN LATERAL (
                    SELECT e.world_id, e.entity_id, eb.is_active FROM entities_blobs eb
                    WHERE eb.entity_id = e.entity_id AND eb.version <= %s
                    ORDER BY eb.version DESC LIMIT 1
                ) le ON TRUE
                WHERE le.world_id = %s
                  AND le.entity_id IN (%s, %s)
                  AND le.is_active;
                """,
                (
                    version, world_id,
                    relation["entity_1"],
                    relation["entity_2"],
                ),
            )
            active_entities = cursor.fetchone()
            if not active_entities or active_entities["active_count"] != 2:
                return JSONResponse(
                    status_code=404,
                    content={
                        "error": (
                            "Both entities must exist, be active, and belong to this world"
                        )
                    },
                )

            cursor.execute(
                """
                INSERT INTO entities_relations (world_id, entity_1, entity_2)
                VALUES (%s, %s, %s)
                RETURNING relation_id, world_id, entity_1, entity_2,
                          created_at, updated_at;
                """,
                (world_id, relation["entity_1"], relation["entity_2"]),
            )
            relation_meta = cursor.fetchone()
            if not relation_meta:
                return JSONResponse(
                    status_code=500,
                    content={"error": "Unable to create the relation"},
                )

            cursor.execute(
                """
                INSERT INTO entities_relations_blobs (
                    relation_id, version, relation_type, directed, color, is_active
                )
                VALUES (%s, %s, %s, %s, %s, TRUE)
                RETURNING relation_type, directed, color, is_active;
                """,
                (
                    relation_meta["relation_id"],
                    version,
                    relation["relation_type"],
                    relation["directed"],
                    relation["color"],
                ),
            )
            relation_blob = cursor.fetchone()

            cursor.execute(
                """
                UPDATE worlds
                SET updated_at = CURRENT_TIMESTAMP
                WHERE world_id = %s;
                """,
                (world_id,),
            )
            version_context = touch_version(cursor, world_id, version, user_id)
            conn.commit()

    delete_cache_pattern(world_pattern(world_id))
    delete_cache_pattern(entity_pattern(world_id))

    return {
        "version_context": version_context,
        "relation": {
            **relation_meta,
            "version": version,
            **relation_blob,
        }
    }
