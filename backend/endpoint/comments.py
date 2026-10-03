"""World discussions use current world access, independently of version snapshots."""
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from utils.cache import delete_cache_pattern, world_pattern
from utils.logger import log_endpoint
from utils.session import require_session

router = APIRouter()


def _error(status: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": message})


def _path_id(request: Request, key: str) -> int | None:
    try:
        value = int(request.path_params[key])
        return value if 0 < value <= 9223372036854775807 else None
    except (KeyError, ValueError, TypeError):
        return None


async def _content(request: Request) -> str | JSONResponse:
    try:
        payload = await request.json()
    except (ValueError, UnicodeDecodeError):
        return _error(400, "Invalid JSON body")
    content = payload.get("content") if isinstance(payload, dict) else None
    if not isinstance(content, str) or not content.strip():
        return _error(400, "Comment content must not be empty")
    if "\x00" in content:
        return _error(400, "Comment content contains an invalid character")
    # Existing TEXT fields have no maximum length. Ownership is never read here.
    return content.strip()


def _check_world_view(cursor, world_id: int, user_id: int | None):
    cursor.execute(
        "SELECT check_world_access(world_id, %s, 'view') AS can_view "
        "FROM worlds WHERE world_id = %s;",
        (user_id, world_id),
    )
    world = cursor.fetchone()
    if not world:
        return _error(404, "World not found")
    if not world["can_view"]:
        return _error(403, "You cannot view this world")
    return None


def can_edit_comment(comment: dict, user_id: int | None) -> bool:
    return user_id is not None and user_id == comment["user_id"]


def can_delete_comment(comment: dict, user_id: int | None) -> bool:
    return can_edit_comment(comment, user_id) or (
        user_id is not None and user_id == comment["creator_id"]
    )


_COMMENT_SELECT = """
    SELECT c.comment_id, c.world_id, c.comment AS content,
           c.created_at, c.updated_at, c.user_id, u.username, c.like_count, c.reply_to,
           EXISTS (
               SELECT 1 FROM comments_likes cl
               WHERE cl.comment_id = c.comment_id AND cl.user_id = %s
           ) AS liked_by_current_user
    FROM worlds_comments c LEFT JOIN users u ON u.user_id = c.user_id
"""


def _serialize(comment: dict) -> dict:
    return {
        "comment_id": comment["comment_id"],
        "world_id": comment["world_id"],
        "content": comment["content"],
        "created_at": comment["created_at"],
        "updated_at": comment["updated_at"],
        "reply_to": comment["reply_to"],
        "like_count": comment["like_count"],
        "liked_by_current_user": comment["liked_by_current_user"],
        "author": {"user_id": comment["user_id"], "username": comment["username"] or "Deleted user"},
    }


def _get_comment(cursor, comment_id: int, user_id: int):
    cursor.execute(_COMMENT_SELECT + " WHERE c.comment_id = %s;", (user_id, comment_id))
    return _serialize(cursor.fetchone())


def _lock_comment(cursor, comment_id: int):
    cursor.execute(
        "SELECT c.comment_id, c.world_id, c.user_id, w.creator_id "
        "FROM worlds_comments c JOIN worlds w ON w.world_id = c.world_id "
        "WHERE c.comment_id = %s FOR UPDATE OF c;",
        (comment_id,),
    )
    return cursor.fetchone()


@router.get("/worlds/{world_id}/comments")
@log_endpoint
@require_session
async def get_world_comments(request: Request):
    world_id = _path_id(request, "world_id")
    if world_id is None:
        return _error(400, "Invalid world ID")
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            error = _check_world_view(cursor, world_id, request.state.user_id)
            if error is not None:
                return error
            cursor.execute(
                _COMMENT_SELECT + " WHERE c.world_id = %s ORDER BY c.created_at, c.comment_id;",
                (request.state.user_id, world_id),
            )
            return {"comments": [_serialize(row) for row in cursor.fetchall()]}


@router.post("/worlds/{world_id}/comments", status_code=201)
@log_endpoint
@require_session
async def create_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return _error(401, "You are not logged in")
    world_id = _path_id(request, "world_id")
    if world_id is None:
        return _error(400, "Invalid world ID")
    content = await _content(request)
    if isinstance(content, JSONResponse):
        return content
    # The JSON body has already been parsed/validated by _content.
    reply_to = (await request.json()).get("reply_to")
    if reply_to is not None and (type(reply_to) is not int or not 0 < reply_to <= 9223372036854775807):
        return _error(400, "Invalid reply parent ID")
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            error = _check_world_view(cursor, world_id, user_id)
            if error is not None:
                return error
            if reply_to is not None:
                # Hold the parent against concurrent deletion until insertion commits.
                cursor.execute(
                    "SELECT world_id FROM worlds_comments WHERE comment_id = %s FOR KEY SHARE;",
                    (reply_to,),
                )
                parent = cursor.fetchone()
                if not parent:
                    return _error(404, "Parent comment not found")
                if parent["world_id"] != world_id:
                    return _error(400, "Parent comment belongs to another world")
            cursor.execute(
                "INSERT INTO worlds_comments (world_id, user_id, comment, reply_to) VALUES (%s, %s, %s, %s) "
                "RETURNING comment_id;",
                (world_id, user_id, content, reply_to),
            )
            comment = _get_comment(cursor, cursor.fetchone()["comment_id"], user_id)
            conn.commit()
    # Discussions contribute to the existing world ranking function.
    delete_cache_pattern(world_pattern(world_id))
    return {"comment": comment}


@router.patch("/comments/{comment_id}")
@log_endpoint
@require_session
async def edit_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return _error(401, "You are not logged in")
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return _error(400, "Invalid comment ID")
    content = await _content(request)
    if isinstance(content, JSONResponse):
        return content
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return _error(404, "Comment not found")
            if not can_edit_comment(comment, user_id):
                return _error(403, "You can only edit your own comments")
            cursor.execute(
                "UPDATE worlds_comments SET comment = %s, updated_at = CURRENT_TIMESTAMP "
                "WHERE comment_id = %s;", (content, comment_id),
            )
            result = _get_comment(cursor, comment_id, user_id)
            conn.commit()
    return {"comment": result}


@router.delete("/comments/{comment_id}")
@log_endpoint
@require_session
async def delete_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return _error(401, "You are not logged in")
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return _error(400, "Invalid comment ID")
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return _error(404, "Comment not found")
            if not can_delete_comment(comment, user_id):
                return _error(403, "You cannot delete this comment")
            # ON DELETE SET NULL preserves replies and promotes them to roots.
            cursor.execute("DELETE FROM worlds_comments WHERE comment_id = %s;", (comment_id,))
            conn.commit()
    delete_cache_pattern(world_pattern(comment["world_id"]))
    return {"success": True}


async def _set_like(request: Request, liked: bool):
    user_id = request.state.user_id
    if not user_id:
        return _error(401, "You are not logged in")
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return _error(400, "Invalid comment ID")
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Serialize mutations of the same comment, including deletion, so the
            # returned count includes the committed likes preceding this request.
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return _error(404, "Comment not found")
            error = _check_world_view(cursor, comment["world_id"], user_id)
            if error is not None:
                return error
            if liked:
                cursor.execute(
                    "INSERT INTO comments_likes (comment_id, user_id) VALUES (%s, %s) "
                    "ON CONFLICT (comment_id, user_id) DO NOTHING;", (comment_id, user_id),
                )
            else:
                cursor.execute(
                    "DELETE FROM comments_likes WHERE comment_id = %s AND user_id = %s;",
                    (comment_id, user_id),
                )
            # The junction-table trigger updates the stored count in this transaction.
            result = _get_comment(cursor, comment_id, user_id)
            conn.commit()
    return {"like_count": result["like_count"], "liked_by_current_user": result["liked_by_current_user"]}


@router.post("/comments/{comment_id}/like")
@log_endpoint
@require_session
async def like_comment(request: Request):
    return await _set_like(request, True)


@router.delete("/comments/{comment_id}/like")
@log_endpoint
@require_session
async def unlike_comment(request: Request):
    return await _set_like(request, False)
