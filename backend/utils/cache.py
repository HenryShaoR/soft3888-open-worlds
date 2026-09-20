import json
import logging
import os
from datetime import date, datetime
from decimal import Decimal
from typing import Any
import uuid

logger = logging.getLogger(__name__)

DEFAULT_CACHE_TTL = int(os.getenv("DEFAULT_CACHE_TTL", "3600"))
WORLD_CACHE_TTL = int(os.getenv("WORLD_CACHE_TTL", str(DEFAULT_CACHE_TTL)))


def get_redis():
    """Dynamically get the redis client instance from database.redis."""
    import database.redis
    return database.redis.redis


def _json_serial(obj: Any) -> Any:
    """JSON serializer for objects not serializable by default json code."""
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, uuid.UUID):
        return str(obj)
    return str(obj)


def get_cache(key: str, ttl: int = DEFAULT_CACHE_TTL) -> Any | None:
    """Retrieve and deserialize a JSON-encoded value from Redis.

    Fails open: returns None if Redis is unreachable or on any error.
    """
    try:
        client = get_redis()
        data = client.get(key)
        if data is None:
            return None
        if isinstance(data, bytes):
            data = data.decode("utf-8")
        return json.loads(data)
    except Exception as e:
        logger.debug("Redis get error for key %s: %s", key, e)
        return None


def set_cache(key: str, value: Any, ttl: int = DEFAULT_CACHE_TTL) -> bool:
    """Serialize and store a value in Redis with a TTL in seconds.

    Fails open: returns False if Redis is unreachable or on error.
    """
    try:
        client = get_redis()
        serialized = json.dumps(value, default=_json_serial)
        client.set(key, serialized, ex=ttl)
        return True
    except Exception as e:
        logger.debug("Redis set error for key %s: %s", key, e)
        return False


def delete_cache(*keys: str) -> int:
    """Delete one or more specific keys from Redis.

    Fails open: returns 0 on error.
    """
    if not keys:
        return 0
    try:
        client = get_redis()
        return int(client.delete(*keys) or 0)
    except Exception as e:
        logger.debug("Redis delete error for keys %s: %s", keys, e)
        return 0


def delete_cache_pattern(pattern: str) -> int:
    """Delete all keys matching a glob pattern using scan_iter (non-blocking).

    Fails open: returns 0 on error.
    """
    try:
        client = get_redis()
        keys_to_delete: list[str] = []
        if hasattr(client, "scan_iter"):
            for k in client.scan_iter(match=pattern):
                keys_to_delete.append(k.decode("utf-8") if isinstance(k, bytes) else k)
        elif hasattr(client, "keys"):
            raw_keys = client.keys(pattern) or []
            keys_to_delete = [
                k.decode("utf-8") if isinstance(k, bytes) else k for k in raw_keys
            ]

        if keys_to_delete:
            return int(client.delete(*keys_to_delete) or 0)
        return 0
    except Exception as e:
        logger.debug("Redis delete pattern error for pattern %s: %s", pattern, e)
        return 0


# --- Key helper functions for consistent namespacing ---


def user_me_key(user_id: int) -> str:
    return f"cache:user:{user_id}:me"


def user_profile_key(user_id: int, viewer_id: int | None) -> str:
    viewer_suffix = "self" if (viewer_id is not None and int(viewer_id) == user_id) else "public"
    return f"cache:user:{user_id}:profile:{viewer_suffix}"


def user_pattern(user_id: int) -> str:
    return f"cache:user:{user_id}:*"


def world_key(
    world_id: int,
    version: str | int | None = None,
    user_id: int | None = None,
) -> str:
    ver = str(version).strip() if version is not None and str(version).strip() else "latest"
    user_segment = f"u:{user_id}" if user_id is not None else "u:guest"
    return f"cache:world:{world_id}:v:{ver}:{user_segment}"


def world_pattern(world_id: int) -> str:
    return f"cache:world:{world_id}:*"


def entity_key(
    world_id: int,
    entity_id: int,
    version: str | int | None = None,
    user_id: int | None = None,
) -> str:
    ver = str(version).strip() if version is not None and str(version).strip() else "latest"
    user_segment = f"u:{user_id}" if user_id is not None else "u:guest"
    return f"cache:entity:{world_id}:{entity_id}:v:{ver}:{user_segment}"


def entity_pattern(world_id: int, entity_id: int | None = None) -> str:
    if entity_id is not None:
        return f"cache:entity:{world_id}:{entity_id}:*"
    return f"cache:entity:{world_id}:*"


def invalidate_world_access(world_id: int, user_id: int) -> None:
    """Evict role-dependent responses after a membership transaction commits."""
    delete_cache_pattern(world_pattern(world_id))
    delete_cache_pattern(entity_pattern(world_id))
    delete_cache_pattern(user_pattern(user_id))
