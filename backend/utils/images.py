import base64
import io
import re
from typing import Union
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB limit
MAX_DIMENSION = 1600                    # Maximum width/height in px
IMAGE_QUALITY = 82                      # WebP compression quality

_DATA_URL_PATTERN = re.compile(r"^data:image/[a-zA-Z0-9.+_-]+;base64,")


def is_base64_image(value: str) -> bool:
    """Check if a string is a base64 image data URL or raw base64 image string."""
    if not isinstance(value, str):
        return False
    value = value.strip()
    if _DATA_URL_PATTERN.match(value):
        return True
    # If it starts with common base64 image header or is very long without url scheme
    if not value.startswith(("http://", "https://", "images/")):
        # Try inspecting if it's base64 encoded image
        try:
            sample = base64.b64decode(value[:64], validate=True)
            return len(sample) > 0
        except Exception:
            return False
    return False


def decode_image_bytes(data: Union[bytes, str]) -> bytes:
    """Decode raw bytes or base64 (data URL or raw base64 string) into image bytes."""
    if isinstance(data, bytes):
        return data

    if isinstance(data, str):
        stripped = data.strip()
        # Strip data URL prefix if present: data:image/png;base64,...
        if _DATA_URL_PATTERN.match(stripped):
            stripped = stripped.split(",", 1)[1]
        try:
            return base64.b64decode(stripped)
        except Exception as e:
            raise ValueError(f"Failed to decode base64 image: {str(e)}") from e

    raise TypeError("Image data must be bytes or string.")


def process_and_compress_image(data: Union[bytes, str]) -> tuple[bytes, int, int]:
    """
    Sanitizes, strips EXIF metadata, resizes down to MAX_DIMENSION,
    and compresses an image into WebP format.

    :param data: Image bytes or base64 string (including data URLs).
    :return: Tuple of (compressed_webp_bytes, width, height).
    """
    raw_bytes = decode_image_bytes(data)

    if len(raw_bytes) == 0:
        raise ValueError("Image data is empty.")

    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise ValueError(f"Image exceeds maximum size of {MAX_FILE_SIZE_BYTES // (1024 * 1024)}MB.")

    try:
        raw_image = Image.open(io.BytesIO(raw_bytes))
        raw_image = ImageOps.exif_transpose(raw_image)
    except (UnidentifiedImageError, OSError, ValueError) as e:
        raise ValueError(f"Invalid or corrupted image: {str(e)}") from e

    # Sanitize mode to strip all non-image chunks and scripts
    has_alpha = raw_image.mode in ("RGBA", "LA") or (
        raw_image.mode == "P" and "transparency" in raw_image.info
    )
    clean_image = raw_image.convert("RGBA" if has_alpha else "RGB")

    # Resize if dimensions exceed MAX_DIMENSION
    width, height = clean_image.size
    if width > MAX_DIMENSION or height > MAX_DIMENSION:
        clean_image.thumbnail((MAX_DIMENSION, MAX_DIMENSION), Image.Resampling.LANCZOS)
        width, height = clean_image.size

    # Compress to WebP
    output_buffer = io.BytesIO()
    clean_image.save(
        output_buffer,
        format="WEBP",
        quality=IMAGE_QUALITY,
        method=6,
        optimize=True,
    )
    compressed_bytes = output_buffer.getvalue()

    return compressed_bytes, width, height
