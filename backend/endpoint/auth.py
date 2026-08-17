import os

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse

from database import database
from utils.logger import log_endpoint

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
    phone = request.payload.get("phone") or None
    first_name = request.payload.get("first_name")
    last_name = request.payload.get("last_name")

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
                    password,
                    phone,
                    first_name,
                    last_name,
                ),
            )
            user = cursor.fetchone()
            conn.commit()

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
