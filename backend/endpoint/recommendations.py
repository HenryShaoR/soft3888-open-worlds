import json

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint
from utils.session import require_session


router = APIRouter()

VIEW_WEIGHT = 1
LIKE_WEIGHT = 3
COMMENT_WEIGHT = 5
GRAVITY = 1.5
AGE_OFFSET_HOURS = 2

GENRE_MATCH_SCORE = 2

DEFAULT_TRENDING_LIMIT = 10
DEFAULT_SIMILAR_LIMIT = 6
MAX_LIMIT = 50


LATEST_BLOB = """
    LEFT JOIN LATERAL (
        SELECT v.version
        FROM versions v
        WHERE v.world_id = w.world_id
        ORDER BY v.version DESC
        LIMIT 1
    ) v ON TRUE

    LEFT JOIN LATERAL (
        SELECT wb.name, wb.description, wb.genre, wb.tags, wb.image_hash
        FROM worlds_blobs wb
        WHERE wb.world_id = w.world_id
          AND wb.version <= v.version
        ORDER BY wb.version DESC
        LIMIT 1
    ) wb ON TRUE

    LEFT JOIN images img
              ON img.image_hash = wb.image_hash
"""

TAG_OVERLAP = """
    (
        SELECT COUNT(*)
        FROM jsonb_array_elements_text(COALESCE(wb.tags, '[]'::jsonb)) AS t(tag)
        WHERE t.tag IN (SELECT jsonb_array_elements_text(%s::jsonb))
    )
"""


def _read_limit(request: Request, default: int) -> int:
    limit = int(request.query_params.get("limit") or default)
    if limit < 1:
        raise ValueError("limit must be at least 1")
    return min(limit, MAX_LIMIT)


def _read_offset(request: Request) -> int:
    offset = int(request.query_params.get("offset") or 0)
    if offset < 0:
        raise ValueError("offset cannot be negative")
    return offset


@router.get("/recommendations/trending")
@log_endpoint
@require_session
async def trending_worlds(request: Request):
    user_id = request.state.user_id

    try:
        limit = _read_limit(request, DEFAULT_TRENDING_LIMIT)
        offset = _read_offset(request)
    except (ValueError, TypeError) as e:
        return JSONResponse(status_code=400, content={"error": str(e)})

    query = f"""
        SELECT w.world_id,
               w.creator_id,
               u.username,
               w.views,
               w.created_at,
               wb.name,
               wb.description,
               wb.genre,
               wb.tags,
               img.image_url,
               likes.count AS likes,
               comments.count AS comments,
               (
                   LN(1 + w.views) * {VIEW_WEIGHT}
                   + likes.count * {LIKE_WEIGHT}
                   + comments.count * {COMMENT_WEIGHT}
               ) / POWER(
                   EXTRACT(EPOCH FROM (NOW() - w.created_at)) / 3600
                   + {AGE_OFFSET_HOURS},
                   {GRAVITY}
               ) AS score

        FROM worlds w

                 INNER JOIN users u
                            ON u.user_id = w.creator_id

                 LEFT JOIN LATERAL (
            SELECT COUNT(*) AS count
            FROM worlds_likes wl
            WHERE wl.world_id = w.world_id
            ) likes ON TRUE

                 LEFT JOIN LATERAL (
            SELECT COUNT(*) AS count
            FROM worlds_comments wc
            WHERE wc.world_id = w.world_id
            ) comments ON TRUE

        {LATEST_BLOB}

        WHERE can_view(w.world_id, %s)

        ORDER BY score DESC, w.created_at DESC

        LIMIT %s OFFSET %s
    """

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(query, (user_id, limit, offset))
            worlds = cursor.fetchall()

    return {"worlds": worlds}


@router.get("/recommendations/similar/{world_id}")
@log_endpoint
@require_session
async def similar_worlds(request: Request):
    user_id = request.state.user_id

    try:
        world_id = int(request.path_params["world_id"])
        limit = _read_limit(request, DEFAULT_SIMILAR_LIMIT)
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid world ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT wb.genre, wb.tags
                FROM worlds w
                {LATEST_BLOB}
                WHERE w.world_id = %s
                  AND can_view(w.world_id, %s)
                """,
                (world_id, user_id),
            )
            source = cursor.fetchone()

            if not source:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the world"},
                )

            genre = source["genre"] or ""
            tags = source["tags"]
            if isinstance(tags, str):
                tags = json.loads(tags)
            tags = json.dumps(tags or [])

            similarity = f"""
                CASE
                    WHEN %s <> '' AND wb.genre = %s THEN {GENRE_MATCH_SCORE}
                    ELSE 0
                END
                + {TAG_OVERLAP}
            """

            cursor.execute(
                f"""
                SELECT w.world_id,
                       w.creator_id,
                       u.username,
                       w.views,
                       wb.name,
                       wb.description,
                       wb.genre,
                       wb.tags,
                       img.image_url,
                       likes.count AS likes,
                       ({similarity}) AS similarity

                FROM worlds w

                         INNER JOIN users u
                                    ON u.user_id = w.creator_id

                         LEFT JOIN LATERAL (
                    SELECT COUNT(*) AS count
                    FROM worlds_likes wl
                    WHERE wl.world_id = w.world_id
                    ) likes ON TRUE

                {LATEST_BLOB}

                WHERE w.world_id <> %s
                  AND can_view(w.world_id, %s)
                  AND ({similarity}) > 0

                ORDER BY similarity DESC, likes.count DESC, w.views DESC

                LIMIT %s
                """,
                (
                    genre,
                    genre,
                    tags,
                    world_id,
                    user_id,
                    genre,
                    genre,
                    tags,
                    limit,
                ),
            )
            worlds = cursor.fetchall()

    return {"worlds": worlds}
