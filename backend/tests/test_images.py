import io
import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock
from PIL import Image

from fastapi import UploadFile
from fastapi.responses import JSONResponse

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import images


class ImagesEndpointTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.fake_request = SimpleNamespace(
            method="POST",
            url="http://testserver/images/upload",
            client=SimpleNamespace(host="127.0.0.1"),
            state=SimpleNamespace(user_id=1, username="testuser"),
        )

    def _create_test_image(self, width=400, height=300, color="blue", format="JPEG"):
        img = Image.new("RGB", (width, height), color=color)
        buf = io.BytesIO()
        img.save(buf, format=format)
        buf.seek(0)
        return buf.getvalue()

    async def test_upload_valid_image(self):
        img_bytes = self._create_test_image(800, 600, "purple", "JPEG")
        upload_file = UploadFile(
            filename="cover.jpg",
            file=io.BytesIO(img_bytes),
        )

        response = await images.upload_and_process_image(
            request=self.fake_request,
            file=upload_file,
        )

        self.assertIsInstance(response, dict)
        self.assertIn("image_url", response)
        self.assertTrue(response["image_url"].startswith("data:image/webp;base64,"))
        self.assertEqual(response["format"], "webp")
        self.assertEqual(response["width"], 800)
        self.assertEqual(response["height"], 600)
        self.assertEqual(response["original_name"], "cover.jpg")

    async def test_upload_large_image_resizes(self):
        # Create image larger than MAX_DIMENSION (1600px)
        img_bytes = self._create_test_image(2400, 1800, "green", "PNG")
        upload_file = UploadFile(
            filename="massive.png",
            file=io.BytesIO(img_bytes),
        )

        response = await images.upload_and_process_image(
            request=self.fake_request,
            file=upload_file,
        )

        self.assertIsInstance(response, dict)
        self.assertLessEqual(response["width"], 1600)
        self.assertLessEqual(response["height"], 1600)
        self.assertEqual(response["format"], "webp")

    async def test_upload_invalid_file_rejected(self):
        bad_bytes = b"<?php echo 'malicious payload'; ?>"
        upload_file = UploadFile(
            filename="evil.jpg",
            file=io.BytesIO(bad_bytes),
        )

        response = await images.upload_and_process_image(
            request=self.fake_request,
            file=upload_file,
        )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)
        data = json.loads(response.body)
        self.assertIn("error", data)

    async def test_upload_empty_file_rejected(self):
        upload_file = UploadFile(
            filename="empty.jpg",
            file=io.BytesIO(b""),
        )

        response = await images.upload_and_process_image(
            request=self.fake_request,
            file=upload_file,
        )

        self.assertIsInstance(response, JSONResponse)
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
