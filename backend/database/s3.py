import os
from typing import Any, BinaryIO, Optional
from urllib.parse import urlparse

import boto3
from botocore.client import BaseClient
from botocore.config import Config
from dotenv import load_dotenv

load_dotenv()

S3_ACCESS_KEY_ID = os.getenv("S3_ACCESS_KEY_ID")
S3_SECRET_ACCESS_KEY = os.getenv("S3_SECRET_ACCESS_KEY")
S3_REGION = os.getenv("S3_REGION")
S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME")
S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL")

if not S3_REGION or not S3_BUCKET_NAME:
    raise ValueError("S3_REGION and S3_BUCKET_NAME must be set.")


def _create_s3_client() -> BaseClient:
    client_kwargs: dict[str, Any] = {
        "service_name": "s3",
        "region_name": S3_REGION,
        "config": Config(
            signature_version="s3v4",
            retries={"max_attempts": 3, "mode": "standard"},
        ),
    }
    if S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY:
        client_kwargs["aws_access_key_id"] = S3_ACCESS_KEY_ID
        client_kwargs["aws_secret_access_key"] = S3_SECRET_ACCESS_KEY
    if S3_ENDPOINT_URL:
        client_kwargs["endpoint_url"] = S3_ENDPOINT_URL

    return boto3.client(**client_kwargs)


s3_client: BaseClient = _create_s3_client()


def store_image(key: str, data: bytes | BinaryIO, content_type: str = "image/webp") -> str:
    s3_client.put_object(
        Bucket=S3_BUCKET_NAME,
        Key=key,
        Body=data,
        ContentType=content_type,
    )
    return key


def get_presigned_url(key: str, expires_in: int = 3600) -> str:
    return s3_client.generate_presigned_url(
        ClientMethod="get_object",
        Params={"Bucket": S3_BUCKET_NAME, "Key": key},
        ExpiresIn=expires_in,
    )


def resolve_image_url(
    image_url: Optional[str] = None,
    s3_key: Optional[str] = None,
    expires_in: int = 3600,
) -> Optional[str]:
    """
    Inspects image_url first; if is NULL, presigns s3_key and uses that instead.
    """
    if image_url is not None:
        return image_url
    if s3_key is not None:
        try:
            return get_presigned_url(s3_key, expires_in=expires_in)
        except Exception:
            return None
    return None


def presign_image_url(url_or_key: Optional[str], expires_in: int = 3600) -> Optional[str]:
    """
    Given an S3 key or existing S3 URL, returns a fresh presigned GET URL.
    If None or not an S3 asset, returns url_or_key unchanged.
    """
    if not url_or_key:
        return None

    if url_or_key.startswith("images/"):
        try:
            return get_presigned_url(url_or_key, expires_in=expires_in)
        except Exception:
            return url_or_key

    if "/images/" in url_or_key:
        try:
            parsed = urlparse(url_or_key)
            path = parsed.path.lstrip("/")
            if S3_BUCKET_NAME and path.startswith(f"{S3_BUCKET_NAME}/"):
                path = path[len(S3_BUCKET_NAME) + 1:]
            if path.startswith("images/"):
                return get_presigned_url(path, expires_in=expires_in)
        except Exception:
            pass

    return url_or_key



def delete_image(key: str) -> bool:
    try:
        s3_client.delete_object(Bucket=S3_BUCKET_NAME, Key=key)
        return True
    except Exception:
        return False


def test_connection() -> bool:
    try:
        s3_client.head_bucket(Bucket=S3_BUCKET_NAME)
        return True
    except Exception:
        return False
