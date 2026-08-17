import os

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint

from utils.password_reset import (
    MIN_PASSWORD_LENGTH,
    consume_reset_token,
    create_reset_token,
    send_reset_email,
    start_cooldown,
)
from utils.session import create_session, require_session

router = APIRouter()

@router.get("/me")
@log_endpoint
@require_session
async def get_me(request: Request):
    return {
        "user_id": request.state.user_id,
    }

@router.post("/register")
@log_endpoint
async def register(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    
    username = request.payload.get("username") or request.payload["email"]
    email = request.payload["email"]
    password = request.payload["password"]
    phone = request.payload["phone"]
    first_name = request.payload.get("first_name")
    last_name = request.payload.get("last_name")

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id
                FROM users
                WHERE email = %s
                    AND deleted_at IS NULL;
                """,
                (email,),
            )

            if cursor.fetchone():
                return JSONResponse(
                    status_code=409,
                    content={
                        "registered": False,
                        "field": "email",
                        "message": "Email is already registered",
                    },
                )

            cursor.execute(
                """
                INSERT INTO users (
                    username,
                    email,
                    password,
                    phone,
                    first_name,
                    last_name
                )
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING user_id, username, email;
                """,
                (
                    username,
                    email,
                    password,
                    phone,
                    first_name,
                    last_name,
                ),
            )
            user = cursor.fetchone()
            conn.commit()

    return {
        "registered": True,
        "user": {
            "user_id": user["user_id"],
            "username": user["username"],
            "email": user["email"],
        },
    }


@router.post("/login")
@log_endpoint
async def login(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    email = request.payload["email"]
    password = request.payload["password"]

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id, username, email
                FROM users
                WHERE email = %s
                    AND password = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL;
                """,
                (email, password),
            )
            user = cursor.fetchone()

            if not user:
                return JSONResponse(
                    status_code=401,
                    content={
                        "authenticated": False,
                        "message": "Invalid email or password",
                    },
                )

            cursor.execute(
                """
                UPDATE users
                SET last_login_at = NOW(),
                    updated_at = NOW()
                WHERE user_id = %s;
                """,
                (user["user_id"],),
            )
            conn.commit()

    session_id = create_session(user["user_id"])

    response = JSONResponse(status_code=200,
                            content={
                                "authenticated": True,
                                "user": {
                                    "user_id": user["user_id"],
                                    "username": user["username"],
                                    "email": user["email"],
                                },
                            })
    response.set_cookie(
        key="access_token",
        value=session_id,
        httponly=True,
        secure=bool(os.getenv("HTTPS")),
        samesite="lax"
    )

    return response


@router.post("/forgot-password")
@log_endpoint
async def forgot_password(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    email = (request.payload.get("email") or "").strip()

    # Team decision: tell the user outright when an address has no account, because
    # a silent "maybe we sent it" is confusing during development and client demos.
    # The trade-off is that this endpoint can be used to check whether a given email
    # is registered. Revisit before the platform is public.
    not_registered = JSONResponse(
        status_code=404,
        content={
            "requested": False,
            "field": "email",
            "message": "This email is not registered",
        },
    )

    if not email:
        return not_registered

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id, email
                FROM users
                WHERE email = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL;
                """,
                (email,),
            )
            user = cursor.fetchone()

    if not user:
        return not_registered

    # One email per address per cooldown window, so we cannot be used to flood an inbox.
    if not start_cooldown(email):
        return {
            "requested": True,
            "message": "A reset link was sent recently. Check your inbox, or try again in a minute.",
        }

    token = create_reset_token(user["user_id"])
    if background_tasks is not None:
        background_tasks.add_task(send_reset_email, user["email"], token)
    else:
        send_reset_email(user["email"], token)

    return {
        "requested": True,
        "message": "A reset link is on its way.",
    }


# Deliberately not decorated with @log_endpoint: that decorator copies the whole
# request body into api_logs, and this body carries a plaintext password.
@router.post("/reset-password")
async def reset_password(request: Request):
    payload = await request.json()
    token = (payload.get("token") or "").strip()
    password = payload.get("password") or ""

    invalid_token = JSONResponse(
        status_code=400,
        content={
            "reset": False,
            "message": "This reset link is invalid or has expired",
        },
    )

    if not token:
        return invalid_token

    if len(password) < MIN_PASSWORD_LENGTH:
        return JSONResponse(
            status_code=400,
            content={
                "reset": False,
                "field": "password",
                "message": f"Password must be at least {MIN_PASSWORD_LENGTH} characters",
            },
        )

    # Burn the token before touching the database so a replayed submit cannot reuse it.
    user_id = consume_reset_token(token)
    if user_id is None:
        return invalid_token

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Stored as plaintext to stay consistent with /login, which compares
            # `password` directly. Hashing has to change both at once.
            cursor.execute(
                """
                UPDATE users
                SET password = %s,
                    updated_at = NOW()
                WHERE user_id = %s
                    AND deleted_at IS NULL
                RETURNING user_id;
                """,
                (password, user_id),
            )
            updated = cursor.fetchone()
            conn.commit()

    if not updated:
        return invalid_token

    return {
        "reset": True,
        "message": "Your password has been reset. You can sign in now.",
    }
