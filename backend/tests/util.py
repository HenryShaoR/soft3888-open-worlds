import hashlib
import importlib
import importlib.util
import os
import sys
import types
from contextlib import contextmanager
from typing import Iterator


BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

fake_logger = types.ModuleType("logger")
fake_logger.log_endpoint = lambda func: func
fake_utils = types.ModuleType("utils")
fake_utils_logger = types.ModuleType("utils.logger")
fake_utils_logger.log_endpoint = fake_logger.log_endpoint
fake_utils_logger.truncate_long_fields = lambda data, *args, **kwargs: data
fake_utils.logger = fake_utils_logger
fake_utils_session = types.ModuleType("utils.session")
fake_utils_session.GUEST_USERNAME = "Guest"
fake_utils_session.GUEST_EMAIL = "guest@openworld.local"
fake_utils_session.create_session = lambda user_id, username=None, is_guest=False: "fake-session-id"
fake_utils_session.require_session = lambda func: func
fake_utils_session.invalidate_session = lambda key: True
fake_utils_session.extend_session = lambda key: True
fake_utils_session.get_session = lambda key: {"user_id": 42, "username": "user", "is_guest": False}
fake_utils.session = fake_utils_session


class FakeRedis:
    @classmethod
    def from_url(cls, url: str) -> "FakeRedis":
        return cls()

    def set(self, key: str, value: str, *args, **kwargs) -> None:
        pass

    def get(self, key: str) -> None:
        return None

    def delete(self, *keys: str) -> int:
        return 0

    def keys(self, pattern: str = "*") -> list:
        return []

    def scan_iter(self, match: str = "*", count: int | None = None):
        return iter(())


fake_redis = types.ModuleType("redis")
fake_redis.Redis = FakeRedis


fake_db = types.ModuleType("db")
fake_db.get_db = lambda: None
fake_database_package = types.ModuleType("database")
fake_database = types.ModuleType("database.database")
fake_database.get_db = lambda: None
fake_database.to_jsonb = lambda val: val
fake_database_package.database = fake_database
fake_database_s3 = types.ModuleType("database.s3")
fake_database_s3.store_image = lambda key, data, content_type="image/webp": key
fake_database_s3.get_presigned_url = lambda key, expires_in=3600: f"https://s3.example.com/{key}"
fake_database_s3.presign_image_url = lambda url_or_key, expires_in=3600: f"https://s3.example.com/{url_or_key}" if url_or_key else None
fake_database_s3.resolve_image_url = lambda image_url=None, s3_key=None, expires_in=3600: image_url if image_url is not None else (f"https://s3.example.com/{s3_key}" if s3_key is not None else None)
fake_database_s3.delete_image = lambda key: True
fake_database_s3.test_connection = lambda: True
fake_database_package.s3 = fake_database_s3
fake_database_package.store_image = fake_database_s3.store_image
fake_database_package.get_presigned_url = fake_database_s3.get_presigned_url
fake_database_package.presign_image_url = fake_database_s3.presign_image_url
fake_database_package.resolve_image_url = fake_database_s3.resolve_image_url
fake_database_package.delete_image = fake_database_s3.delete_image
fake_database_package.test_s3_connection = fake_database_s3.test_connection





# Pure function with no I/O, so the fake tree just re-exports the real behaviour.
fake_utils_hashing = types.ModuleType("utils.hashing")
fake_utils_hashing.hash_password = lambda password: hashlib.sha256(
    str(password).encode("utf-8")
).hexdigest()
fake_utils_hashing.hash_long_string = lambda val, preview_length=100: (
    f"_hash:{hashlib.sha256(str(val).encode('utf-8')).hexdigest()};"
    f"{str(val)[:preview_length]}...{str(val)[-preview_length:]}"
)
fake_utils.hashing = fake_utils_hashing


_templates_spec = importlib.util.spec_from_file_location(
    "utils.email_templates",
    os.path.join(BACKEND_DIR, "utils", "email_templates.py"),
)
fake_utils_email_templates = importlib.util.module_from_spec(_templates_spec)
_templates_spec.loader.exec_module(fake_utils_email_templates)
fake_utils.email_templates = fake_utils_email_templates

_images_spec = importlib.util.spec_from_file_location(
    "utils.images",
    os.path.join(BACKEND_DIR, "utils", "images.py"),
)
fake_utils_images = importlib.util.module_from_spec(_images_spec)
_images_spec.loader.exec_module(fake_utils_images)
fake_utils.images = fake_utils_images
sys.modules["utils.images"] = fake_utils_images



# --- email verification fakes -------------------------------------------------


