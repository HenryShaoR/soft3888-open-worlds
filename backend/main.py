import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from redis import Redis

from endpoint.auth import router as auth_router
from database import database as db
from utils.logger import log_endpoint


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

app.include_router(auth_router)

@app.get("/health")
@log_endpoint
def health(request: Request):
    db.test_connection()
    redis_client.ping()
    return {
        "status": "OK",
        "redis": "connected",
        "database": "connected",
    }
