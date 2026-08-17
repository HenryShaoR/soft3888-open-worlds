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
fake_utils = types.ModuleType("utils")
fake_utils_logger = types.ModuleType("utils.logger")
fake_utils_logger.log_endpoint = fake_logger.log_endpoint
fake_utils.logger = fake_utils_logger
fake_utils_session = types.ModuleType("utils.session")
fake_utils_session.create_session = lambda user_id: "fake-session-id"
fake_utils_session.require_session = lambda func: func
fake_utils.session = fake_utils_session
fake_utils_password_reset = types.ModuleType("utils.password_reset")
fake_utils_password_reset.MIN_PASSWORD_LENGTH = 8
fake_utils_password_reset.create_reset_token = lambda user_id: "fake-reset-token"
fake_utils_password_reset.consume_reset_token = lambda token: None
fake_utils_password_reset.send_reset_email = lambda to_email, token: None
fake_utils_password_reset.start_cooldown = lambda email: True
fake_utils.password_reset = fake_utils_password_reset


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
fake_database_package = types.ModuleType("database")
fake_database = types.ModuleType("database.database")
fake_database.get_db = lambda: None
fake_database_package.database = fake_database


@contextmanager
def auth_dependency_fakes() -> Iterator[None]:
    original_modules = {
        "db": sys.modules.get("db"),
        "logger": sys.modules.get("logger"),
        "utils": sys.modules.get("utils"),
        "utils.logger": sys.modules.get("utils.logger"),
        "utils.session": sys.modules.get("utils.session"),
        "utils.password_reset": sys.modules.get("utils.password_reset"),
        "database": sys.modules.get("database"),
        "database.database": sys.modules.get("database.database"),
        "redis": sys.modules.get("redis"),
        "endpoint.auth": sys.modules.get("endpoint.auth"),
    }

    sys.modules["db"] = fake_db
    sys.modules["logger"] = fake_logger
    sys.modules["utils"] = fake_utils
    sys.modules["utils.logger"] = fake_utils_logger
    sys.modules["utils.session"] = fake_utils_session
    sys.modules["utils.password_reset"] = fake_utils_password_reset
    sys.modules["database"] = fake_database_package
    sys.modules["database.database"] = fake_database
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
    if sys.modules.get("utils.logger") is fake_utils_logger:
        sys.modules.pop("utils.logger", None)
    if sys.modules.get("utils") is fake_utils:
        sys.modules.pop("utils", None)
    return importlib.import_module("utils.logger")
