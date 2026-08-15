import os

from fastapi import APIRouter
from pydantic import BaseModel
from redis import Redis

router = APIRouter()
redis_client = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/login")
def login(request: LoginRequest):
    redis_client.set("last_login_email", request.email)

    return {
        "authenticated": True,
        "user": {
            "email": request.email,
        },
    }
