import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from endpoint.auth import router as auth_router
import db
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

app.include_router(auth_router)

@app.get("/health")
def health():
    db.test_connection()
    redis_client.ping()

    return {
        "status": "OK",
        "redis": "connected",
        "database": "connected",
    }
