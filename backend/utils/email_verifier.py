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


def check_code(email: str, code: str, purpose: str = PURPOSE_REGISTER) -> bool:
    """Validate a code without spending it.

    Pair with :func:`consume_code`, called only once the guarded operation has
    actually happened. Splitting the two keeps a rejected request — a weak
    password, a taken username — from costing the user their code.
    """
    key = _key(email, purpose)
    attempts_key = f"{key}:attempts"

    stored = redis.get(key)
    if stored is None:
        return False

    if secrets.compare_digest(stored.decode("utf-8"), str(code).strip()):
        return True

    # Only wrong guesses are counted, so presenting a correct code twice across
    # a multi-step form does not eat into the budget.
    attempts = redis.incr(attempts_key)
    if attempts == 1:
        redis.expire(attempts_key, CODE_EXPIRATION)
    if attempts >= MAX_ATTEMPTS:
        redis.delete(key, attempts_key)

    return False


def consume_code(email: str, purpose: str = PURPOSE_REGISTER) -> None:
    """Burn a code once the operation it guarded has succeeded."""
    key = _key(email, purpose)
    redis.delete(key, f"{key}:attempts")
