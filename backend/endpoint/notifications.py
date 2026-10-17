import json

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.cache import invalidate_world_access
from utils.logger import log_endpoint
from utils.session import require_session


router = APIRouter()


@router.get("/notifications/unread-count")
@log_endpoint
@require_session
async def get_unread_count(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT COUNT(*) AS count
                FROM notifications
                WHERE user_id = %s AND is_read = FALSE;
                """,
                (user_id,),
            )
            row = cursor.fetchone()

    return {"count": row["count"] if row else 0}


@router.get("/notifications")
@log_endpoint
@require_session
async def get_notifications(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    offset = request.query_params.get("offset", "0")
    limit = request.query_params.get("limit", "20")

    try:
        offset = int(offset)
        limit = min(int(limit), 50)
    except (ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid pagination parameters"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT notification_id, type, payload, is_read, is_actioned, created_at
                FROM notifications
                WHERE user_id = %s
                ORDER BY created_at DESC
                LIMIT %s OFFSET %s;
                """,
                (user_id, limit, offset),
            )
            notifications = cursor.fetchall()

    return {"notifications": notifications}


@router.post("/notifications/{notification_id}/accept")
@log_endpoint
@require_session
async def accept_notification(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        notification_id = int(request.path_params["notification_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid notification ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT notification_id, type, payload, is_actioned
                FROM notifications
                WHERE notification_id = %s AND user_id = %s;
                """,
                (notification_id, user_id),
            )
            notification = cursor.fetchone()

            if not notification:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Notification not found"},
                )

            if notification["is_actioned"]:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This notification has already been actioned"},
                )

            if notification["type"] != "share_invite":
                return JSONResponse(
                    status_code=400,
                    content={"error": "This notification cannot be accepted"},
                )

            payload = notification["payload"]
            if isinstance(payload, str):
                payload = json.loads(payload)

            world_id = payload.get("world_id")
            role = payload.get("role")

            if not world_id or role not in ("collaborator", "viewer"):
                return JSONResponse(
                    status_code=400,
                    content={"error": "Invalid notification payload"},
                )

            # Verify the world still exists
            cursor.execute(
                "SELECT world_id FROM worlds WHERE world_id = %s FOR UPDATE;",
                (world_id,),
            )
            if not cursor.fetchone():
                cursor.execute(
                    """
                    UPDATE notifications
                    SET is_actioned = TRUE, is_read = TRUE
                    WHERE notification_id = %s;
                    """,
                    (notification_id,),
                )
                conn.commit()
                return JSONResponse(
                    status_code=404,
                    content={"error": "The world no longer exists"},
                )

            # Remove from the other role table if present (role switch)
            if role == "collaborator":
                cursor.execute(
                    "DELETE FROM worlds_viewers WHERE world_id = %s AND user_id = %s;",
                    (world_id, user_id),
                )
                cursor.execute(
                    """
                    INSERT INTO worlds_collaborators (world_id, user_id)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING;
                    """,
                    (world_id, user_id),
                )
            else:
                cursor.execute(
                    "DELETE FROM worlds_collaborators WHERE world_id = %s AND user_id = %s;",
                    (world_id, user_id),
                )
                cursor.execute(
                    """
                    INSERT INTO worlds_viewers (world_id, user_id)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING;
                    """,
                    (world_id, user_id),
                )

            cursor.execute(
                """
                UPDATE notifications
                SET is_actioned = TRUE, is_read = TRUE
                WHERE notification_id = %s;
                """,
                (notification_id,),
            )
            conn.commit()

    invalidate_world_access(world_id, user_id)
    return {"accepted": True, "world_id": world_id, "role": role}


@router.post("/notifications/{notification_id}/decline")
@log_endpoint
@require_session
async def decline_notification(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        notification_id = int(request.path_params["notification_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid notification ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT notification_id, type, is_actioned
                FROM notifications
                WHERE notification_id = %s AND user_id = %s;
                """,
                (notification_id, user_id),
            )
            notification = cursor.fetchone()

            if not notification:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Notification not found"},
                )

            if notification["is_actioned"]:
                return JSONResponse(
                    status_code=409,
                    content={"error": "This notification has already been actioned"},
                )

            cursor.execute(
                """
                UPDATE notifications
                SET is_actioned = TRUE, is_read = TRUE
                WHERE notification_id = %s;
                """,
                (notification_id,),
            )
            conn.commit()

    return {"declined": True}


@router.post("/notifications/{notification_id}/read")
@log_endpoint
@require_session
async def mark_notification_read(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    try:
        notification_id = int(request.path_params["notification_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid notification ID"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE notifications
                SET is_read = TRUE
                WHERE notification_id = %s AND user_id = %s;
                """,
                (notification_id, user_id),
            )
            conn.commit()

    return {"success": True}


@router.post("/notifications/read-all")
@log_endpoint
@require_session
async def mark_all_notifications_read(request: Request):
    user_id = request.state.user_id

    if not user_id:
        return JSONResponse(
            status_code=401,
            content={"error": "You are not logged in"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE notifications
                SET is_read = TRUE
                WHERE user_id = %s AND is_read = FALSE;
                """,
                (user_id,),
            )
            conn.commit()

    return {"success": True}
