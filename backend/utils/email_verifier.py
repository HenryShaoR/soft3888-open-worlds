import hashlib
import secrets

from database.redis import redis

CODE_EXPIRATION = 300
CODE_LENGTH = 6
MAX_ATTEMPTS = 5
SEND_COOLDOWN = 60


def _key(email: str) -> str:
    email_hash = hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()
    return f"verify:{email_hash}"


def start_cooldown(email: str) -> bool:
    return bool(redis.set(f"{_key(email)}:cooldown", 1, ex=SEND_COOLDOWN, nx=True))


def cooldown_remaining(email: str) -> int:
    return max(redis.ttl(f"{_key(email)}:cooldown"), 0)


def create_code(email: str) -> str:
    code = f"{secrets.randbelow(10 ** CODE_LENGTH):0{CODE_LENGTH}d}"
    key = _key(email)

    pipe = redis.pipeline()
    pipe.set(key, code, ex=CODE_EXPIRATION)
    pipe.delete(f"{key}:attempts")
    pipe.execute()

    return code


def verify_code(email: str, code: str) -> bool:
    key = _key(email)
    attempts_key = f"{key}:attempts"

    stored = redis.get(key)
    if stored is None:
        return False

    attempts = redis.incr(attempts_key)
    if attempts == 1:
        redis.expire(attempts_key, CODE_EXPIRATION)
    if attempts > MAX_ATTEMPTS:
        redis.delete(key, attempts_key)
        return False

    if not secrets.compare_digest(stored.decode("utf-8"), str(code).strip()):
        return False

    redis.delete(key, attempts_key)
    return True
