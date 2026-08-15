import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from redis import Redis

app = FastAPI()
redis_client = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    email: str
    password: str


@app.get("/health")
def health():
    import db
    db.test_connection()
    redis_client.ping()
    return {
        "status": "OK",
        "redis": "connected",
    }


@app.post("/login")
def login(request: LoginRequest):
    redis_client.set("last_login_email", request.email)

    return {
        "authenticated": True,
        "user": {
            "email": request.email,
        },
    }
