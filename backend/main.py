import os

from fastapi import FastAPI, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from redis import Redis

from endpoint.auth import router as auth_router
from endpoint.users import router as users_router
from endpoint.worlds import router as worlds_router
from endpoint.entities import router as entities_router
from endpoint.relations import router as relations_router
from endpoint.notifications import router as notifications_router
from endpoint.images import router as images_router
from endpoint.comments import router as comments_router
from ai.routes import router as ai_router
from database import database, redis
from utils.etag import ETagCacheMiddleware
from utils.http_cache import cache_control_for
from utils.logger import log_endpoint
from utils.rate_limiter import enforce_ip_rate_limit


app = FastAPI(
    dependencies=[Depends(enforce_ip_rate_limit)]
)

@app.middleware("http")
async def set_cache_control(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = cache_control_for(
        request.method, response.status_code, request.url.path
    )
    return response

app.add_middleware(ETagCacheMiddleware)

def _get_allowed_origins() -> list[str]:
    raw = os.getenv("CORS_ALLOWED_ORIGINS", "")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173", "http://127.0.0.1:5173"]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_origin_regex=os.getenv("CORS_ALLOW_ORIGIN_REGEX", "").strip() or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(worlds_router)
app.include_router(entities_router)
app.include_router(relations_router)
app.include_router(notifications_router)
app.include_router(images_router)
app.include_router(comments_router)
app.include_router(ai_router)


@app.get("/health")
@log_endpoint
def health(request: Request):
    return {
        "status": "OK",
        "redis": redis.test_connection(),
        "database": database.test_connection(),
    }
