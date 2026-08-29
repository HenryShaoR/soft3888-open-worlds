import asyncio
import hashlib
import inspect
import json
import logging
import os
import sys
import unittest
from datetime import datetime, timezone
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

# Ensure backend directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse, PlainTextResponse
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from database import database
from utils import logger
from utils.logger import (
    _extract_request_payload,
    _format_response_for_log,
    get_client_ip,
    insert_api_log,
    is_already_hashed,
    log_endpoint,
    truncate_long_fields,
)


def tearDownModule():
    """Ensure database connection pool threads are cleanly closed after tests."""
    try:
        database.pool.close()
    except Exception:
        pass



class SpyCursor:
    """Spy DB cursor tracking executed queries and parameters."""

    def __init__(self, spy_db: "SpyDatabase", fail: bool = False):
        self.spy_db = spy_db
        self.fail = fail

    def execute(self, query: str, params: tuple | None = None) -> None:
        if self.fail:
            raise RuntimeError("Forced database execution error for testing")
        entry = {
            "query": " ".join(query.split()),
            "params": params,
        }
        self.spy_db.queries.append(entry)

    def fetchone(self) -> dict[str, Any]:
        return {"log_id": len(self.spy_db.queries)}

    def fetchall(self) -> list[dict[str, Any]]:
        return []

    def __enter__(self) -> "SpyCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class SpyConnection:
    """Spy DB connection tracking commits and connection lifecycle."""

    def __init__(self, spy_db: "SpyDatabase", fail: bool = False):
        self.spy_db = spy_db
        self.fail = fail
        self.committed = False
        self.closed = False

    def cursor(self) -> SpyCursor:
        return SpyCursor(self.spy_db, fail=self.fail)

    def commit(self) -> None:
        self.committed = True
        self.spy_db.commit_count += 1

    def close(self) -> None:
        self.closed = True

    def __enter__(self) -> "SpyConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class SpyDatabase:
    """Spy database double replacing db.get_db for inspection."""

    def __init__(self):
        self.queries: list[dict[str, Any]] = []
        self.commit_count: int = 0
        self.connection_count: int = 0
        self.fail_next: bool = False

    def get_db(self) -> SpyConnection:
        self.connection_count += 1
        fail = self.fail_next
        self.fail_next = False
        return SpyConnection(self, fail=fail)

    @property
    def last_query(self) -> dict[str, Any] | None:
        return self.queries[-1] if self.queries else None

    @property
    def last_params(self) -> tuple | None:
        return self.queries[-1]["params"] if self.queries else None

    def reset(self) -> None:
        self.queries.clear()
        self.commit_count = 0
        self.connection_count = 0
        self.fail_next = False


