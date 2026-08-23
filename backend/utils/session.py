import json
import hashlib
import inspect
import uuid
from functools import wraps
from typing import Any, Callable

from fastapi import Request
from fastapi.responses import JSONResponse

from database.redis import redis

SESSION_EXPIRATION = 3600
GUEST_USERNAME = "Guest"
GUEST_EMAIL = "guest@openworld.local"


def use_session_id(func: Callable) -> Callable:
    @wraps(func)
    def wrapper(session_id: str, *args: Any, **kwargs: Any) -> Any:
        session_id_str = str(session_id)
        session_id_hash = hashlib.sha256(session_id_str.encode("utf-8")).hexdigest()
        return func(f"session:{session_id_hash}", *args, **kwargs)
    return wrapper


def create_session(user_id: int | None, username: str | None = None, is_guest: bool = False) -> str:
    session_id = str(uuid.uuid4())
    session_id_hash = hashlib.sha256(session_id.encode("utf-8")).hexdigest()
    session_data = {
        "user_id": user_id,
        "username": username,
        "is_guest": is_guest,
    }
    redis.set(f"session:{session_id_hash}", json.dumps(session_data), ex=SESSION_EXPIRATION)
    return session_id


@use_session_id
def extend_session(key: str) -> bool:
    return bool(redis.expire(key, SESSION_EXPIRATION))


@use_session_id
def invalidate_session(key: str) -> bool:
    return bool(redis.delete(key))


@use_session_id
def get_session(key: str) -> dict[str, Any] | None:
    val = redis.get(key)
    if val is None:
        return None

    if isinstance(val, bytes):
        val = val.decode("utf-8")

    try:
        session_data = json.loads(val)
    except (json.JSONDecodeError, TypeError):
        try:
            return {"user_id": int(val)}
        except (ValueError, TypeError):
            return None

    if isinstance(session_data, int):
        return {"user_id": session_data}

    if not isinstance(session_data, dict) or "user_id" not in session_data:
        return None

    user_id = session_data["user_id"]
    is_guest = bool(session_data.get("is_guest"))

    if user_id is None and is_guest:
        return {
            "user_id": None,
            "username": session_data.get("username") or GUEST_USERNAME,
            "is_guest": True,
        }

    try:
        user_id = int(user_id)
    except (ValueError, TypeError):
        return None

    return {
        "user_id": user_id,
        "username": session_data.get("username"),
    }


def get_user_id(session_id: str) -> int | None:
    session_data = get_session(session_id)
    if session_data is None:
        return None
    try:
        return int(session_data["user_id"])
    except (ValueError, TypeError):
        return None


def require_session(func: Callable) -> Callable:
    sig = inspect.signature(func)
    func_params = sig.parameters
    has_req = "request" in func_params
    has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in func_params.values())

    @wraps(func)
    async def wrapper(*args: Any, **kwargs: Any) -> Any:
        request: Request | None = kwargs.get("request")
        if request is None:
            for arg in args:
                if isinstance(arg, Request):
                    request = arg
                    break

        if request is None:
            return JSONResponse(status_code=400,
                                content={"error": "Missing Request"})

        session_id = request.cookies.get("access_token")
        if not session_id:
            return JSONResponse(status_code=401,
                                content={"error": "Missing Access Token"})

        session_data = get_session(session_id)
        if session_data is None:
            return JSONResponse(status_code=401,
                                content={"error": "Invalid Access Token"})

        extend_session(session_id)

        if not hasattr(request, "state"):
            request.state = type("State", (), {})()

        request.state.user_id = session_data["user_id"]
        request.state.username = session_data.get("username")
        request.state.is_guest = bool(session_data.get("is_guest"))

        func_kwargs = dict(kwargs)
        if not has_req and not has_var_kw:
            func_kwargs.pop("request", None)

        result = func(*args, **func_kwargs)
        if inspect.isawaitable(result):
            return await result
        return result

    params = list(func_params.values())
    if not has_req:
        def _insert_param(param: inspect.Parameter) -> None:
            for i, p in enumerate(params):
                if p.kind == inspect.Parameter.VAR_KEYWORD:
                    params.insert(i, param)
                    return
            params.append(param)

        _insert_param(
            inspect.Parameter("request", inspect.Parameter.KEYWORD_ONLY, annotation=Request, default=None)
        )
        wrapper.__signature__ = sig.replace(parameters=params)

    return wrapper
