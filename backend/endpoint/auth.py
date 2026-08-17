import os

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse

from database import database
from utils.email import send_email
from utils.hashing import hash_password
from utils.logger import log_endpoint

from utils.session import create_session, require_session
from utils.email_verifier import (
    CODE_EXPIRATION,
    SEND_COOLDOWN,
    cooldown_remaining,
    create_code,
    start_cooldown,
    verify_code,
)

router = APIRouter()

PASSWORD_MIN_LENGTH = 8


def password_error(password: str) -> str | None:
    """Return why the password is unacceptable, or None if it passes."""
    if len(password) < PASSWORD_MIN_LENGTH:
        return f"Password must be at least {PASSWORD_MIN_LENGTH} characters"
    if not any(character.isupper() for character in password):
        return "Password must include an uppercase letter"
    if not any(character.islower() for character in password):
        return "Password must include a lowercase letter"
    if not any(character.isdigit() for character in password):
        return "Password must include a digit"
    return None


@router.post("/send-code")
@log_endpoint
async def send_code(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    email = request.payload["email"].strip()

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
                        "sent": False,
                        "field": "email",
                        "message": "Email is already registered",
                    },
                )

    if not start_cooldown(email):
        retry_after = cooldown_remaining(email)
        return JSONResponse(
            status_code=429,
            content={
                "sent": False,
                "retry_after": retry_after,
                "message": f"Please wait {retry_after}s before requesting another code",
            },
        )

    code = create_code(email)

    background_tasks.add_task(
        send_email,
        email,
        "Your OpenWorld verification code",
        f"Your verification code is {code}. It expires in 5 minutes.",
    )

    return {
        "sent": True,
        "expires_in": CODE_EXPIRATION,
        "cooldown": SEND_COOLDOWN,
    }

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
    phone = request.payload.get("phone") or None
    first_name = request.payload.get("first_name")
    last_name = request.payload.get("last_name")
    code = request.payload.get("code", "")

    # Cheapest check first: no database round trip, and the code stays unused
    invalid_password = password_error(password)
    if invalid_password:
        return JSONResponse(
            status_code=400,
            content={
                "registered": False,
                "field": "password",
                "message": invalid_password,
            },
        )

    # Strength rules run on the plaintext; only the digest goes any further
    password_hash = hash_password(password)

    with database.get_db() as conn:
        with conn.cursor() as cursor:

            # Check if email is already registered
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


            # Check if username is already taken
            cursor.execute(
                """
                SELECT user_id
                FROM users
                WHERE username = %s
                    AND deleted_at IS NULL;
                """,
                (username,),
            )

            if cursor.fetchone():
                return JSONResponse(
                    status_code=409,
                    content={
                        "registered": False,
                        "field": "username",
                        "message": "Username is taken",
                    },
                )

            # Checked last so a rejected registration does not burn the code
            if not verify_code(email, code):
                return JSONResponse(
                    status_code=400,
                    content={
                        "registered": False,
                        "field": "code",
                        "message": "Invalid or expired verification code",
                    },
                )

            # Valid to register, insert new user into database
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
                    password_hash,
                    phone,
                    first_name,
                    last_name,
                ),
            )
            user = cursor.fetchone()
            conn.commit()

    background_tasks.add_task(
        send_email,
        user["email"],
        "Welcome to OpenWorld",
        f"Hi {user['username']}, your OpenWorld account is ready.",
    )

    # Return to frontend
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
                (email, hash_password(password)),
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
