import os

from fastapi import APIRouter, BackgroundTasks, Request
from redis import Redis

from logger import log_endpoint

router = APIRouter()
redis_client = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))


@router.post("/login")
@log_endpoint
async def login(request: Request, background_tasks: BackgroundTasks):
    request.payload = await request.json()
    email = request.payload["email"]

    redis_client.set("last_login_email", email)

    

    return {
        "authenticated": True,
        "user": {
            "email": email,
        },
    }