class TestInsertApiLog(unittest.TestCase):
    """Unit tests for insert_api_log branches using SpyDatabase."""

    def setUp(self):
        self.spy_db = SpyDatabase()
        self.patcher = patch("utils.logger.database.get_db", side_effect=self.spy_db.get_db)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    def test_insert_with_jsonb_payload_and_jsonb_response(self):
        """Branch: payload is Jsonb instance and response is Jsonb instance."""
        payload = Jsonb({"action": "test"})
        response = Jsonb({"status": "ok"})

        insert_api_log(
            user_id=10,
            url="POST: http://test/api",
            payload=payload,
            ip_address="127.0.0.1",
            status_code=200,
            response=response,
        )

        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.commit_count, 1)

        params = self.spy_db.last_params
        self.assertEqual(params[0], 10)  # user_id
        self.assertEqual(params[3], "POST: http://test/api")  # url
        self.assertIs(params[4], payload)  # payload directly kept as Jsonb
        self.assertEqual(params[5], 200)  # status_code
        self.assertIs(params[6], response)  # response directly kept as Jsonb
        self.assertEqual(params[7], "127.0.0.1")  # ip_address

    def test_insert_with_dict_payload_and_primitive_response(self):
        """Branch: payload is dict (converted to Jsonb) and response is primitive list/int/str."""
        insert_api_log(
            user_id=None,
            url="GET: http://test/items",
            payload={"filter": "active"},
            ip_address=None,
            status_code=200,
            response=["item1", "item2"],
        )

        self.assertEqual(len(self.spy_db.queries), 1)
        params = self.spy_db.last_params
        self.assertIsNone(params[0])
        self.assertIsInstance(params[4], Jsonb)
        self.assertEqual(params[4].obj, {"filter": "active"})
        self.assertIsInstance(params[6], Jsonb)
        self.assertEqual(params[6].obj, ["item1", "item2"])

    def test_insert_with_none_payload_and_none_response(self):
        """Branch: payload is None and response is None."""
        insert_api_log(
            user_id=1,
            url="DELETE: http://test/item/5",
            payload=None,
            ip_address="10.0.0.1",
            status_code=204,
            response=None,
        )

        self.assertEqual(len(self.spy_db.queries), 1)
        params = self.spy_db.last_params
        self.assertIsNone(params[4])  # payload_jsonb is None
        self.assertIsNone(params[6])  # response_jsonb is None

    def test_insert_with_custom_object_response_fallback(self):
        """Branch: response is custom non-primitive object (fallback to _string_response)."""
        class CustomResponse:
            def __str__(self):
                return "CustomObjectString"

        insert_api_log(
            user_id=2,
            url="GET: http://test/custom",
            payload=None,
            ip_address=None,
            status_code=200,
            response=CustomResponse(),
        )

        params = self.spy_db.last_params
        self.assertIsInstance(params[6], Jsonb)
        self.assertEqual(params[6].obj, {"_string_response": "CustomObjectString"})

    def test_insert_with_explicit_timestamps(self):
        """Branch: created_at and resolved_at provided explicitly."""
        t1 = datetime(2026, 8, 16, 10, 0, 0, tzinfo=timezone.utc)
        t2 = datetime(2026, 8, 16, 10, 0, 1, tzinfo=timezone.utc)

        insert_api_log(
            user_id=3,
            url="GET: http://test/time",
            payload=None,
            ip_address=None,
            status_code=200,
            response={"ok": True},
            created_at=t1,
            resolved_at=t2,
        )

        params = self.spy_db.last_params
        self.assertEqual(params[1], t1)
        self.assertEqual(params[2], t2)

    def test_insert_db_exception_caught_gracefully(self):
        """Branch: DB query raises exception and is caught without raising to caller."""
        self.spy_db.fail_next = True

        with patch("utils.logger.logger.error") as mock_log_err:
            # Should not raise exception
            insert_api_log(
                user_id=1,
                url="GET: http://test/fail",
                payload=None,
                ip_address=None,
                status_code=500,
                response={"error": "fail"},
            )
            mock_log_err.assert_called_once()


class TestExtractRequestPayload(unittest.IsolatedAsyncioTestCase):
    """Unit tests for _extract_request_payload branches."""

    async def test_extract_payload_none_request(self):
        """Branch: request is None."""
        res = await _extract_request_payload(None)
        self.assertIsNone(res)

    async def test_extract_payload_empty_body(self):
        """Branch: request body is empty bytes."""
        mock_req = MagicMock(spec=Request)
        mock_req.body = AsyncMock(return_value=b"")
        res = await _extract_request_payload(mock_req)
        self.assertIsNone(res)

    async def test_extract_payload_valid_json(self):
        """Branch: request body contains valid JSON bytes."""
        mock_req = MagicMock(spec=Request)
        mock_req.body = AsyncMock(return_value=b'{"username":"alice","count":5}')
        res = await _extract_request_payload(mock_req)
        self.assertEqual(res, {"username": "alice", "count": 5})

    async def test_extract_payload_invalid_json_fallback_raw(self):
        """Branch: request body contains non-JSON bytes."""
        mock_req = MagicMock(spec=Request)
        mock_req.body = AsyncMock(return_value=b"plain text data")
        res = await _extract_request_payload(mock_req)
        self.assertEqual(res, {"_raw": "plain text data"})

    async def test_extract_payload_exception_returns_none(self):
        """Branch: request.body() raises exception."""
        mock_req = MagicMock(spec=Request)
        mock_req.body = AsyncMock(side_effect=RuntimeError("Stream consumed or broken"))
        res = await _extract_request_payload(mock_req)
        self.assertIsNone(res)


