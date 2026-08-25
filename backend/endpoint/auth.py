import os

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse

from database import database
from utils.email import send_email
from utils.hashing import hash_password
from utils.logger import log_endpoint
from utils.rate_limiter import consume_email_rate_limit

from utils.session import (
    GUEST_EMAIL,
    GUEST_USERNAME,
    create_session,
    invalidate_session,
)
from utils.email_verifier import (
    CODE_EXPIRATION,
    PURPOSE_REGISTER,
    PURPOSE_RESET,
    PURPOSES,
    SEND_COOLDOWN,
    check_code,
    consume_code,
    cooldown_remaining,
    create_code,
    start_cooldown,
)

router = APIRouter()

PASSWORD_MIN_LENGTH = 8

CODE_EMAIL_COPY = {
    PURPOSE_REGISTER: (
        "Your OpenWorld verification code",
        "Your verification code is",
    ),
    PURPOSE_RESET: (
        "Reset your OpenWorld password",
        "Your password reset code is",
    ),
}

PASSWORD_CHANGED_SUBJECT = "Your OpenWorld password was changed"
PASSWORD_CHANGED_BODY = (
    "Your OpenWorld password was just changed.\n\n"
    "If this wasn't you, someone else may have access to your account. "
    "Reset your password again straight away, and check your email account as well.\n\n"
    "You can ignore this message if you made the change yourself."
)


def https_enabled() -> bool:
    value = os.getenv("HTTPS", os.getenv("HTTPS_CONNECTION", "false"))
    return value.strip().lower() in {"1", "true", "yes", "on"}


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
    purpose = request.payload.get("purpose", PURPOSE_REGISTER)

    if purpose not in PURPOSES:
        return JSONResponse(
            status_code=400,
            content={
                "sent": False,
                "field": "purpose",
                "message": "Unknown code purpose",
            },
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id, is_active
                FROM users
                WHERE email = %s
                    AND deleted_at IS NULL;
                """,
                (email,),
            )
            existing = cursor.fetchone()

    if purpose == PURPOSE_REGISTER and existing:
        return JSONResponse(
            status_code=409,
            content={
                "sent": False,
                "field": "email",
                "message": "Email is already registered",
            },
        )

    if not start_cooldown(email, purpose):
        retry_after = cooldown_remaining(email, purpose)
        return JSONResponse(
            status_code=429,
            content={
                "sent": False,
                "retry_after": retry_after,
                "message": f"Please wait {retry_after}s before requesting another code",
            },
        )

    email_limit = consume_email_rate_limit(email)
    if not email_limit.allowed:
        return JSONResponse(
            status_code=429,
            content={
                "sent": False,
                "retry_after": email_limit.retry_after,
                "message": (
                    f"Please wait {email_limit.retry_after}s before requesting another code"
                )
            }
        )

    accepted = {
        "sent": True,
        "purpose": purpose,
        "expires_in": CODE_EXPIRATION,
        "cooldown": SEND_COOLDOWN,
    }

    if purpose == PURPOSE_RESET and not (existing and existing["is_active"]):
        return accepted

    code = create_code(email, purpose)
    subject, intro = CODE_EMAIL_COPY[purpose]

    background_tasks.add_task(
        send_email,
        email,
        subject,
        f"{intro} {code}. It expires in 5 minutes.",
    )

    return accepted


@router.post("/verify-code")
@log_endpoint
async def verify_code_only(request: Request, background_tasks: BackgroundTasks):
    """Gate step one of a multi-step form on a valid code.

    Codes are not spent on use, so the same one is sent again with the request
    that finally acts on it.
    """
    request.payload = await request.json()
    email = (request.payload.get("email") or "").strip()
    code = request.payload.get("code", "")
    purpose = request.payload.get("purpose", PURPOSE_REGISTER)

    if purpose not in PURPOSES:
        return JSONResponse(
            status_code=400,
            content={
                "valid": False,
                "field": "purpose",
                "message": "Unknown code purpose",
            },
        )

    if not email or not code or not check_code(email, code, purpose):
        return JSONResponse(
            status_code=400,
            content={
                "valid": False,
                "field": "code",
                "message": "Invalid or expired verification code",
            },
        )

    return {"valid": True, "purpose": purpose}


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

            # Checked last, and only spent once the row exists, so a rejected
            # registration never costs the user their code
            if not check_code(email, code, PURPOSE_REGISTER):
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

    # The account now exists, so the code has done its job
    consume_code(email, PURPOSE_REGISTER)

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
        secure=https_enabled(),
        samesite="lax",
        path="/"
    )

    return response


@router.post("/login/guest")
@log_endpoint
async def login_guest(request: Request, background_tasks: BackgroundTasks):
    session_id = create_session(None, GUEST_USERNAME, is_guest=True)

    response = JSONResponse(
        status_code=200,
        content={
            "authenticated": True,
            "guest": True,
            "user": {
                "user_id": None,
                "username": GUEST_USERNAME,
                "email": GUEST_EMAIL,
                "is_guest": True,
            },
        },
    )
    response.set_cookie(
        key="access_token",
        value=session_id,
        httponly=True,
        secure=https_enabled(),
        samesite="lax",
        path="/"
    )

    return response


@router.get("/logout")
@log_endpoint
async def logout(request: Request, background_tasks: BackgroundTasks):
    session_id = request.cookies.get("access_token")
    if not session_id:
        return JSONResponse(status_code=401,
                            content={"message": "Not logged in"})

    response = JSONResponse(status_code=200,
                            content={"success": invalidate_session(session_id)})
    response.delete_cookie(
        key="access_token",
        httponly=True,
        secure=https_enabled(),
        samesite="lax",
        path="/"
    )

    return response


@router.post("/reset-password")
@log_endpoint
async def reset_password(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    email = (request.payload.get("email") or "").strip()
    code = request.payload.get("code", "")
    password = request.payload.get("password") or ""

    invalid_code = JSONResponse(
        status_code=400,
        content={
            "reset": False,
            "field": "code",
            "message": "Invalid or expired verification code",
        },
    )

    if not email or not code:
        return invalid_code
    invalid_password = password_error(password)
    if invalid_password:
        return JSONResponse(
            status_code=400,
            content={
                "reset": False,
                "field": "password",
                "message": invalid_password,
            },
        )

    if not check_code(email, code, PURPOSE_RESET):
        return invalid_code

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE users
                SET password = %s,
                    updated_at = NOW()
                WHERE email = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL
                RETURNING user_id;
                """,
                (hash_password(password), email),
            )
            updated = cursor.fetchone()
            conn.commit()

    if not updated:
        return invalid_code

    consume_code(email, PURPOSE_RESET)

    background_tasks.add_task(
        send_email,
        email,
        PASSWORD_CHANGED_SUBJECT,
        PASSWORD_CHANGED_BODY,
    )

    return {
        "reset": True,
        "message": "Your password has been reset. You can sign in now.",
    }
