import os
from typing import Any, BinaryIO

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


def get_presigned_url(key: str, expires_in: int = 3600,) -> str:
    return s3_client.generate_presigned_url(
        ClientMethod="get_object",
        Params={"Bucket": S3_BUCKET_NAME, "Key": key},
        ExpiresIn=expires_in,
    )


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
