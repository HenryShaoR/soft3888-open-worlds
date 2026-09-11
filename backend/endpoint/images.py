import hashlib
from fastapi import APIRouter, File, Request, UploadFile
from fastapi.responses import JSONResponse

from database import database, resolve_image_url, store_image
from utils.images import MAX_FILE_SIZE_BYTES, decode_image_bytes, process_and_compress_image
from utils.logger import log_endpoint
from utils.session import require_session

router = APIRouter()


@router.post("/images/upload")
@log_endpoint
@require_session
async def upload_image(request: Request, file: UploadFile | None = File(None)):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})

    content: bytes | None = None
    if file and file.filename:
        content = await file.read()
    else:
        content_type = request.headers.get("content-type", "")
        if "application/json" in content_type:
            try:
                body = await request.json()
                img_data = body.get("image") or body.get("image_url") or body.get("data")
                if img_data and isinstance(img_data, str):
                    content = decode_image_bytes(img_data)
            except Exception:
                pass

    if not content:
        return JSONResponse(status_code=400, content={"error": "No image file or data provided"})

    if len(content) > MAX_FILE_SIZE_BYTES:
        return JSONResponse(
            status_code=413,
            content={"error": f"Image exceeds maximum size of {MAX_FILE_SIZE_BYTES // (1024 * 1024)}MB"},
        )

    try:
        compressed_bytes, width, height = process_and_compress_image(content)
    except Exception as e:
        return JSONResponse(
            status_code=400,
            content={"error": f"Invalid or unsupported image file: {str(e)}"},
        )

    image_hash = hashlib.sha256(compressed_bytes).hexdigest()
    s3_key = f"images/{image_hash}.webp"

    try:
        store_image(key=s3_key, data=compressed_bytes, content_type="image/webp")
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": f"Failed to store image in storage: {str(e)}"},
        )

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
                VALUES (%s, NULL, %s, %s)
                ON CONFLICT (image_hash) DO NOTHING;
                """,
                (image_hash, s3_key, user_id),
            )

    presigned_url = resolve_image_url(None, s3_key)

    return {
        "s3_key": s3_key,
        "image_url": presigned_url,
        "image_hash": image_hash,
    }
