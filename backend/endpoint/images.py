import io
import base64
from fastapi import APIRouter, Request, UploadFile, File
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError

from utils.logger import log_endpoint
from utils.session import require_session

router = APIRouter()

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB limit
MAX_DIMENSION = 1600                    # Maximum width/height in px
IMAGE_QUALITY = 82                      # WebP/JPEG compression quality


@router.post("/images/upload")
@log_endpoint
@require_session
async def upload_and_process_image(request: Request, file: UploadFile = File(...)):
    """
    Accepts an uploaded image file, strips all EXIF/metadata (sanitization),
    resizes and compresses the image, and converts it to a clean base64 data URL.
    """
    if not file or not file.filename:
        return JSONResponse(
            status_code=400,
            content={"error": "No file uploaded"},
        )

    # 1. Read binary content & check file size limit
    file_bytes = await file.read()
    if len(file_bytes) == 0:
        return JSONResponse(
            status_code=400,
            content={"error": "Uploaded file is empty"},
        )

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        return JSONResponse(
            status_code=413,
            content={"error": f"File exceeds maximum allowed size ({MAX_FILE_SIZE_BYTES // (1024 * 1024)}MB)"},
        )

    # 2. Open with Pillow to validate & sanitize
    try:
        raw_image = Image.open(io.BytesIO(file_bytes))
        # Auto-rotate based on EXIF before stripping metadata
        raw_image = ImageOps.exif_transpose(raw_image)
    except (UnidentifiedImageError, OSError, ValueError):
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid or corrupted image format. Allowed: JPG, PNG, WEBP, GIF."},
        )

    try:
        # 3. Sanitize: construct a completely new image to strip all metadata, scripts, and non-image data
        has_alpha = raw_image.mode in ("RGBA", "LA") or (raw_image.mode == "P" and "transparency" in raw_image.info)
        
        if has_alpha:
            clean_image = raw_image.convert("RGBA")
        else:
            clean_image = raw_image.convert("RGB")

        # 4. Resize / Scale down if dimensions exceed MAX_DIMENSION while keeping aspect ratio
        width, height = clean_image.size
        if width > MAX_DIMENSION or height > MAX_DIMENSION:
            clean_image.thumbnail((MAX_DIMENSION, MAX_DIMENSION), Image.Resampling.LANCZOS)
            width, height = clean_image.size

        # 5. Compress & save to WebP format in memory buffer (strips all EXIF/metadata)
        output_buffer = io.BytesIO()
        clean_image.save(
            output_buffer,
            format="WEBP",
            quality=IMAGE_QUALITY,
            method=6,
            optimize=True,
        )
        compressed_bytes = output_buffer.getvalue()

        # 6. Convert to Base64 Data URL
        encoded_b64 = base64.b64encode(compressed_bytes).decode("utf-8")
        data_url = f"data:image/webp;base64,{encoded_b64}"

        return {
            "image_url": data_url,
            "url": data_url,
            "format": "webp",
            "width": width,
            "height": height,
            "size_bytes": len(compressed_bytes),
            "original_name": file.filename,
        }

    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": f"Failed to process and compress image: {str(e)}"},
        )
