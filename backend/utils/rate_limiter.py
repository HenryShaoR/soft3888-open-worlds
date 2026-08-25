import hashlib
import os
from dataclasses import dataclass

from database.redis import redis

from fastapi import HTTPException, Request


def _positive_int_env(name: str, default: int) -> int:
    """The env value should be positive integer"""
    raw = os.getenv(name, str(default))
    
    try: 
        value = int(raw)
    except ValueError as error:
        raise RuntimeError(f"{name} must be an integer") from error
    
    if value <= 0:
        raise RuntimeError(f"{name} must be postive or 0.")
    
    return value


IP_RATE_LIMIT_REQUESTS = _positive_int_env(
    "IP_RATE_LIMIT_REQUESTS",
    100,
)
IP_RATE_LIMIT_WINDOW_SECONDS = _positive_int_env(
    "IP_RATE_LIMIT_WINDOW_SECONDS",
    60,
)

EMAIL_RATE_LIMIT_REQUESTS = _positive_int_env(
    "EMAIL_RATE_LIMIT_REQUESTS",
    5,
)
EMAIL_RATE_LIMIT_WINDOW_SECONDS = _positive_int_env(
    "EMAIL_RATE_LIMIT_WINDOW_SECONDS",
    3600,
)

@dataclass(frozen = True)
class RateLimitData:
    allowed: bool
    limit: int
    remaining: int
    retry_after: int
    
def _hash(raw: str) -> str:
    normalised = raw.strip().lower()
    return hashlib.sha256(normalised.encode("utf-8")).hexdigest()

_WINDOW_SCRIPT = """
local current = redis.call("INCR", KEYS[1])

if current == 1 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
end

local ttl = redis.call("TTL", KEYS[1])
return {current, ttl}
"""

def consume_rate_limit(type: str, value: str, limit: int, window_seconds: int) -> RateLimitData:
    """
    Consume one request form a rate limit
    
    type could be "ip" or "email".
    value is the actual address of ip or email
    """
    value_hash = _hash(value)
    key = f"rate-limit:{type}:{value_hash}"
    
    current, ttl = redis.eval(_WINDOW_SCRIPT, 1, key, window_seconds)
    
    current = int(current)
    ttl = max(int(ttl), 1)
    
    return RateLimitData(
        allowed=current <= limit,
        limit = limit,
        remaining= max(limit - current, 0),
        retry_after=ttl,
    )

    
def consume_ip_rate_limit(ip: str) -> RateLimitData:
    return consume_rate_limit("ip", ip, IP_RATE_LIMIT_REQUESTS, IP_RATE_LIMIT_WINDOW_SECONDS)

def consume_email_rate_limit(email: str) -> RateLimitData:
    return consume_rate_limit("email", email, EMAIL_RATE_LIMIT_REQUESTS, EMAIL_RATE_LIMIT_WINDOW_SECONDS)

async def enforce_ip_rate_limit(request: Request) -> None:
    if request.client is None:
        ip = "unknown"
    else:
        ip = request.client.host
        
    result = consume_ip_rate_limit(ip)
    
    if not result.allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many requests from this IP address",
            headers={
                "Retry-After": str(result.retry_after),
                "RateLimit-Limit": str(result.limit),
                "RateLimit-Remaining": str(result.remaining)
            }
        )