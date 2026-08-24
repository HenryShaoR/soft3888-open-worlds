import json

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint
from utils.session import require_session


router = APIRouter()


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
        world_data = (
            payload["name"],
            payload["description"],
            payload["genre"],
            database.to_jsonb(payload["tags"]),
            payload["image_url"],
            payload["is_private"],
            user_id,
        )
    except KeyError:
        return JSONResponse(
            status_code=400,
            content={"error": "Missing required field"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO worlds (name,
                                    description,
                                    genre,
                                    tags,
                                    image_url,
                                    is_private,
                                    creator_id)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING *;
                """,
                world_data,
            )
            world = cursor.fetchone()
            conn.commit()

    if not world:
        return JSONResponse(
            status_code=500,
            content={"error": "Unable to create the world"},
        )

    return {"world": world}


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

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT 
                    w.*,
                    u.username AS creator_username,
                    COALESCE((SELECT COUNT(*) FROM worlds_likes wl WHERE wl.world_id = w.world_id), 0) AS likes,
                    EXISTS (
                        SELECT 1 FROM worlds_likes wl 
                        WHERE wl.world_id = w.world_id AND wl.user_id = %s
                    ) AS is_liked
                FROM worlds w
                LEFT JOIN users u ON u.user_id = w.creator_id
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

            if world["is_private"] and world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to access this world"},
                )

            cursor.execute(
                """
                UPDATE worlds
                SET views = views + 1
                WHERE world_id = %s;
                """,
                (world_id, ),
            )
            conn.commit()
            world["views"] += 1

    return {"world": world}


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
                SELECT creator_id
                FROM worlds
                WHERE world_id = %s;
                """,
                (world_id, ),
            )
            world = cursor.fetchone()

            if world is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to delete this world"},
                )

            cursor.execute(
                """
                DELETE FROM worlds
                WHERE world_id = %s;
                """,
                (world_id, ),
            )
            conn.commit()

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

    allowed_fields = {"name", "description", "genre", "tags", "image_url", "is_private"}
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

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT creator_id
                FROM worlds
                WHERE world_id = %s;
                """,
                (world_id, ),
            )
            world = cursor.fetchone()

            if world is None:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            if world["creator_id"] != user_id:
                return JSONResponse(
                    status_code=403,
                    content={"error": "You are not authorized to edit this world"},
                )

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
                current_world = cursor.fetchone()
                return {"world": current_world}

            from psycopg import sql

            set_clauses = [
                sql.SQL("{} = %s").format(sql.Identifier(col))
                for col in update_data.keys()
            ]
            set_clauses.append(sql.SQL("updated_at = CURRENT_TIMESTAMP"))

            query = sql.SQL("""
                UPDATE worlds
                SET {}
                WHERE world_id = %s
                RETURNING *;
            """).format(sql.SQL(", ").join(set_clauses))

            params = (*update_data.values(), world_id)

            cursor.execute(query, params)
            updated_world = cursor.fetchone()
            conn.commit()

    if not updated_world:
        return JSONResponse(
            status_code=500,
            content={"error": "Unable to update the world"},
        )

    return {"world": updated_world}


@router.get("/worlds/")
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
        "name": sql.SQL("w.name"),
        "relevance": sql.SQL("relevance"),
    }

    creator_id = request.query_params.get("creator_id") or "-1"

    keyword = request.query_params.get("name") or ""
    genre = request.query_params.get("genre") or ""
    tags = request.query_params.get("tags") or "[]"

    order_by_raw = request.query_params.get("order_by") or "[]"
    order = request.query_params.get("order") or "desc"

    offset = request.query_params.get("offset") or "0"
    max_results = request.query_params.get("max_results") or "10"

    try:
        creator_id = int(creator_id)

        tags = json.loads(tags)
        if not isinstance(tags, list):
            raise ValueError("Invalid tags format")

        order_by_raw = json.loads(order_by_raw)
        if not isinstance(order_by_raw, list):
            raise ValueError("Invalid order_by format")

        order_by = []
        for field in order_by_raw:
            if field not in allowed_order_by:
                raise ValueError(f"Invalid order_by field: {field}")
            order_by.append(allowed_order_by[field])

        if not order_by:
            order_by = [
                sql.SQL("relevance"),
                sql.SQL("likes"),
            ]

        if order not in ("asc", "desc"):
            raise ValueError("Invalid order value")

        offset = int(offset)
        max_results = int(max_results)
    except (json.JSONDecodeError, ValueError, TypeError) as e:
        return JSONResponse(
            status_code=400,
            content={"error": str(e)},
        )

    query = sql.SQL("""
        SELECT w.creator_id,
               u.username,
               w.world_id,
               w.name,
               w.description,
               w.tags,
               w.genre,
               w.image_url,
               w.is_private,
               w.created_at,
               w.updated_at,
               w.views,
               COUNT(wl.user_id) AS likes,
               COALESCE(BOOL_OR(wl.user_id = %s), false) AS is_liked,
               v.version_name,

               CASE
                   WHEN %s = '' THEN 0
                   ELSE GREATEST(
                       similarity(w.name, %s),
                       similarity(
                           COALESCE(
                               (
                                   SELECT string_agg(tag, ' ')
                                   FROM jsonb_array_elements_text(w.tags) AS t(tag)
                               ),
                               ''
                           ),
                           %s
                       )
                   )
               END AS relevance

        FROM worlds w

                 INNER JOIN users u
                            ON u.user_id = w.creator_id

                 LEFT JOIN worlds_likes wl
                           ON wl.world_id = w.world_id

                 LEFT JOIN LATERAL (
            SELECT version_name
            FROM versions
            WHERE versions.world_id = w.world_id
            ORDER BY version DESC
            LIMIT 1
            ) v ON TRUE

        WHERE (
            NOT w.is_private
                OR w.creator_id = %s
                OR EXISTS (SELECT 1
                           FROM worlds_collaborators wc
                           WHERE wc.world_id = w.world_id
                             AND wc.user_id = %s)
            )
          AND (%s = -1 OR w.creator_id = %s)
          AND (
            %s = ''
                OR w.name ILIKE '%%' || %s || '%%'
                OR EXISTS (SELECT 1
                           FROM jsonb_array_elements_text(w.tags) tag
                           WHERE tag ILIKE '%%' || %s || '%%')
            )
          AND (%s = '' OR w.genre = %s)
          AND (
            %s::jsonb = '[]'::jsonb
                OR w.tags ?| ARRAY(
                    SELECT jsonb_array_elements_text(%s::jsonb)
                             )
            )

        GROUP BY w.world_id,
                 u.username,
                 v.version_name

        ORDER BY {} {}

        LIMIT %s OFFSET %s
    """).format(
        sql.SQL(", ").join(order_by),
        sql.SQL("ASC" if order == "asc" else "DESC"),
    )

    params = (
        user_id,
        keyword,
        keyword,
        keyword,
        user_id,
        user_id,
        creator_id,
        creator_id,
        keyword,
        keyword,
        keyword,
        genre,
        genre,
        json.dumps(tags),
        json.dumps(tags),
        max_results,
        offset,
    )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(query, params)
            worlds = cursor.fetchall()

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
                SELECT is_private, creator_id 
                FROM worlds 
                WHERE world_id = %s;""",
                (world_id,)
            )
            world = cursor.fetchone()
            if not world:
                return JSONResponse(
                    status_code=404, 
                    content={"error": "World not found"}
                )
            if world["is_private"] and world["creator_id"] != user_id:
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

    return {"liked": is_liked, "likes": like_count}
