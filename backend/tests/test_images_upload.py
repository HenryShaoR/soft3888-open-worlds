import io
import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch
from PIL import Image

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes


class FakeCursor:
    def __init__(self, fetch_results=None):
        self.fetch_results = list(fetch_results) if fetch_results else []
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchone(self):
        return self.fetch_results.pop(0) if self.fetch_results else None

    def fetchall(self):
        return self.fetch_results

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class FakeDatabaseConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.commit_count = 0

    def cursor(self):
        return self._cursor

    def commit(self):
        self.commit_count += 1

    def rollback(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


with auth_dependency_fakes():
    from endpoint import images


def create_test_image_bytes(format="PNG") -> bytes:
    img = Image.new("RGB", (50, 50), color="blue")
    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


class FakeUploadFile:
    def __init__(self, filename: str, content: bytes, content_type: str = "image/png"):
        self.filename = filename
        self._content = content
        self.content_type = content_type

    async def read(self) -> bytes:
        return self._content


class FakeRequest:
    def __init__(
        self,
        payload: Any = None,
        user_id: int | None = 1,
        headers: dict[str, str] | None = None,
    ):
        self._payload = payload
        self.method = "POST"
        self.url = "http://testserver/images/upload"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester" if user_id else None)
        self.headers = headers or {}

    async def json(self) -> Any:
        return self._payload


class ImagesUploadTestCase(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_json_image_input_does_not_write_to_storage(self):
        for payload in (None, {}, {"image": 42}, {"image": "a"}):
            with self.subTest(payload=payload), patch.object(images, "store_image") as store, \
                    patch.object(images.database, "get_db") as db:
                response = await images.upload_image(FakeRequest(payload=payload, headers={"content-type": "application/json"}), file=None)
            self.assertEqual(response.status_code, 400)
            store.assert_not_called()
            db.assert_not_called()

    async def test_oversized_upload_is_rejected_before_processing(self):
        with patch.object(images, "MAX_FILE_SIZE_BYTES", 4), \
                patch.object(images, "process_and_compress_image") as process:
            response = await images.upload_image(FakeRequest(), file=FakeUploadFile("large.png", b"12345"))
        self.assertEqual(response.status_code, 413)
        process.assert_not_called()

    async def test_storage_failure_does_not_register_an_image_in_database(self):
        with patch.object(images, "store_image", side_effect=OSError("storage unavailable")), \
                patch.object(images.database, "get_db") as db:
            response = await images.upload_image(FakeRequest(), file=FakeUploadFile("test.png", create_test_image_bytes()))
        self.assertEqual(response.status_code, 500)
        self.assertIn("Failed to store", json.loads(response.body)["error"])
        db.assert_not_called()

    def setUp(self):
        self.mock_cursor = FakeCursor([])
        self.mock_conn = FakeDatabaseConnection(self.mock_cursor)

    async def test_upload_image_multipart_success(self):
        img_bytes = create_test_image_bytes()
        file = FakeUploadFile("test.png", img_bytes)
        req = FakeRequest(user_id=1)

        with patch.object(images.database, "get_db", return_value=self.mock_conn):
            with patch.object(images, "store_image", return_value="images/mock.webp") as mock_store:
                res = await images.upload_image(req, file=file)

        self.assertIsInstance(res, dict)
        self.assertIn("s3_key", res)
        self.assertTrue(res["s3_key"].startswith("images/"))
        self.assertTrue(res["s3_key"].endswith(".webp"))
        self.assertIn("image_url", res)
        self.assertIn("image_hash", res)
        mock_store.assert_called_once()
        self.assertTrue(any("INSERT INTO images" in q for q, _ in self.mock_cursor.queries))

    async def test_upload_image_json_base64_success(self):
        import base64
        img_bytes = create_test_image_bytes()
        data_url = "data:image/png;base64," + base64.b64encode(img_bytes).decode("ascii")
        req = FakeRequest(payload={"image": data_url}, user_id=2, headers={"content-type": "application/json"})

        with patch.object(images.database, "get_db", return_value=self.mock_conn):
            with patch.object(images, "store_image", return_value="images/mock.webp"):
                res = await images.upload_image(req, file=None)

        self.assertIsInstance(res, dict)
        self.assertTrue(res["s3_key"].startswith("images/"))

    async def test_upload_image_unauthenticated(self):
        file = FakeUploadFile("test.png", b"test")
        req = FakeRequest(user_id=None)

        res = await images.upload_image(req, file=file)
        self.assertEqual(res.status_code, 401)

    async def test_upload_image_missing_content(self):
        req = FakeRequest(user_id=1)
        res = await images.upload_image(req, file=None)
        self.assertEqual(res.status_code, 400)

    async def test_upload_image_empty_file(self):
        file = FakeUploadFile("empty.png", b"")
        req = FakeRequest(user_id=1)
        res = await images.upload_image(req, file=file)
        self.assertEqual(res.status_code, 400)

    async def test_upload_image_invalid_image_data(self):
        file = FakeUploadFile("corrupt.png", b"not-an-image-data-here")
        req = FakeRequest(user_id=1)
        res = await images.upload_image(req, file=file)
        self.assertEqual(res.status_code, 400)


if __name__ == "__main__":
    unittest.main()
