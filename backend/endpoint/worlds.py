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
    payload = await request.json()

    try:
        world_data = (
            payload["name"],
            payload["description"],
            payload.get("genre") or payload.get("category") or "Custom",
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
