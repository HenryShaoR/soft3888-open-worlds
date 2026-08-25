import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from redis import Redis

from endpoint.auth import router as auth_router
from endpoint.users import router as users_router
from endpoint.worlds import router as worlds_router
from endpoint.images import router as images_router
from endpoint.recommendations import router as recommendations_router
from endpoint.entities import router as entities_router
from database import database, redis
from utils.logger import log_endpoint


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(worlds_router)
app.include_router(images_router)
app.include_router(recommendations_router)
app.include_router(entities_router)

@app.get("/health")
@log_endpoint
def health(request: Request):
    return {
        "status": "OK",
        "redis": redis.test_connection(),
        "database": database.test_connection(),
    }
