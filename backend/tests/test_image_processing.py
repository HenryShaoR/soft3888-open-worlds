import base64
import io
import os
import sys
import unittest
from unittest.mock import patch
from PIL import Image

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
BACKEND_DIR = os.path.abspath(os.path.join(TESTS_DIR, ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from utils.images import (
    decode_image_bytes,
    is_base64_image,
    process_and_compress_image,
)


class ImageProcessingTestCase(unittest.TestCase):
    def test_raw_base64_is_recognized_and_decoded_without_a_data_url(self):
        raw = self._create_sample_image(10, 10)
        encoded = base64.b64encode(raw).decode("ascii")
        self.assertTrue(is_base64_image(encoded))
        self.assertEqual(decode_image_bytes("  " + encoded + "  "), raw)
        self.assertFalse(is_base64_image("not base64!"))
        self.assertFalse(is_base64_image(""))

    def test_invalid_base64_and_unsupported_input_types_fail_clearly(self):
        with self.assertRaisesRegex(ValueError, "decode base64"):
            decode_image_bytes("a")
        for value in (None, 42, []):
            with self.subTest(value=value), self.assertRaises(TypeError):
                decode_image_bytes(value)

    def test_size_limit_is_checked_before_decoding_an_image(self):
        with patch.dict(process_and_compress_image.__globals__, MAX_FILE_SIZE_BYTES=4), \
                self.assertRaisesRegex(ValueError, "maximum size"):
            process_and_compress_image(b"12345")

    def test_transparency_is_preserved_in_webp(self):
        for mode in ("RGBA", "LA", "P"):
            with self.subTest(mode=mode):
                image = Image.new(mode, (10, 10), 0)
                if mode == "P":
                    image.info["transparency"] = 0
                source = io.BytesIO()
                image.save(source, format="PNG")
                compressed, width, height = process_and_compress_image(source.getvalue())
                with Image.open(io.BytesIO(compressed)) as result:
                    self.assertEqual(result.format, "WEBP")
                    self.assertEqual(result.getpixel((0, 0))[3], 0)
                self.assertEqual((width, height), (10, 10))

    def _create_sample_image(self, width=800, height=600, color="blue", format="JPEG"):
        img = Image.new("RGB", (width, height), color=color)
        buf = io.BytesIO()
        img.save(buf, format=format)
        buf.seek(0)
        return buf.getvalue()

    def test_is_base64_image_data_url(self):
        data_url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        self.assertTrue(is_base64_image(data_url))

    def test_is_base64_image_external_url(self):
        self.assertFalse(is_base64_image("https://example.com/photo.png"))
        self.assertFalse(is_base64_image("http://example.com/photo.jpg"))
        self.assertFalse(is_base64_image("images/hash123.webp"))
        self.assertFalse(is_base64_image(None))

    def test_decode_image_bytes_raw_bytes(self):
        raw = b"\x89PNG\r\n\x1a\nfake"
        self.assertEqual(decode_image_bytes(raw), raw)

    def test_decode_image_bytes_data_url(self):
        b64_str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        data_url = f"data:image/png;base64,{b64_str}"
        decoded = decode_image_bytes(data_url)
        self.assertEqual(decoded, base64.b64decode(b64_str))

    def test_process_and_compress_image_success(self):
        raw_bytes = self._create_sample_image(400, 300, "purple", "JPEG")
        compressed_bytes, width, height = process_and_compress_image(raw_bytes)

        self.assertIsInstance(compressed_bytes, bytes)
        self.assertTrue(len(compressed_bytes) > 0)
        self.assertEqual(width, 400)
        self.assertEqual(height, 300)

        # Verify output is a valid WebP image
        img = Image.open(io.BytesIO(compressed_bytes))
        self.assertEqual(img.format, "WEBP")

    def test_process_and_compress_image_resizes_large(self):
        # Create image larger than 1600px
        raw_bytes = self._create_sample_image(2400, 1800, "red", "PNG")
        compressed_bytes, width, height = process_and_compress_image(raw_bytes)

        self.assertLessEqual(width, 1600)
        self.assertLessEqual(height, 1600)

    def test_process_and_compress_image_empty_raises_error(self):
        with self.assertRaises(ValueError):
            process_and_compress_image(b"")

    def test_process_and_compress_image_corrupted_raises_error(self):
        with self.assertRaises(ValueError):
            process_and_compress_image(b"not an image file content")


if __name__ == "__main__":
    unittest.main()
