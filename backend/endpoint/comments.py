"""World discussions use current world access, independently of version snapshots."""
from dataclasses import asdict

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import database
from endpoint.comment_models import (
    Comment,
    CommentBody,
    CommentLikeResponse,
    CommentOwnership,
    CommentResponse,
    CommentsResponse,
)
from utils.cache import delete_cache_pattern, world_pattern
from utils.logger import log_endpoint
from utils.session import require_session

router = APIRouter()


def _path_id(request: Request, key: str) -> int | None:
    try:
        value = int(request.path_params[key])
        return value if 0 < value <= 9223372036854775807 else None
    except (KeyError, ValueError, TypeError):
        return None


async def _comment_body(request: Request, *, validate_reply: bool = False) -> CommentBody | JSONResponse:
    try:
        payload = await request.json()
    except (ValueError, UnicodeDecodeError):
        return JSONResponse(status_code=400, content={"error": "Invalid JSON body"})
    try:
        return CommentBody.from_payload(payload, validate_reply=validate_reply)
    except ValueError as error:
        return JSONResponse(status_code=400, content={"error": str(error)})


def _check_world_view(cursor, world_id: int, user_id: int | None):
    cursor.execute(
        "SELECT check_world_access(world_id, %s, 'view') AS can_view "
        "FROM worlds WHERE world_id = %s;",
        (user_id, world_id),
    )
    world = cursor.fetchone()
    if not world:
        return JSONResponse(status_code=404, content={"error": "World not found"})
    if not world["can_view"]:
        return JSONResponse(status_code=403, content={"error": "You cannot view this world"})
    return None


def can_edit_comment(comment: CommentOwnership, user_id: int | None) -> bool:
    return user_id is not None and user_id == comment.user_id


_LIKE_FIELDS = """
    c.like_count,
    EXISTS (
        SELECT 1 FROM comments_likes cl
        WHERE cl.comment_id = c.comment_id AND cl.user_id = %s
    ) AS liked_by_current_user
"""
_COMMENT_SELECT = """
    SELECT c.comment_id, c.world_id, c.comment AS content,
           c.created_at, c.updated_at, c.user_id, u.username, c.reply_to,
""" + _LIKE_FIELDS + " FROM worlds_comments c LEFT JOIN users u ON u.user_id = c.user_id"


def _get_comment(cursor, comment_id: int, user_id: int) -> Comment:
    cursor.execute(_COMMENT_SELECT + " WHERE c.comment_id = %s;", (user_id, comment_id))
    return Comment.from_row(cursor.fetchone())


def _lock_comment(cursor, comment_id: int) -> CommentOwnership | None:
    cursor.execute(
        "SELECT c.comment_id, c.world_id, c.user_id, w.creator_id "
        "FROM worlds_comments c JOIN worlds w ON w.world_id = c.world_id "
        "WHERE c.comment_id = %s FOR UPDATE OF c;",
        (comment_id,),
    )
    row = cursor.fetchone()
    return CommentOwnership(**row) if row is not None else None


@router.get("/worlds/{world_id}/comments")
@log_endpoint
@require_session
async def get_world_comments(request: Request):
    world_id = _path_id(request, "world_id")
    if world_id is None:
        return JSONResponse(status_code=400, content={"error": "Invalid world ID"})
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            error = _check_world_view(cursor, world_id, request.state.user_id)
            if error is not None:
                return error
            cursor.execute(
                _COMMENT_SELECT + " WHERE c.world_id = %s ORDER BY c.created_at, c.comment_id;",
                (request.state.user_id, world_id),
            )
            return asdict(CommentsResponse([Comment.from_row(row) for row in cursor.fetchall()]))


@router.post("/worlds/{world_id}/comments", status_code=201)
@log_endpoint
@require_session
async def create_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    world_id = _path_id(request, "world_id")
    if world_id is None:
        return JSONResponse(status_code=400, content={"error": "Invalid world ID"})
    body = await _comment_body(request, validate_reply=True)
    if isinstance(body, JSONResponse):
        return body
    reply_to = body.reply_to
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
                    return JSONResponse(status_code=404, content={"error": "Parent comment not found"})
                if parent["world_id"] != world_id:
                    return JSONResponse(status_code=400, content={"error": "Parent comment belongs to another world"})
            cursor.execute(
                "INSERT INTO worlds_comments (world_id, user_id, comment, reply_to) VALUES (%s, %s, %s, %s) "
                "RETURNING comment_id;",
                (world_id, user_id, body.content, reply_to),
            )
            comment = _get_comment(cursor, cursor.fetchone()["comment_id"], user_id)
            conn.commit()
    # Discussions contribute to the existing world ranking function.
    delete_cache_pattern(world_pattern(world_id))
    return asdict(CommentResponse(comment))


@router.patch("/comments/{comment_id}")
@log_endpoint
@require_session
async def edit_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return JSONResponse(status_code=400, content={"error": "Invalid comment ID"})
    body = await _comment_body(request)
    if isinstance(body, JSONResponse):
        return body
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return JSONResponse(status_code=404, content={"error": "Comment not found"})
            if not can_edit_comment(comment, user_id):
                return JSONResponse(status_code=403, content={"error": "You can only edit your own comments"})
            cursor.execute(
                "UPDATE worlds_comments SET comment = %s, updated_at = CURRENT_TIMESTAMP "
                "WHERE comment_id = %s;", (body.content, comment_id),
            )
            result = _get_comment(cursor, comment_id, user_id)
            conn.commit()
    return asdict(CommentResponse(result))


@router.delete("/comments/{comment_id}")
@log_endpoint
@require_session
async def delete_comment(request: Request):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return JSONResponse(status_code=400, content={"error": "Invalid comment ID"})
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return JSONResponse(status_code=404, content={"error": "Comment not found"})
            if not (can_edit_comment(comment, user_id) or user_id == comment.creator_id):
                return JSONResponse(status_code=403, content={"error": "You cannot delete this comment"})
            # ON DELETE SET NULL preserves replies and promotes them to roots.
            cursor.execute("DELETE FROM worlds_comments WHERE comment_id = %s;", (comment_id,))
            conn.commit()
    delete_cache_pattern(world_pattern(comment.world_id))
    return {"success": True}


async def _set_like(request: Request, liked: bool):
    user_id = request.state.user_id
    if not user_id:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})
    comment_id = _path_id(request, "comment_id")
    if comment_id is None:
        return JSONResponse(status_code=400, content={"error": "Invalid comment ID"})
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            # Serialize mutations of the same comment, including deletion, so the
            # returned count includes the committed likes preceding this request.
            comment = _lock_comment(cursor, comment_id)
            if not comment:
                return JSONResponse(status_code=404, content={"error": "Comment not found"})
            error = _check_world_view(cursor, comment.world_id, user_id)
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
            cursor.execute(
                "SELECT " + _LIKE_FIELDS + " FROM worlds_comments c WHERE c.comment_id = %s;",
                (user_id, comment_id),
            )
            result = CommentLikeResponse(**cursor.fetchone())
            conn.commit()
    return asdict(result)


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
