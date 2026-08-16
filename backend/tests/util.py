import importlib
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


class FakeRedis:
    @classmethod
    def from_url(cls, url: str) -> "FakeRedis":
        return cls()

    def set(self, key: str, value: str) -> None:
        pass


fake_redis = types.ModuleType("redis")
fake_redis.Redis = FakeRedis


fake_db = types.ModuleType("db")
fake_db.get_db = lambda: None


@contextmanager
def auth_dependency_fakes() -> Iterator[None]:
    original_modules = {
        "db": sys.modules.get("db"),
        "logger": sys.modules.get("logger"),
        "redis": sys.modules.get("redis"),
        "endpoint.auth": sys.modules.get("endpoint.auth"),
    }

    sys.modules["db"] = fake_db
    sys.modules["logger"] = fake_logger
    sys.modules["redis"] = fake_redis
    sys.modules.pop("endpoint.auth", None)

    try:
        yield
    finally:
        for name, module in original_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module


def import_real_logger():
    if sys.modules.get("logger") is fake_logger:
        sys.modules.pop("logger", None)
    return importlib.import_module("logger")
