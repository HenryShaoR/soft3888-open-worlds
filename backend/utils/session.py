import hashlib
import inspect
import uuid
from functools import wraps
from typing import Any, Callable

from fastapi import Request
from fastapi.responses import JSONResponse

from database.redis import redis

SESSION_EXPIRATION = 3600


def use_session_id(func: Callable) -> Callable:
    @wraps(func)
    def wrapper(session_id: str, *args: Any, **kwargs: Any) -> Any:
        session_id_str = str(session_id)
        session_id_hash = hashlib.sha256(session_id_str.encode("utf-8")).hexdigest()
        return func(f"session:{session_id_hash}", *args, **kwargs)
    return wrapper


def create_session(user_id: int) -> str:
    session_id = str(uuid.uuid4())
    session_id_hash = hashlib.sha256(session_id.encode("utf-8")).hexdigest()
    redis.set(f"session:{session_id_hash}", user_id, ex=SESSION_EXPIRATION)
    return session_id


@use_session_id
def extend_session(key: str) -> bool:
    return bool(redis.expire(key, SESSION_EXPIRATION))


@use_session_id
def invalidate_session(key: str) -> bool:
    return bool(redis.delete(key))


@use_session_id
def get_user_id(key: str) -> int | None:
    val = redis.get(key)
    if val is None:
        return None
    try:
        return int(val)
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

        user_id = get_user_id(session_id)
        if user_id is None:
            return JSONResponse(status_code=401,
                                content={"error": "Invalid Access Token"})

        extend_session(session_id)

        if not hasattr(request, "state"):
            request.state = type("State", (), {})()

        request.state.user_id = user_id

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
