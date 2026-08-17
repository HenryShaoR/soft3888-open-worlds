import hashlib
import logging
import os
import uuid

from database.redis import redis
from utils.email import send_email


logger = logging.getLogger("password_reset")

# How long a reset link stays usable.
RESET_TOKEN_EXPIRATION = 1800
# Minimum gap between two reset emails for the same address.
RESET_COOLDOWN = 60
MIN_PASSWORD_LENGTH = 8


def _token_key(token: str) -> str:
    token_hash = hashlib.sha256(str(token).encode("utf-8")).hexdigest()
    return f"pwreset:{token_hash}"


def _cooldown_key(email: str) -> str:
    return f"pwreset-cooldown:{email.strip().lower()}"


def create_reset_token(user_id: int) -> str:
    """Issues a single-use reset token, storing only its hash so a Redis dump leaks nothing usable."""
    token = str(uuid.uuid4())
    redis.set(_token_key(token), user_id, ex=RESET_TOKEN_EXPIRATION)
    return token


def consume_reset_token(token: str) -> int | None:
    """Returns the user id behind a token and burns it, or None if it is invalid or expired."""
    if not token:
        return None

    # getdel keeps read-then-delete atomic, so two concurrent submits cannot both win.
    value = redis.getdel(_token_key(token))
    if value is None:
        return None

    try:
        return int(value)
    except (ValueError, TypeError):
        return None


def start_cooldown(email: str) -> bool:
    """Returns True when the caller may send an email, False while a cooldown is still active."""
    return bool(redis.set(_cooldown_key(email), 1, ex=RESET_COOLDOWN, nx=True))


def build_reset_url(token: str) -> str:
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{frontend_url}/reset-password?token={token}"


def send_reset_email(to_email: str, token: str) -> None:
    reset_url = build_reset_url(token)
    minutes = RESET_TOKEN_EXPIRATION // 60

    subject = "Reset your OpenWorld password"
    body = (
        "We received a request to reset your OpenWorld password.\n\n"
        f"Open this link to choose a new one:\n{reset_url}\n\n"
        f"The link expires in {minutes} minutes and can only be used once.\n"
        "If you did not request this, you can ignore this email."
    )
    html_body = (
        "<p>We received a request to reset your OpenWorld password.</p>"
        f'<p><a href="{reset_url}">Choose a new password</a></p>'
        f"<p>The link expires in {minutes} minutes and can only be used once. "
        "If you did not request this, you can ignore this email.</p>"
    )

    try:
        send_email(to_email, subject, body, html_body=html_body)
    except Exception as e:
        logger.error("Failed to send password reset email to %s: %s", to_email, e)
        # Local dev has no working Gmail credentials, so the link would otherwise be
        # unreachable and the whole flow untestable. Opt-in only: never set this in
        # production, where it would write reset links into the server logs.
        if os.getenv("EMAIL_CONSOLE_FALLBACK") == "1":
            logger.warning(
                "EMAIL_CONSOLE_FALLBACK is on, printing the link instead. Reset link for %s: %s",
                to_email,
                reset_url,
            )
