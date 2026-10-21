"""Authenticated endpoints for AI chatbot conversation history."""

from typing import Literal
from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from database import database
from utils.logger import log_endpoint
from utils.session import require_session
from .markdown import normalize_ai_markdown, normalize_ai_proposal


router = APIRouter(prefix="/conversations", tags=["AI Conversations"])


class MessagePatchPayload(BaseModel):
    applied: Literal["accept", "edit", "append"] | None = None


def generate_title(prompt: str) -> str:
    cleaned = prompt.strip().splitlines()[0] if prompt.strip() else ""
    cleaned = " ".join(cleaned.split())
    if not cleaned:
        return "New Conversation"
    if len(cleaned) > 60:
        return cleaned[:57] + "..."
    return cleaned


def save_chat_turn(
    cursor,
    user_id: int,
    prompt: str,
    response_text: str,
    proposals: list[dict],
    conversation_id: int | None,
    world_id: int | None,
) -> int:
    """Save user prompt and AI response(s) to conversation history."""
    if conversation_id is not None:
        cursor.execute(
            "SELECT conversation_id, world_id FROM ai_conversations WHERE conversation_id = %s AND user_id = %s;",
            (conversation_id, user_id),
        )
        existing = cursor.fetchone()
        if not existing:
            raise ValueError("Conversation not found or access denied")
        conv_id = conversation_id
        cursor.execute(
            "UPDATE ai_conversations SET updated_at = CURRENT_TIMESTAMP WHERE conversation_id = %s;",
            (conv_id,),
        )
    else:
        title = generate_title(prompt)
        cursor.execute(
            """
            INSERT INTO ai_conversations (user_id, world_id, title)
            VALUES (%s, %s, %s)
            RETURNING conversation_id;
            """,
            (user_id, world_id, title),
        )
        row = cursor.fetchone()
        conv_id = row["conversation_id"] if isinstance(row, dict) else row[0]

    # Save user message
    cursor.execute(
        """
        INSERT INTO ai_messages (conversation_id, role, content)
        VALUES (%s, 'user', %s);
        """,
        (conv_id, prompt),
    )

    # Save assistant message(s)
    if proposals:
        for proposal in proposals:
            content = proposal.get("content", "") if isinstance(proposal, dict) else ""
            batch_id = proposal.get("batch_id") if isinstance(proposal, dict) else None
            proposal_json = database.to_jsonb(proposal) if isinstance(proposal, dict) else None
            cursor.execute(
                """
                INSERT INTO ai_messages (conversation_id, role, content, proposal, batch_id)
                VALUES (%s, 'assistant', %s, %s, %s);
                """,
                (conv_id, content, proposal_json, batch_id),
            )
    else:
        cursor.execute(
            """
            INSERT INTO ai_messages (conversation_id, role, content)
            VALUES (%s, 'assistant', %s);
            """,
            (conv_id, response_text),
        )

    return conv_id


@router.get("")
@log_endpoint
@require_session
async def list_conversations(
    request: Request,
    world_id: int | None = None,
    general: bool = False,
):
    user_id = request.state.user_id
    if not user_id or request.state.is_guest:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})

    query = """
        SELECT
            c.conversation_id,
            c.user_id,
            c.world_id,
            c.title,
            c.created_at,
            c.updated_at,
            wb.name AS world_title,
            (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.conversation_id) AS message_count,
            (SELECT m.content FROM ai_messages m WHERE m.conversation_id = c.conversation_id ORDER BY m.created_at DESC, m.message_id DESC LIMIT 1) AS last_message_preview
        FROM ai_conversations c
        LEFT JOIN LATERAL (
            SELECT wb_sub.name
            FROM worlds_blobs wb_sub
            JOIN versions v ON v.version = wb_sub.version AND v.world_id = wb_sub.world_id
            WHERE wb_sub.world_id = c.world_id AND v.is_approved
            ORDER BY v.version DESC
            LIMIT 1
        ) wb ON c.world_id IS NOT NULL
        WHERE c.user_id = %s
    """
    params = [user_id]

    if general:
        query += " AND c.world_id IS NULL"
    elif world_id is not None:
        query += " AND c.world_id = %s"
        params.append(world_id)

    query += " ORDER BY c.updated_at DESC, c.conversation_id DESC;"

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall()

    conversations = []
    for row in rows:
        conversations.append({
            "conversation_id": row["conversation_id"],
            "user_id": row["user_id"],
            "world_id": row["world_id"],
            "world_title": row["world_title"],
            "title": row["title"],
            "created_at": row["created_at"].isoformat() if hasattr(row["created_at"], "isoformat") else str(row["created_at"]),
            "updated_at": row["updated_at"].isoformat() if hasattr(row["updated_at"], "isoformat") else str(row["updated_at"]),
            "message_count": int(row["message_count"] or 0),
            "last_message_preview": (row["last_message_preview"] or "")[:120],
        })

    return {"conversations": conversations}


