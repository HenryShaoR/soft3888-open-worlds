import asyncio
import inspect
import json
import logging
from datetime import datetime, timezone
from functools import wraps
from typing import Any, Callable

from fastapi import BackgroundTasks, Request
from psycopg.types.json import Jsonb

from database import database
from utils.hashing import hash_password, hash_long_string

logger = logging.getLogger("api_logger")

# Credentials that must never reach api_logs in the clear. A verification code
# is short-lived, but while it is live it is enough to reset an account.
SENSITIVE_FIELDS = ("password", "code")

MAX_LOG_FIELD_LENGTH = 200
LOG_PREVIEW_LENGTH = 100


def is_already_hashed(s: str, preview_length: int = LOG_PREVIEW_LENGTH) -> bool:
    """Check if a string was already truncated and hashed by truncate_long_fields."""
    expected_len = 6 + 64 + 1 + preview_length + 3 + preview_length
    if len(s) == expected_len and s.startswith("_hash:"):
        hex_part = s[6:70]
        if (
            s[70] == ";"
            and all(c in "0123456789abcdef" for c in hex_part)
            and s[71 + preview_length : 71 + preview_length + 3] == "..."
        ):
            return True
    return False


def truncate_long_fields(
    data: Any,
    max_length: int = MAX_LOG_FIELD_LENGTH,
    preview_length: int = LOG_PREVIEW_LENGTH,
) -> Any:
    """Recursively truncate long string fields in payloads/responses for logging.

    If a string exceeds max_length characters, it is recorded as:
    _hash:<sha256>;<first 100 chars>...<last 100 chars>
    """
    if isinstance(data, str):
        if len(data) > max_length:
            if is_already_hashed(data, preview_length):
                return data
            return hash_long_string(data, preview_length=preview_length)
        return data
    if isinstance(data, dict):
        return {k: truncate_long_fields(v, max_length, preview_length) for k, v in data.items()}
    if isinstance(data, list):
        return [truncate_long_fields(item, max_length, preview_length) for item in data]
    if isinstance(data, tuple):
        return tuple(truncate_long_fields(item, max_length, preview_length) for item in data)
    if isinstance(data, set):
        return {truncate_long_fields(item, max_length, preview_length) for item in data}
    if isinstance(data, Jsonb):
        transformed = truncate_long_fields(data.obj, max_length, preview_length)
        if transformed == data.obj:
            return data
        return Jsonb(transformed)
    return data


def hash_sensitive_fields(payload: Any) -> Any:
    """Replace every credential in the payload with its SHA-256 digest.

    api_logs stores the raw request body, so without this the password and
    verification code submitted to /register, /login and /reset-password would
    be persisted verbatim.
    """
    if not isinstance(payload, dict):
        return payload

    hashed = dict(payload)
    for field in SENSITIVE_FIELDS:
        if isinstance(hashed.get(field), str):
            hashed[field] = hash_password(hashed[field])
    return hashed