class InMemoryRedis:
    """Redis stand-in for the email-verifier tests.

    ``FakeRedis`` above is a no-op stub; the verifier needs real get/set/expire
    behaviour. Expiries are counters rather than wall-clock deadlines, so a test
    can expire a key deterministically with ``advance`` instead of sleeping.
    """

    @classmethod
    def from_url(cls, url: str) -> "InMemoryRedis":
        return cls()

    def __init__(self) -> None:
        self.store: dict[str, bytes] = {}
        self.expiries: dict[str, int] = {}

    def _sweep(self) -> None:
        for key, ttl in list(self.expiries.items()):
            if ttl <= 0:
                self.store.pop(key, None)
                self.expiries.pop(key, None)

    def advance(self, seconds: int) -> None:
        """Pretend ``seconds`` have passed, expiring any key whose TTL runs out."""
        for key in list(self.expiries):
            self.expiries[key] -= seconds
        self._sweep()

    def set(
        self,
        key: str,
        value: object,
        ex: int | None = None,
        nx: bool = False,
    ) -> bool | None:
        self._sweep()

        if nx and key in self.store:
            return None

        self.store[key] = str(value).encode("utf-8")
        if ex is not None:
            self.expiries[key] = ex
        else:
            self.expiries.pop(key, None)

        return True

    def get(self, key: str) -> bytes | None:
        self._sweep()
        return self.store.get(key)

    def delete(self, *keys: str) -> int:
        self._sweep()
        removed = 0
        for key in keys:
            if self.store.pop(key, None) is not None:
                removed += 1
            self.expiries.pop(key, None)
        return removed

    def incr(self, key: str) -> int:
        self._sweep()
        value = int(self.store.get(key, b"0")) + 1
        self.store[key] = str(value).encode("utf-8")
        return value

    def expire(self, key: str, seconds: int) -> bool:
        self._sweep()
        if key not in self.store:
            return False
        self.expiries[key] = seconds
        return True

    def ttl(self, key: str) -> int:
        self._sweep()
        if key not in self.store:
            return -2
        return self.expiries.get(key, -1)

    def keys(self, pattern: str = "*") -> list[str]:
        import fnmatch
        self._sweep()
        return [k for k in self.store if fnmatch.fnmatch(k, pattern)]

    def scan_iter(self, match: str = "*", count: int | None = None):
        import fnmatch
        self._sweep()
        for k in list(self.store):
            if fnmatch.fnmatch(k, match):
                yield k

    def pipeline(self) -> "InMemoryPipeline":
        return InMemoryPipeline(self)

    def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        window_seconds: int,
    ) -> list[int]:
        """Emulate the fixed-window Lua script used by the rate limiter."""
        if numkeys != 1:
            raise ValueError("InMemoryRedis.eval only supports one key")

        current = self.incr(key)
        if current == 1:
            self.expire(key, int(window_seconds))

        return [current, self.ttl(key)]


class InMemoryPipeline:
    """Records queued commands and applies them on ``execute``."""

    def __init__(self, client: InMemoryRedis):
        self.client = client
        self.commands: list[tuple] = []

    def __getattr__(self, name: str):
        def queue(*args, **kwargs) -> "InMemoryPipeline":
            self.commands.append((name, args, kwargs))
            return self

        return queue

    def execute(self) -> list:
        results = [
            getattr(self.client, name)(*args, **kwargs)
            for name, args, kwargs in self.commands
        ]
        self.commands.clear()
        return results


fake_database_redis = types.ModuleType("database.redis")
fake_database_redis.redis = InMemoryRedis()
fake_database_package.redis = fake_database_redis


# Never reaches an SMTP server; auth tests patch ``auth.send_email`` to observe calls.
fake_utils_email = types.ModuleType("utils.email")
fake_utils_email.send_email = lambda *args, **kwargs: None
fake_utils.email = fake_utils_email


fake_utils_email_verifier = types.ModuleType("utils.email_verifier")
fake_utils_email_verifier.CODE_EXPIRATION = 300
fake_utils_email_verifier.SEND_COOLDOWN = 60
fake_utils_email_verifier.CODE_LENGTH = 6
fake_utils_email_verifier.MAX_ATTEMPTS = 5
fake_utils_email_verifier.PURPOSE_REGISTER = "register"
fake_utils_email_verifier.PURPOSE_RESET = "reset"
fake_utils_email_verifier.PURPOSES = ("register", "reset")
fake_utils_email_verifier.create_code = lambda email, purpose="register": "123456"
fake_utils_email_verifier.check_code = lambda email, code, purpose="register": True
fake_utils_email_verifier.consume_code = lambda email, purpose="register": None
fake_utils_email_verifier.start_cooldown = lambda email, purpose="register": True
fake_utils_email_verifier.cooldown_remaining = lambda email, purpose="register": 0
fake_utils.email_verifier = fake_utils_email_verifier


fake_utils_rate_limiter = types.ModuleType("utils.rate_limiter")
fake_utils_rate_limiter.consume_email_rate_limit = lambda email: types.SimpleNamespace(
    allowed=True,
    limit=5,
    remaining=4,
    retry_after=3600,
)
fake_utils.rate_limiter = fake_utils_rate_limiter