@router.get("/{conversation_id}")
@log_endpoint
@require_session
async def get_conversation(request: Request, conversation_id: int):
    user_id = request.state.user_id
    if not user_id or request.state.is_guest:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    c.conversation_id,
                    c.user_id,
                    c.world_id,
                    c.title,
                    c.created_at,
                    c.updated_at,
                    wb.name AS world_title
                FROM ai_conversations c
                LEFT JOIN LATERAL (
                    SELECT wb_sub.name
                    FROM worlds_blobs wb_sub
                    JOIN versions v ON v.version = wb_sub.version AND v.world_id = wb_sub.world_id
                    WHERE wb_sub.world_id = c.world_id AND v.is_approved
                    ORDER BY v.version DESC
                    LIMIT 1
                ) wb ON c.world_id IS NOT NULL
                WHERE c.conversation_id = %s AND c.user_id = %s;
                """,
                (conversation_id, user_id),
            )
            conv = cursor.fetchone()
            if not conv:
                return JSONResponse(status_code=404, content={"error": "Conversation not found"})

            cursor.execute(
                """
                SELECT
                    message_id,
                    conversation_id,
                    role,
                    content,
                    proposal,
                    batch_id,
                    applied,
                    created_at
                FROM ai_messages
                WHERE conversation_id = %s
                ORDER BY created_at ASC, message_id ASC;
                """,
                (conversation_id,),
            )
            message_rows = cursor.fetchall()

    messages = []
    for msg in message_rows:
        messages.append({
            "message_id": msg["message_id"],
            "conversation_id": msg["conversation_id"],
            "role": msg["role"],
            "content": normalize_ai_markdown(msg["content"]) if msg["role"] == "assistant" else msg["content"],
            "proposal": normalize_ai_proposal(msg["proposal"]) if msg["role"] == "assistant" and msg["proposal"] else msg["proposal"],
            "batch_id": msg["batch_id"],
            "applied": msg["applied"],
            "created_at": msg["created_at"].isoformat() if hasattr(msg["created_at"], "isoformat") else str(msg["created_at"]),
        })

    return {
        "conversation": {
            "conversation_id": conv["conversation_id"],
            "user_id": conv["user_id"],
            "world_id": conv["world_id"],
            "world_title": conv["world_title"],
            "title": conv["title"],
            "created_at": conv["created_at"].isoformat() if hasattr(conv["created_at"], "isoformat") else str(conv["created_at"]),
            "updated_at": conv["updated_at"].isoformat() if hasattr(conv["updated_at"], "isoformat") else str(conv["updated_at"]),
            "messages": messages,
        }
    }


@router.delete("/{conversation_id}")
@log_endpoint
@require_session
async def delete_conversation(request: Request, conversation_id: int):
    user_id = request.state.user_id
    if not user_id or request.state.is_guest:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                DELETE FROM ai_conversations
                WHERE conversation_id = %s AND user_id = %s
                RETURNING conversation_id;
                """,
                (conversation_id, user_id),
            )
            deleted = cursor.fetchone()
            if not deleted:
                return JSONResponse(status_code=404, content={"error": "Conversation not found"})
        conn.commit()

    return {"message": "Conversation deleted successfully", "conversation_id": conversation_id}


@router.patch("/{conversation_id}/messages/{message_id}")
@log_endpoint
@require_session
async def patch_message_applied(request: Request, conversation_id: int, message_id: int):
    user_id = request.state.user_id
    if not user_id or request.state.is_guest:
        return JSONResponse(status_code=401, content={"error": "You are not logged in"})

    try:
        data = await request.json()
        payload = MessagePatchPayload.model_validate(data)
    except Exception:
        return JSONResponse(status_code=400, content={"error": "Invalid payload"})

    with database.get_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT 1 FROM ai_conversations WHERE conversation_id = %s AND user_id = %s;",
                (conversation_id, user_id),
            )
            if not cursor.fetchone():
                return JSONResponse(status_code=404, content={"error": "Conversation not found"})

            cursor.execute(
                """
                UPDATE ai_messages
                SET applied = %s
                WHERE message_id = %s AND conversation_id = %s
                RETURNING message_id;
                """,
                (payload.applied, message_id, conversation_id),
            )
            updated = cursor.fetchone()
            if not updated:
                return JSONResponse(status_code=404, content={"error": "Message not found"})
        conn.commit()

    return {"message": "Proposal status updated", "message_id": message_id, "applied": payload.applied}
