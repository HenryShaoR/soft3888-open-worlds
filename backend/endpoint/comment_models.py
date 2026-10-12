"""Typed comment data, converted from database rows and to API payloads at boundaries."""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any


MAX_COMMENT_ID = 2**63 - 1


@dataclass(frozen=True)
class CommentBody:
    content: str
    reply_to: int | None = None

    @classmethod
    def from_payload(cls, payload: object, *, validate_reply: bool = False) -> "CommentBody":
        content = payload.get("content") if isinstance(payload, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Comment content must not be empty")
        if "\x00" in content:
            raise ValueError("Comment content contains an invalid character")
        # Editing only changes content; supplied parent and ownership fields are ignored.
        reply_to = payload.get("reply_to") if validate_reply else None
        if reply_to is not None and (
            type(reply_to) is not int or not 0 < reply_to <= MAX_COMMENT_ID
        ):
            raise ValueError("Invalid reply parent ID")
        return cls(content=content.strip(), reply_to=reply_to)


@dataclass(frozen=True)
class CommentAuthor:
    user_id: int | None
    username: str


@dataclass(frozen=True)
class Comment:
    comment_id: int
    world_id: int
    content: str
    created_at: datetime
    updated_at: datetime
    reply_to: int | None
    like_count: int
    liked_by_current_user: bool
    author: CommentAuthor
    created_version: int | None
    created_version_name: str | None
    updated_version: int | None
    updated_version_name: str | None

    @classmethod
    def from_row(cls, row: Mapping[str, Any]) -> "Comment":
        return cls(
            comment_id=row["comment_id"],
            world_id=row["world_id"],
            content=row["content"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            reply_to=row["reply_to"],
            like_count=row["like_count"],
            liked_by_current_user=row["liked_by_current_user"],
            author=CommentAuthor(row["user_id"], row["username"] or "Deleted user"),
            created_version=row["created_version"],
            created_version_name=row["created_version_name"],
            updated_version=row["updated_version"],
            updated_version_name=row["updated_version_name"],
        )


@dataclass(frozen=True)
class CommentOwnership:
    comment_id: int
    world_id: int
    user_id: int | None
    creator_id: int


@dataclass(frozen=True)
class CommentResponse:
    comment: Comment


@dataclass(frozen=True)
class CommentsResponse:
    comments: list[Comment]


@dataclass(frozen=True)
class CommentLikeResponse:
    like_count: int
    liked_by_current_user: bool
