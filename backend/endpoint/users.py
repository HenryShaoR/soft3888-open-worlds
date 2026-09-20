import re
from datetime import date

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database, resolve_image_url
from utils.cache import (
    delete_cache_pattern,
    get_cache,
    set_cache,
    user_me_key,
    user_pattern,
    user_profile_key,
)
from utils.logger import log_endpoint
from utils.session import GUEST_EMAIL, GUEST_USERNAME, require_session


router = APIRouter()

# Same rule the register form enforces, so a profile edit cannot produce a
# username that registration would have rejected.
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")
USERNAME_MAX_LENGTH = 32
NAME_MAX_LENGTH = 64
PHONE_MAX_LENGTH = 20

PROFILE_COLUMNS = """
    user_id,
    username,
    email,
    phone,
    dob,
    first_name,
    last_name,
    is_active,
    last_login_at,
    created_at,
    updated_at
"""


def guest_user() -> dict:
    return {
        "user_id": None,
        "username": GUEST_USERNAME,
        "email": GUEST_EMAIL,
        "is_guest": True,
    }


def invalid(field: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={"updated": False, "field": field, "message": message},
    )


def clean_username(value) -> tuple[str | None, JSONResponse | None]:
    if not isinstance(value, str):
        return None, invalid("username", "Username must be text")

    username = value.strip()
    if not username:
        return None, invalid("username", "Username cannot be empty")
    if len(username) > USERNAME_MAX_LENGTH:
        return None, invalid(
            "username", f"Username must be at most {USERNAME_MAX_LENGTH} characters"
        )
    if not USERNAME_PATTERN.match(username):
        return None, invalid(
            "username", "Username can only use letters, numbers, - and _"
        )
    return username, None


def clean_optional_text(field: str, value, max_length: int) -> tuple[str | None, JSONResponse | None]:
    """Blank and null both mean 'not set', so both land in the column as NULL."""
    if value is None:
        return None, None
    if not isinstance(value, str):
        return None, invalid(field, "Value must be text")

    text = value.strip()
    if not text:
        return None, None
    if len(text) > max_length:
        return None, invalid(field, f"Must be at most {max_length} characters")
    return text, None


def clean_dob(value) -> tuple[date | None, JSONResponse | None]:
    if value is None:
        return None, None
    if not isinstance(value, str):
        return None, invalid("dob", "Date of birth must be a YYYY-MM-DD string")

    text = value.strip()
    if not text:
        return None, None

    try:
        dob = date.fromisoformat(text)
    except ValueError:
        return None, invalid("dob", "Date of birth must be in YYYY-MM-DD format")

    if dob > date.today():
        return None, invalid("dob", "Date of birth cannot be in the future")
    if dob.year < 1900:
        return None, invalid("dob", "Date of birth is not a real date")

    return dob, None


