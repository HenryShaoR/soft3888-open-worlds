import hashlib
import secrets

from database.redis import redis

CODE_EXPIRATION = 300
CODE_LENGTH = 6
MAX_ATTEMPTS = 5
SEND_COOLDOWN = 60

PURPOSE_REGISTER = "register"
PURPOSE_RESET = "reset"
PURPOSES = (PURPOSE_REGISTER, PURPOSE_RESET)


def _key(email: str, purpose: str = PURPOSE_REGISTER) -> str:
    """Codes are namespaced by purpose so a signup code cannot reset a password."""
    email_hash = hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()
    return f"verify:{purpose}:{email_hash}"


def start_cooldown(email: str, purpose: str = PURPOSE_REGISTER) -> bool:
    key = f"{_key(email, purpose)}:cooldown"
    return bool(redis.set(key, 1, ex=SEND_COOLDOWN, nx=True))


def cooldown_remaining(email: str, purpose: str = PURPOSE_REGISTER) -> int:
    return max(redis.ttl(f"{_key(email, purpose)}:cooldown"), 0)


def create_code(email: str, purpose: str = PURPOSE_REGISTER) -> str:
    code = f"{secrets.randbelow(10 ** CODE_LENGTH):0{CODE_LENGTH}d}"
    key = _key(email, purpose)

    pipe = redis.pipeline()
    pipe.set(key, code, ex=CODE_EXPIRATION)
    pipe.delete(f"{key}:attempts")
    pipe.execute()

    return code


def verify_code(email: str, code: str, purpose: str = PURPOSE_REGISTER) -> bool:
    key = _key(email, purpose)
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