def insert_api_log(
    user_id: int | None,
    url: str,
    payload: Any,
    ip_address: str | None,
    status_code: int | None,
    response: Any,
    created_at: datetime | None = None,
    resolved_at: datetime | None = None,
) -> None:
    """Inserts a complete API log record into the database in a background task."""
    try:
        payload_jsonb = None
        if payload is not None:
            processed_payload = truncate_long_fields(payload)
            if isinstance(processed_payload, Jsonb):
                payload_jsonb = processed_payload
            else:
                payload_jsonb = database.to_jsonb(processed_payload)

        response_jsonb = None
        if response is not None:
            processed_response = truncate_long_fields(response)
            if isinstance(processed_response, Jsonb):
                response_jsonb = processed_response
            elif isinstance(processed_response, (dict, list, int, float, bool, str)):
                response_jsonb = database.to_jsonb(processed_response)
            else:
                response_jsonb = database.to_jsonb({"_string_response": str(processed_response)})

        with database.get_db() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    INSERT INTO api_logs (user_id, created_at, resolved_at, url, payload, status_code, response, ip_address)
                    VALUES (%s, COALESCE(%s, NOW()), COALESCE(%s, NOW()), %s, %s, %s, %s, %s);
                    """,
                    (
                        user_id,
                        created_at,
                        resolved_at,
                        url,
                        payload_jsonb,
                        status_code,
                        response_jsonb,
                        ip_address,
                    ),
                )
                conn.commit()
    except Exception as e:
        logger.error("Failed to insert api log to database: %s", e)


async def _extract_request_payload(request: Request | None) -> Any:
    """Extracts JSON payload or raw text from request without exhausting body stream."""
    if request is None:
        return None
    try:
        body = await request.body()
        if not body:
            return None
        try:
            return json.loads(body)
        except Exception:
            return {"_raw": body.decode("utf-8", errors="replace")}
    except Exception:
        return None


def _format_response_for_log(response: Any) -> Any:
    """Formats response object into JSON-serializable structure for logging."""
    if response is None:
        return None
    if isinstance(response, (dict, list, int, float, bool, str)):
        return response
    if hasattr(response, "model_dump") and callable(response.model_dump):
        return response.model_dump()
    if hasattr(response, "dict") and callable(response.dict):
        return response.dict()
    if hasattr(response, "body") and isinstance(response.body, bytes):
        try:
            return json.loads(response.body)
        except Exception:
            return {"_string_response": response.body.decode("utf-8", errors="replace")}
    return {"_string_response": str(response)}


def get_client_ip(request: Request | None) -> str | None:
    """Extract client IP address with priority: CF-Connecting-IP > X-Real-IP > X-Forwarded-For > request.client.host."""
    if request is None:
        return None

    headers = getattr(request, "headers", None)
    if headers is not None and hasattr(headers, "get"):
        # 1. Cloudflare connecting IP
        cf_ip = headers.get("cf-connecting-ip") or headers.get("CF-Connecting-IP")
        if cf_ip and isinstance(cf_ip, str) and cf_ip.strip():
            return cf_ip.strip()

        # 2. Nginx validated Real IP
        real_ip = headers.get("x-real-ip") or headers.get("X-Real-IP")
        if real_ip and isinstance(real_ip, str) and real_ip.strip():
            return real_ip.strip()

        # 3. X-Forwarded-For (leftmost client IP)
        forwarded_for = headers.get("x-forwarded-for") or headers.get("X-Forwarded-For")
        if forwarded_for and isinstance(forwarded_for, str):
            ips = [ip.strip() for ip in forwarded_for.split(",") if ip.strip()]
            if ips:
                return ips[0]

    client = getattr(request, "client", None)
    if client is not None:
        host = getattr(client, "host", None)
        if host:
            return host

    return None


def log_endpoint(func: Callable) -> Callable:
    """Decorator to log endpoint requests and responses asynchronously using FastAPI BackgroundTasks."""
    sig = inspect.signature(func)
    func_params = sig.parameters
    has_bg = "background_tasks" in func_params
    has_req = "request" in func_params
    has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in func_params.values())

    @wraps(func)
    async def wrapper(*args: Any, **kwargs: Any) -> Any:
        request: Request | None = kwargs.get("request")
        background_tasks: BackgroundTasks | None = kwargs.get("background_tasks")

        created_at = datetime.now(timezone.utc)
        payload = truncate_long_fields(hash_sensitive_fields(await _extract_request_payload(request)))
        url = f"{request.method}: {request.url}" if request is not None else "UNKNOWN"
        ip_address = get_client_ip(request)

        func_kwargs = dict(kwargs)
        if not has_bg and not has_var_kw:
            func_kwargs.pop("background_tasks", None)
        if not has_req and not has_var_kw:
            func_kwargs.pop("request", None)

        try:
            result = func(*args, **func_kwargs)
            if inspect.isawaitable(result):
                response = await result
            else:
                response = result

            resolved_at = datetime.now(timezone.utc)
            status_code = getattr(response, "status_code", 200)
            formatted_response = truncate_long_fields(_format_response_for_log(response))
            user_id = getattr(getattr(request, "state", None), "user_id", None)

            if background_tasks is not None:
                background_tasks.add_task(
                    insert_api_log,
                    user_id=user_id,
                    url=url,
                    payload=payload,
                    ip_address=ip_address,
                    status_code=status_code,
                    response=formatted_response,
                    created_at=created_at,
                    resolved_at=resolved_at,
                )
            else:
                asyncio.create_task(
                    asyncio.to_thread(
                        insert_api_log,
                        user_id=user_id,
                        url=url,
                        payload=payload,
                        ip_address=ip_address,
                        status_code=status_code,
                        response=formatted_response,
                        created_at=created_at,
                        resolved_at=resolved_at,
                    )
                )

            return response

        except Exception as e:
            resolved_at = datetime.now(timezone.utc)
            status_code = getattr(e, "status_code", 500)
            error_response = truncate_long_fields({"_error": str(e)})
            user_id = getattr(getattr(request, "state", None), "user_id", None)

            asyncio.create_task(
                asyncio.to_thread(
                    insert_api_log,
                    user_id=user_id,
                    url=url,
                    payload=payload,
                    ip_address=ip_address,
                    status_code=status_code,
                    response=error_response,
                    created_at=created_at,
                    resolved_at=resolved_at,
                )
            )
            raise

    params = list(func_params.values())

    def _insert_param(param: inspect.Parameter) -> None:
        for i, p in enumerate(params):
            if p.kind == inspect.Parameter.VAR_KEYWORD:
                params.insert(i, param)
                return
        params.append(param)

    if not has_req:
        _insert_param(inspect.Parameter("request", inspect.Parameter.KEYWORD_ONLY, annotation=Request, default=None))
    if not has_bg:
        _insert_param(inspect.Parameter("background_tasks", inspect.Parameter.KEYWORD_ONLY, annotation=BackgroundTasks, default=None))

    wrapper.__signature__ = sig.replace(parameters=params)
    return wrapper