class TestFormatResponseForLog(unittest.TestCase):
    """Unit tests for _format_response_for_log branches."""

    def test_format_none(self):
        """Branch: response is None."""
        self.assertIsNone(_format_response_for_log(None))

    def test_format_primitives(self):
        """Branch: response is dict, list, int, float, bool, str."""
        self.assertEqual(_format_response_for_log({"a": 1}), {"a": 1})
        self.assertEqual(_format_response_for_log([1, 2]), [1, 2])
        self.assertEqual(_format_response_for_log("hello"), "hello")
        self.assertEqual(_format_response_for_log(42), 42)
        self.assertEqual(_format_response_for_log(3.14), 3.14)
        self.assertEqual(_format_response_for_log(True), True)

    def test_format_pydantic_v2_model_dump(self):
        """Branch: response has model_dump method."""
        class ItemModel(BaseModel):
            title: str
            cost: float

        item = ItemModel(title="book", cost=19.99)
        self.assertEqual(_format_response_for_log(item), {"title": "book", "cost": 19.99})

    def test_format_pydantic_v1_dict(self):
        """Branch: response has dict method."""
        class LegacyModel:
            def dict(self):
                return {"legacy_key": "legacy_val"}

        self.assertEqual(_format_response_for_log(LegacyModel()), {"legacy_key": "legacy_val"})

    def test_format_response_with_json_bytes_body(self):
        """Branch: response object has JSON bytes in body attribute."""
        resp = JSONResponse(content={"msg": "from response body"}, status_code=200)
        self.assertEqual(_format_response_for_log(resp), {"msg": "from response body"})

    def test_format_response_with_non_json_bytes_body(self):
        """Branch: response object has non-JSON bytes in body attribute."""
        resp = PlainTextResponse(content="plain body content", status_code=200)
        self.assertEqual(_format_response_for_log(resp), {"_string_response": "plain body content"})

    def test_format_custom_object_fallback(self):
        """Branch: arbitrary object without model_dump, dict, or body."""
        class UnknownObj:
            def __str__(self):
                return "MyUnknownObj"

        self.assertEqual(_format_response_for_log(UnknownObj()), {"_string_response": "MyUnknownObj"})


