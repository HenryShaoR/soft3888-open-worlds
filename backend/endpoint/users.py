from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint
from utils.session import GUEST_EMAIL, GUEST_USERNAME, require_session


router = APIRouter()


@router.get("/users/me")
@log_endpoint
@require_session
async def get_current_user(request: Request):
    user_id = request.state.user_id

    if getattr(request.state, "is_guest", False):
        return {
            "user": {
                "user_id": None,
                "username": GUEST_USERNAME,
                "email": GUEST_EMAIL,
                "is_guest": True,
            },
        }

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    user_id,
                    username,
                    email,
                    phone,
                    first_name,
                    last_name,
                    is_active,
                    last_login_at,
                    created_at,
                    updated_at
                FROM users
                WHERE user_id = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL;
                """,
                (user_id,),
            )
            user = cursor.fetchone()

    if not user:
        return JSONResponse(
            status_code=401,
            content={"error": "Invalid session user"},
        )

    return {"user": user}
