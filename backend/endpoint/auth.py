import os

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from redis import Redis

from database import database
from utils.logger import log_endpoint

router = APIRouter()
redis_client = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))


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

    redis_client.set("last_login_email", email)

    return {
        "authenticated": True,
        "user": {
            "user_id": user["user_id"],
            "username": user["username"],
            "email": user["email"],
        },
    }