@router.get("/users/me")
@log_endpoint
@require_session
async def get_current_user(request: Request):
    user_id = request.state.user_id

    if getattr(request.state, "is_guest", False):
        return {"user": guest_user()}

    cached_user = get_cache(user_me_key(user_id))
    if cached_user is not None:
        return {"user": cached_user}

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT
                    {PROFILE_COLUMNS}
                FROM users
                WHERE user_id = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL;
                """,
                (user_id,),
            )
            user = cursor.fetchone()

    if not user:
        return JSONResponse(
            status_code=401,
            content={"error": "Invalid session user"},
        )

    set_cache(user_me_key(user_id), user)
    return {"user": user}


@router.patch("/users/me")
@log_endpoint
@require_session
async def update_current_user(request: Request):
    """Edit the profile fields a user owns. Email is not one of them."""
    user_id = request.state.user_id

    if getattr(request.state, "is_guest", False) or not user_id:
        return JSONResponse(
            status_code=403,
            content={"updated": False, "message": "Guests have no profile to edit"},
        )

    try:
        payload = await request.json()
    except ValueError:
        payload = None

    if not isinstance(payload, dict):
        return JSONResponse(
            status_code=400,
            content={"updated": False, "message": "Expected a JSON object"},
        )

    # Email identifies the account and is where every verification code is
    # sent, so it stays read-only rather than being silently ignored.
    if "email" in payload:
        return JSONResponse(
            status_code=400,
            content={
                "updated": False,
                "field": "email",
                "message": "Email cannot be changed",
            },
        )

    updates: dict[str, object] = {}

    if "username" in payload:
        username, error = clean_username(payload["username"])
        if error:
            return error
        updates["username"] = username

    if "phone" in payload:
        phone, error = clean_optional_text("phone", payload["phone"], PHONE_MAX_LENGTH)
        if error:
            return error
        updates["phone"] = phone

    if "dob" in payload:
        dob, error = clean_dob(payload["dob"])
        if error:
            return error
        updates["dob"] = dob

    for field in ("first_name", "last_name"):
        if field in payload:
            name, error = clean_optional_text(field, payload[field], NAME_MAX_LENGTH)
            if error:
                return error
            updates[field] = name

    if not updates:
        return JSONResponse(
            status_code=400,
            content={
                "updated": False,
                "message": "No editable fields supplied",
            },
        )

    assignments = ", ".join(f"{field} = %s" for field in updates)
    parameters = tuple(updates.values()) + (user_id,)

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Uniqueness is checked up front so the user gets a field-tagged
            # message instead of a bare integrity error.
            if updates.get("username") is not None:
                cursor.execute(
                    """
                    SELECT user_id
                    FROM users
                    WHERE username = %s
                        AND user_id <> %s
                        AND deleted_at IS NULL;
                    """,
                    (updates["username"], user_id),
                )
                if cursor.fetchone():
                    return JSONResponse(
                        status_code=409,
                        content={
                            "updated": False,
                            "field": "username",
                            "message": "Username is taken",
                        },
                    )

            if updates.get("phone") is not None:
                cursor.execute(
                    """
                    SELECT user_id
                    FROM users
                    WHERE phone = %s
                        AND user_id <> %s
                        AND deleted_at IS NULL;
                    """,
                    (updates["phone"], user_id),
                )
                if cursor.fetchone():
                    return JSONResponse(
                        status_code=409,
                        content={
                            "updated": False,
                            "field": "phone",
                            "message": "Phone number is already in use",
                        },
                    )

            cursor.execute(
                f"""
                UPDATE users
                SET {assignments},
                    updated_at = NOW()
                WHERE user_id = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL
                RETURNING
                    {PROFILE_COLUMNS};
                """,
                parameters,
            )
            user = cursor.fetchone()
            conn.commit()

    if not user:
        return JSONResponse(
            status_code=401,
            content={"updated": False, "message": "Invalid session user"},
        )

    delete_cache_pattern(user_pattern(user_id))

    return {"updated": True, "user": user}


# Declared after /users/me so the literal path keeps winning the match.
@router.get("/users/{user_id}")
@log_endpoint
@require_session
async def get_public_profile(request: Request):
    """The public face of a creator: who they are, and what their work adds up to.

    Only the worlds the viewer is allowed to see are counted, so a private
    realm cannot be inferred from a creator's totals.
    """
    viewer_id = request.state.user_id

    try:
        user_id = int(request.path_params["user_id"])
    except (KeyError, ValueError, TypeError):
        return JSONResponse(
            status_code=400,
            content={"error": "Missing/invalid user ID"},
        )

    cache_key = user_profile_key(user_id, viewer_id)
    cached_profile = get_cache(cache_key)
    if cached_profile is not None:
        return {"user": cached_profile}

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id,
                       username,
                       email,
                       dob,
                       created_at
                FROM users
                WHERE user_id = %s
                    AND is_active = TRUE
                    AND deleted_at IS NULL;
                """,
                (user_id,),
            )
            user = cursor.fetchone()

            if not user:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Unable to find the creator"},
                )

            cursor.execute(
                """
                SELECT COUNT(*) AS world_count,
                       COALESCE(SUM(w.views), 0) AS total_views,
                       COALESCE(SUM((
                           SELECT COUNT(*)
                           FROM worlds_likes wl
                           WHERE wl.world_id = w.world_id
                       )), 0) AS total_likes,
                       MAX(w.updated_at) AS last_active_at
                FROM worlds w
                WHERE w.creator_id = %s
                  AND check_world_access(w.world_id, %s, 'view');
                """,
                (user_id, viewer_id),
            )
            stats = cursor.fetchone() or {}

            # The page header borrows a cover from the creator's own work, so
            # their best-received visible world is the one worth showing.
            cursor.execute(
                """
                SELECT w.world_id AS cover_world_id,
                       img.image_url,
                       img.s3_key
                FROM worlds w
                INNER JOIN LATERAL (
                    SELECT wb.image_hash
                    FROM worlds_blobs wb
                    WHERE wb.world_id = w.world_id
                    ORDER BY wb.version DESC
                    LIMIT 1
                ) wb ON TRUE
                INNER JOIN images img ON img.image_hash = wb.image_hash
                WHERE w.creator_id = %s
                  AND check_world_access(w.world_id, %s, 'view')
                ORDER BY (
                             SELECT COUNT(*)
                             FROM worlds_likes wl
                             WHERE wl.world_id = w.world_id
                         ) DESC,
                         w.views DESC,
                         w.created_at DESC
                LIMIT 1;
                """,
                (user_id, viewer_id),
            )
            cover = cursor.fetchone()

    profile = {
        "user_id": user["user_id"],
        "username": user["username"],
        "email": user["email"],
        "dob": user["dob"],
        "created_at": user["created_at"],
        "is_self": viewer_id is not None and int(viewer_id) == user_id,
        "world_count": int(stats.get("world_count") or 0),
        "total_views": int(stats.get("total_views") or 0),
        "total_likes": int(stats.get("total_likes") or 0),
        "last_active_at": stats.get("last_active_at"),
        "cover_world_id": cover["cover_world_id"] if cover else None,
        "cover_image_url": (
            resolve_image_url(cover.get("image_url"), cover.get("s3_key"))
            if cover
            else None
        ),
    }

    set_cache(cache_key, profile)
    return {"user": profile}