class TestLogEndpointDecoratorIntegration(unittest.IsolatedAsyncioTestCase):
    """Integration tests for @log_endpoint with ASGI invocations and SpyDatabase."""

    def setUp(self):
        self.spy_db = SpyDatabase()
        self.patcher = patch("utils.logger.database.get_db", side_effect=self.spy_db.get_db)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    async def _call_asgi(
        self,
        app_instance: FastAPI,
        method: str,
        path: str,
        body: bytes = b"",
        headers: dict[str, str] | None = None,
        client_ip: str = "127.0.0.1",
    ) -> tuple[int | None, bytes]:
        headers_list = []
        if headers:
            for k, v in headers.items():
                headers_list.append((k.lower().encode("latin-1"), v.encode("latin-1")))

        scope = {
            "type": "http",
            "method": method,
            "path": path,
            "headers": headers_list,
            "query_string": b"",
            "client": (client_ip, 12345),
            "server": ("127.0.0.1", 8000),
            "scheme": "http",
        }

        received_status = None
        received_body = b""

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(msg):
            nonlocal received_status, received_body
            if msg["type"] == "http.response.start":
                received_status = msg["status"]
            elif msg["type"] == "http.response.body":
                received_body += msg.get("body", b"")

        try:
            await app_instance(scope, receive, send)
        except Exception:
            pass

        return received_status, received_body

    async def test_sync_endpoint_without_parameters(self):
        """Branch: Sync endpoint with no request/bg parameters in func signature."""
        app = FastAPI()

        @app.get("/sync-no-args")
        @log_endpoint
        def sync_no_args():
            return {"status": "ok", "mode": "sync"}

        status, body = await self._call_asgi(app, "GET", "/sync-no-args", client_ip="10.10.10.1")

        self.assertEqual(status, 200)
        self.assertIn(b'"mode":"sync"', body)
        self.assertEqual(len(self.spy_db.queries), 1)

        params = self.spy_db.last_params
        self.assertIsNone(params[0])  # user_id
        self.assertEqual(params[3], "GET: http://127.0.0.1:8000/sync-no-args")
        self.assertIsNone(params[4])  # payload
        self.assertEqual(params[5], 200)  # status_code
        self.assertEqual(params[6].obj, {"status": "ok", "mode": "sync"})
        self.assertEqual(params[7], "10.10.10.1")  # ip_address

    async def test_async_endpoint_with_request_and_state_user_id(self):
        """Branch: Async endpoint with Request in signature and user_id in request.state."""
        app = FastAPI()

        @app.get("/user-profile")
        @log_endpoint
        async def user_profile(request: Request):
            request.state.user_id = 99
            return {"user": 99, "profile": "active"}

        status, body = await self._call_asgi(app, "GET", "/user-profile", client_ip="172.16.0.2")

        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)

        params = self.spy_db.last_params
        self.assertEqual(params[0], 99)  # extracted user_id from state
        self.assertEqual(params[3], "GET: http://127.0.0.1:8000/user-profile")
        self.assertEqual(params[5], 200)
        self.assertEqual(params[6].obj, {"user": 99, "profile": "active"})
        self.assertEqual(params[7], "172.16.0.2")

    async def test_endpoint_with_native_background_tasks(self):
        """Branch: Endpoint that declares BackgroundTasks in signature and adds own tasks."""
        app = FastAPI()
        custom_task_executed = False

        def custom_task():
            nonlocal custom_task_executed
            custom_task_executed = True

        @app.post("/do-work")
        @log_endpoint
        def do_work(background_tasks: BackgroundTasks):
            background_tasks.add_task(custom_task)
            return {"task": "scheduled"}

        status, body = await self._call_asgi(app, "POST", "/do-work")

        self.assertEqual(status, 200)
        self.assertTrue(custom_task_executed)
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[5], 200)

    async def test_post_endpoint_with_pydantic_body(self):
        """Branch: Endpoint with Pydantic request model and JSON body payload."""
        app = FastAPI()

        class Product(BaseModel):
            name: str
            price: float

        @app.post("/products")
        @log_endpoint
        async def create_product(product: Product):
            return {"created_product": product.name, "amount": product.price}

        payload_bytes = b'{"name":"laptop","price":999.95}'
        status, body = await self._call_asgi(
            app,
            "POST",
            "/products",
            body=payload_bytes,
            headers={"content-type": "application/json"},
        )

        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)

        params = self.spy_db.last_params
        self.assertEqual(params[4].obj, {"name": "laptop", "price": 999.95})  # payload
        self.assertEqual(params[6].obj, {"created_product": "laptop", "amount": 999.95})

    async def test_endpoint_returning_custom_response_status(self):
        """Branch: Endpoint returning Response with custom status_code (e.g. 201)."""
        app = FastAPI()

        @app.post("/custom-status")
        @log_endpoint
        def custom_status():
            return JSONResponse(status_code=201, content={"created": True})

        status, body = await self._call_asgi(app, "POST", "/custom-status")

        self.assertEqual(status, 201)
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[5], 201)
        self.assertEqual(self.spy_db.last_params[6].obj, {"created": True})

    async def test_endpoint_raising_http_exception(self):
        """Branch: Endpoint raising HTTPException (e.g. 404)."""
        app = FastAPI()

        @app.get("/not-found")
        @log_endpoint
        def not_found():
            raise HTTPException(status_code=404, detail="Item not found in database")

        status, body = await self._call_asgi(app, "GET", "/not-found")
        await asyncio.sleep(0.05)  # Allow async background task to execute

        self.assertEqual(status, 404)
        self.assertEqual(len(self.spy_db.queries), 1)

        params = self.spy_db.last_params
        self.assertEqual(params[5], 404)  # status_code
        self.assertEqual(params[6].obj, {"_error": "404: Item not found in database"})

    async def test_endpoint_raising_unhandled_exception(self):
        """Branch: Endpoint raising unhandled Exception (500)."""
        app = FastAPI()

        @app.get("/crash")
        @log_endpoint
        def crash():
            raise RuntimeError("Unexpected server error occurred")

        status, body = await self._call_asgi(app, "GET", "/crash")
        await asyncio.sleep(0.05)  # Allow async background task to execute

        self.assertEqual(status, 500)
        self.assertEqual(len(self.spy_db.queries), 1)

        params = self.spy_db.last_params
        self.assertEqual(params[5], 500)  # default 500 status_code
        self.assertIn("Unexpected server error occurred", params[6].obj["_error"])

    async def test_direct_wrapper_call_without_background_tasks_fallback(self):
        """Branch: Direct wrapper call when background_tasks is None (fallback asyncio.create_task)."""
        @log_endpoint
        async def direct_endpoint():
            return {"direct": "success"}

        # Call wrapper directly without passing background_tasks
        res = await direct_endpoint()
        await asyncio.sleep(0.05)  # Allow asyncio.create_task to complete

        self.assertEqual(res, {"direct": "success"})
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[5], 200)
        self.assertEqual(self.spy_db.last_params[6].obj, {"direct": "success"})

    def test_signature_adaptation_with_var_kw(self):
        """Branch: Signature manipulation on function with **kwargs."""
        def func_with_kwargs(a: int, **kwargs):
            return {"a": a, "kwargs": kwargs}

        wrapped = log_endpoint(func_with_kwargs)
        sig = inspect.signature(wrapped)
        param_names = list(sig.parameters.keys())

        # Verify request and background_tasks were added before **kwargs
        self.assertIn("request", param_names)
        self.assertIn("background_tasks", param_names)
        self.assertEqual(param_names[-1], "kwargs")
        self.assertEqual(sig.parameters["kwargs"].kind, inspect.Parameter.VAR_KEYWORD)

    async def test_endpoint_logging_with_cf_connecting_ip(self):
        """CF-Connecting-IP header is prioritized for logging."""
        app = FastAPI()

        @app.get("/cf-test")
        @log_endpoint
        def cf_test():
            return {"status": "ok"}

        status, body = await self._call_asgi(
            app,
            "GET",
            "/cf-test",
            client_ip="127.0.0.1",
            headers={
                "CF-Connecting-IP": "203.0.113.88",
                "X-Real-IP": "10.0.0.1",
                "X-Forwarded-For": "10.0.0.2",
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[7], "203.0.113.88")

    async def test_endpoint_logging_with_x_real_ip(self):
        """X-Real-IP header is logged when CF-Connecting-IP is absent."""
        app = FastAPI()

        @app.get("/real-ip-test")
        @log_endpoint
        def real_ip_test():
            return {"status": "ok"}

        status, body = await self._call_asgi(
            app,
            "GET",
            "/real-ip-test",
            client_ip="127.0.0.1",
            headers={
                "X-Real-IP": "198.51.100.77",
                "X-Forwarded-For": "10.0.0.2, 10.0.0.3",
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[7], "198.51.100.77")

    async def test_endpoint_logging_with_x_forwarded_for(self):
        """Leftmost IP in X-Forwarded-For is logged when CF and Real-IP are absent."""
        app = FastAPI()

        @app.get("/xff-test")
        @log_endpoint
        def xff_test():
            return {"status": "ok"}

        status, body = await self._call_asgi(
            app,
            "GET",
            "/xff-test",
            client_ip="127.0.0.1",
            headers={
                "X-Forwarded-For": " 192.0.2.66 , 10.0.0.2 ",
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)
        self.assertEqual(self.spy_db.last_params[7], "192.0.2.66")


class TestTruncateLongFields(unittest.TestCase):
    """Unit tests for truncate_long_fields and is_already_hashed."""

    def test_short_string_untouched(self):
        self.assertEqual(truncate_long_fields("short string"), "short string")

    def test_exact_200_chars_untouched(self):
        s200 = "x" * 200
        self.assertEqual(truncate_long_fields(s200), s200)

    def test_201_chars_truncated_and_hashed(self):
        s201 = "a" * 100 + "m" + "z" * 100
        truncated = truncate_long_fields(s201)
        expected_hash = hashlib.sha256(s201.encode("utf-8")).hexdigest()
        expected = f"_hash:{expected_hash};{'a' * 100}...{'z' * 100}"
        self.assertEqual(truncated, expected)

    def test_image_base64_data_url(self):
        prefix = "data:image/webp;base64," + "A" * 77  # 100 chars prefix
        middle = "MIDDLE_SECRET_PIXEL_DATA" * 50
        suffix = "B" * 100
        full_url = prefix + middle + suffix
        truncated = truncate_long_fields({"url": full_url})

        expected_hash = hashlib.sha256(full_url.encode("utf-8")).hexdigest()
        expected_str = f"_hash:{expected_hash};{prefix}...{suffix}"
        self.assertEqual(truncated["url"], expected_str)

    def test_primitive_and_none_passthrough(self):
        self.assertIsNone(truncate_long_fields(None))
        self.assertEqual(truncate_long_fields(123), 123)
        self.assertEqual(truncate_long_fields(3.14), 3.14)
        self.assertEqual(truncate_long_fields(True), True)

    def test_nested_dictionaries_and_lists(self):
        long_str = "K" * 300
        expected_hash = hashlib.sha256(long_str.encode("utf-8")).hexdigest()
        expected_trunc = f"_hash:{expected_hash};{'K' * 100}...{'K' * 100}"

        payload = {
            "title": "World One",
            "nested": {
                "tags": ["short", long_str],
                "details": {"image": long_str},
            },
        }

        result = truncate_long_fields(payload)
        self.assertEqual(result["title"], "World One")
        self.assertEqual(result["nested"]["tags"][0], "short")
        self.assertEqual(result["nested"]["tags"][1], expected_trunc)
        self.assertEqual(result["nested"]["details"]["image"], expected_trunc)

    def test_tuple_and_set_handling(self):
        long_str = "T" * 250
        tup = ("short", long_str)
        res_tup = truncate_long_fields(tup)
        self.assertIsInstance(res_tup, tuple)
        self.assertEqual(res_tup[0], "short")
        self.assertTrue(res_tup[1].startswith("_hash:"))

        st = {long_str}
        res_st = truncate_long_fields(st)
        self.assertIsInstance(res_st, set)
        self.assertTrue(list(res_st)[0].startswith("_hash:"))

    def test_jsonb_handling(self):
        long_str = "J" * 250
        jsonb_obj = Jsonb({"data": long_str})
        res = truncate_long_fields(jsonb_obj)
        self.assertIsInstance(res, Jsonb)
        self.assertTrue(res.obj["data"].startswith("_hash:"))

        short_jsonb = Jsonb({"data": "short"})
        res_short = truncate_long_fields(short_jsonb)
        self.assertIs(res_short, short_jsonb)

    def test_idempotency_does_not_double_hash(self):
        long_str = "I" * 300
        first_pass = truncate_long_fields(long_str)
        second_pass = truncate_long_fields(first_pass)
        self.assertEqual(first_pass, second_pass)
        self.assertTrue(is_already_hashed(first_pass))


class TestLongFieldIntegrationWithLogEndpoint(unittest.IsolatedAsyncioTestCase):
    """Integration tests verifying long fields in requests and responses are hashed/truncated."""

    def setUp(self):
        self.spy_db = SpyDatabase()
        self.patcher = patch("utils.logger.database.get_db", side_effect=self.spy_db.get_db)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    async def _call_asgi(
        self,
        app_instance: FastAPI,
        method: str,
        path: str,
        body: bytes = b"",
        headers: dict[str, str] | None = None,
    ) -> tuple[int | None, bytes]:
        headers_list = []
        if headers:
            for k, v in headers.items():
                headers_list.append((k.lower().encode("latin-1"), v.encode("latin-1")))

        scope = {
            "type": "http",
            "method": method,
            "path": path,
            "headers": headers_list,
            "query_string": b"",
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 8000),
            "scheme": "http",
        }

        received_status = None
        received_body = b""

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(msg):
            nonlocal received_status, received_body
            if msg["type"] == "http.response.start":
                received_status = msg["status"]
            elif msg["type"] == "http.response.body":
                received_body += msg.get("body", b"")

        try:
            await app_instance(scope, receive, send)
        except Exception:
            pass

        return received_status, received_body

    async def test_endpoint_with_large_request_payload(self):
        """Request payload containing a base64 string is truncated in api_logs."""
        app = FastAPI()

        class WorldCreateReq(BaseModel):
            name: str
            image_url: str

        @app.post("/worlds/new")
        @log_endpoint
        async def create_world(data: WorldCreateReq):
            return {"status": "created", "name": data.name}

        large_image_url = "data:image/webp;base64," + "D" * 1000
        req_body = json.dumps({"name": "Cyberpunk", "image_url": large_image_url}).encode("utf-8")

        status, body = await self._call_asgi(
            app,
            "POST",
            "/worlds/new",
            body=req_body,
            headers={"content-type": "application/json"},
        )

        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)

        logged_payload = self.spy_db.last_params[4].obj
        self.assertEqual(logged_payload["name"], "Cyberpunk")
        expected_hash = hashlib.sha256(large_image_url.encode("utf-8")).hexdigest()
        self.assertEqual(
            logged_payload["image_url"],
            f"_hash:{expected_hash};{large_image_url[:100]}...{large_image_url[-100:]}",
        )

    async def test_endpoint_returning_large_base64_response(self):
        """Response containing a base64 string is truncated in api_logs."""
        app = FastAPI()
        large_data_url = "data:image/webp;base64," + "R" * 800

        @app.post("/images/upload")
        @log_endpoint
        async def upload_img():
            return {
                "image_url": large_data_url,
                "url": large_data_url,
                "format": "webp",
                "width": 800,
                "height": 600,
            }

        status, body = await self._call_asgi(app, "POST", "/images/upload")
        self.assertEqual(status, 200)
        self.assertEqual(len(self.spy_db.queries), 1)

        logged_response = self.spy_db.last_params[6].obj
        expected_hash = hashlib.sha256(large_data_url.encode("utf-8")).hexdigest()
        expected_str = f"_hash:{expected_hash};{large_data_url[:100]}...{large_data_url[-100:]}"
        self.assertEqual(logged_response["image_url"], expected_str)
        self.assertEqual(logged_response["url"], expected_str)
        self.assertEqual(logged_response["format"], "webp")


if __name__ == "__main__":
    unittest.main()