_cache_spec = importlib.util.spec_from_file_location(
    "utils.cache",
    os.path.join(BACKEND_DIR, "utils", "cache.py"),
)
fake_utils_cache = importlib.util.module_from_spec(_cache_spec)
_cache_spec.loader.exec_module(fake_utils_cache)
fake_utils.cache = fake_utils_cache
sys.modules["utils.cache"] = fake_utils_cache


@contextmanager
def auth_dependency_fakes() -> Iterator[None]:
    original_modules = {
        "db": sys.modules.get("db"),
        "logger": sys.modules.get("logger"),
        "utils": sys.modules.get("utils"),
        "utils.logger": sys.modules.get("utils.logger"),
        "utils.session": sys.modules.get("utils.session"),
        "utils.email": sys.modules.get("utils.email"),
        "utils.email_templates": sys.modules.get("utils.email_templates"),
        "utils.hashing": sys.modules.get("utils.hashing"),
        "utils.email_verifier": sys.modules.get("utils.email_verifier"),
        "utils.rate_limiter": sys.modules.get("utils.rate_limiter"),
        "utils.cache": sys.modules.get("utils.cache"),
        "database": sys.modules.get("database"),
        "database.database": sys.modules.get("database.database"),
        "database.redis": sys.modules.get("database.redis"),
        "database.s3": sys.modules.get("database.s3"),
        "redis": sys.modules.get("redis"),
        "endpoint.auth": sys.modules.get("endpoint.auth"),
        "endpoint.users": sys.modules.get("endpoint.users"),
        "endpoint.entities": sys.modules.get("endpoint.entities"),
        "endpoint.worlds": sys.modules.get("endpoint.worlds"),
    }

    fake_database_redis.redis.store.clear()
    fake_database_redis.redis.expiries.clear()

    sys.modules["db"] = fake_db
    sys.modules["logger"] = fake_logger
    sys.modules["utils"] = fake_utils
    sys.modules["utils.logger"] = fake_utils_logger
    sys.modules["utils.session"] = fake_utils_session
    sys.modules["utils.email"] = fake_utils_email
    sys.modules["utils.email_templates"] = fake_utils_email_templates
    sys.modules["utils.hashing"] = fake_utils_hashing
    sys.modules["utils.email_verifier"] = fake_utils_email_verifier
    sys.modules["utils.rate_limiter"] = fake_utils_rate_limiter
    sys.modules["utils.cache"] = fake_utils_cache
    sys.modules["database"] = fake_database_package
    sys.modules["database.database"] = fake_database
    sys.modules["database.redis"] = fake_database_redis
    sys.modules["database.s3"] = fake_database_s3
    sys.modules["redis"] = fake_redis
    sys.modules.pop("endpoint.auth", None)
    sys.modules.pop("endpoint.users", None)
    sys.modules.pop("endpoint.entities", None)
    sys.modules.pop("endpoint.worlds", None)

    try:
        yield
    finally:
        for name, module in original_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module


def import_real_logger():
    if sys.modules.get("utils.logger") is fake_utils_logger:
        sys.modules.pop("utils.logger", None)
    if sys.modules.get("utils") is fake_utils:
        sys.modules.pop("utils", None)
    return importlib.import_module("utils.logger")


# --- email verification helpers -----------------------------------------------


EMAIL_FAKE_MODULES = {
    "utils": fake_utils,
    "utils.email": fake_utils_email,
    "utils.email_templates": fake_utils_email_templates,
    "utils.email_verifier": fake_utils_email_verifier,
    "utils.rate_limiter": fake_utils_rate_limiter,
    "utils.cache": fake_utils_cache,
    "database": fake_database_package,
    "database.redis": fake_database_redis,
    "database.s3": fake_database_s3,
    "redis": fake_redis,
}



def import_real(module_name: str) -> types.ModuleType:
    """Import the genuine module, dropping any fakes another test left behind."""
    for name, fake in EMAIL_FAKE_MODULES.items():
        if sys.modules.get(name) is fake:
            sys.modules.pop(name, None)
    return importlib.import_module(module_name)


@contextmanager
def real_module_with_fake_redis(module_name: str) -> Iterator[types.ModuleType]:
    """Import a real ``utils`` module against :class:`InMemoryRedis`.

    Used by the email-verifier tests, which exercise the genuine Redis key and
    TTL logic without needing a Redis server.
    """
    tracked = ["database", "database.redis", "redis", "utils", module_name]
    original_modules = {name: sys.modules.get(name) for name in tracked}

    # A fake ``utils`` left behind by another test would shadow the real package.
    if sys.modules.get("utils") is fake_utils:
        sys.modules.pop("utils", None)

    fake_database_redis.redis = InMemoryRedis()
    sys.modules["database"] = fake_database_package
    sys.modules["database.redis"] = fake_database_redis
    sys.modules["redis"] = fake_redis
    sys.modules.pop(module_name, None)

    try:
        yield importlib.import_module(module_name)
    finally:
        for name, module in original_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module
