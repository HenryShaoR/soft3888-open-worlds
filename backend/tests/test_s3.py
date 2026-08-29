import io
import os
import site
import sys
import unittest
from unittest.mock import MagicMock, patch

# Ensure test and user site paths
TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
BACKEND_DIR = os.path.abspath(os.path.join(TESTS_DIR, ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

_user_site = site.getusersitepackages()
if os.path.exists(_user_site) and _user_site not in sys.path:
    sys.path.append(_user_site)

import database.s3 as s3
from database.s3 import delete_image, get_presigned_url, store_image, test_connection


class S3ImageStorageTestCase(unittest.TestCase):
    def setUp(self):
        self.mock_client = MagicMock()
        self.patcher = patch.object(s3, "s3_client", self.mock_client)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    def test_store_image_bytes(self):
        self.mock_client.put_object.return_value = {"ETag": '"etag123"'}
        img_bytes = b"RIFF....WEBPimagebytes"

        key = store_image("images/hash123.webp", img_bytes)

        self.assertEqual(key, "images/hash123.webp")
        self.mock_client.put_object.assert_called_once_with(
            Bucket=s3.S3_BUCKET_NAME,
            Key="images/hash123.webp",
            Body=img_bytes,
            ContentType="image/webp",
        )

    def test_store_image_stream_custom_content_type(self):
        stream = io.BytesIO(b"\x89PNG\r\n\x1a\npngbytes")

        key = store_image("images/hash456.png", stream, content_type="image/png")

        self.assertEqual(key, "images/hash456.png")
        self.mock_client.put_object.assert_called_once_with(
            Bucket=s3.S3_BUCKET_NAME,
            Key="images/hash456.png",
            Body=stream,
            ContentType="image/png",
        )

    def test_get_presigned_url_default_expiration(self):
        self.mock_client.generate_presigned_url.return_value = (
            f"https://{s3.S3_BUCKET_NAME}.s3.amazonaws.com/images/hash123.webp?X-Amz-Signature=sig"
        )

        url = get_presigned_url("images/hash123.webp")

        self.assertEqual(
            url,
            f"https://{s3.S3_BUCKET_NAME}.s3.amazonaws.com/images/hash123.webp?X-Amz-Signature=sig",
        )
        self.mock_client.generate_presigned_url.assert_called_once_with(
            ClientMethod="get_object",
            Params={"Bucket": s3.S3_BUCKET_NAME, "Key": "images/hash123.webp"},
            ExpiresIn=3600,
        )

    def test_get_presigned_url_custom_expiration(self):
        self.mock_client.generate_presigned_url.return_value = "https://custom-signed-url"

        url = get_presigned_url("images/avatar.webp", expires_in=7200)

        self.assertEqual(url, "https://custom-signed-url")
        self.mock_client.generate_presigned_url.assert_called_once_with(
            ClientMethod="get_object",
            Params={"Bucket": s3.S3_BUCKET_NAME, "Key": "images/avatar.webp"},
            ExpiresIn=7200,
        )

    def test_delete_image_success(self):
        self.mock_client.delete_object.return_value = {}

        res = delete_image("images/obsolete.webp")

        self.assertTrue(res)
        self.mock_client.delete_object.assert_called_once_with(
            Bucket=s3.S3_BUCKET_NAME,
            Key="images/obsolete.webp",
        )

    def test_delete_image_failure(self):
        self.mock_client.delete_object.side_effect = Exception("AWS error")

        res = delete_image("images/broken.webp")

        self.assertFalse(res)

    def test_test_connection_success(self):
        self.mock_client.head_bucket.return_value = {}
        self.assertTrue(test_connection())
        self.mock_client.head_bucket.assert_called_once_with(Bucket=s3.S3_BUCKET_NAME)

    def test_test_connection_failure(self):
        self.mock_client.head_bucket.side_effect = Exception("Auth failed")
        self.assertFalse(test_connection())


if __name__ == "__main__":
    unittest.main()
