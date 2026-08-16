import uuid
import hashlib
from functools import wraps
from typing import Callable, Any

from database.redis import redis

SESSION_EXPIRATION = 3600


def use_session_id(func: Callable) -> Callable:
    @wraps(func)
    def wrapper(session_id: str) -> Any:
        session_id_hash = hashlib.sha256(session_id.encode()).hexdigest()
        return func(f"session:{session_id_hash}")
    return wrapper


def create_session(user_id: int) -> str:
    session_id = uuid.uuid4()
    redis.set(f"session:{hashlib.sha256(session_id.bytes).hexdigest()}", user_id, ex=SESSION_EXPIRATION)
    return str(session_id)


@use_session_id
def extend_session(key: str) -> bool:
    return redis.expire(key, SESSION_EXPIRATION)


@use_session_id
def invalidate_session(key: str) -> bool:
    return redis.delete(key)


@use_session_id
def get_user_id(key: str) -> int | None:
    return redis.get(key)
