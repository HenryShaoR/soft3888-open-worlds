import inspect
from functools import wraps
from typing import Any, Callable

from fastapi import Request
from psycopg.types.json import Jsonb
from psycopg.errors import InvalidTextRepresentation

import db


def log_endpoint(func: Callable) -> Callable:
    @wraps(func)
    async def wrapper(*args: Any, **kwargs: Any) -> Any:
        request: Request | None = kwargs.get("request")
        payload = None
        try:
            payload = Jsonb(await request.json())
        except (ValueError, InvalidTextRepresentation):
            pass

        print(payload)

        log_id = -1

        # print(request)

        # Record request
        if request:
            with db.get_db() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO api_logs (user_id, url, payload, ip_address)
                        VALUES (%s, %s, %s, %s)
                        RETURNING log_id;
                        """,
                        (
                            None,  # FIXME: Replace with actual user_id if available
                            f"{request.method}: {request.url}",
                            payload,
                            request.client.host if request.client else None,
                        ),
                    )

                    row = cursor.fetchone()
                    log_id = row["log_id"]
                    conn.commit()

                    request.state.log_id = log_id

        try:
            # Support both sync and async endpoints.
            result = func(*args, **kwargs)

            if inspect.isawaitable(result):
                response = await result
            else:
                response = result

            # Record response
            if log_id != -1:
                with db.get_db() as conn:
                    with conn.cursor() as cursor:
                        cursor.execute(
                            """
                            UPDATE api_logs
                            SET status_code = %s,
                                response = %s,
                                resolved_at = NOW()
                            WHERE log_id = %s;
                            """,
                            (
                                getattr(response, "status_code", 200),
                                Jsonb(response) if isinstance(response, dict) else Jsonb({"_string_response": str(response)}),
                                log_id,
                            ),
                        )
                        conn.commit()

            return response

        except Exception as e:
            if log_id != -1:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE api_logs
                        SET status_code = %s,
                            response = %s,
                            resolved_at = NOW()
                        WHERE log_id = %s;
                        """,
                        (
                            500,
                            str(e),
                            log_id,
                        ),
                    )
                    conn.commit()

            raise

    return wrapper
