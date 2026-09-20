import hashlib
from typing import List, Tuple
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class ETagCacheMiddleware:
    """ASGI Middleware to compute ETag and handle conditional requests (If-None-Match).

    For successful GET and HEAD responses:
    - Generates a SHA-1 ETag based on the response body.
    - Adds ETag and Cache-Control headers.
    - Returns 304 Not Modified if If-None-Match matches the generated ETag.
    """

    def __init__(self, app: ASGIApp, cache_control: str = "private, no-cache"):
        self.app = app
        self.cache_control = cache_control

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in ("GET", "HEAD"):
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        if_none_match = headers.get(b"if-none-match", b"").decode("latin-1").strip()

        initial_message: Message = {}
        body_chunks: List[bytes] = []

        async def send_wrapper(message: Message) -> None:
            nonlocal initial_message

            if message["type"] == "http.response.start":
                initial_message = message
                return

            if message["type"] == "http.response.body":
                body = message.get("body", b"")
                more_body = message.get("more_body", False)

                if more_body:
                    body_chunks.append(body)
                    return

                if body_chunks:
                    body_chunks.append(body)
                    full_body = b"".join(body_chunks)
                else:
                    full_body = body

                status = initial_message.get("status", 200)
                raw_headers: List[Tuple[bytes, bytes]] = list(initial_message.get("headers", []))

                if status == 200:
                    etag = f'"{hashlib.sha1(full_body).hexdigest()}"'
                    etag_bytes = etag.encode("latin-1")
                    # Check if Cache-Control was already provided
                    existing_cc = None
                    for k, v in raw_headers:
                        if k.lower() == b"cache-control":
                            existing_cc = v
                            break
                    cache_control_bytes = existing_cc if existing_cc is not None else self.cache_control.encode("latin-1")

                    # Filter out existing ETag and Cache-Control if present
                    updated_headers = [
                        (k, v) for k, v in raw_headers
                        if k.lower() not in (b"etag", b"cache-control")
                    ]
                    updated_headers.append((b"etag", etag_bytes))
                    updated_headers.append((b"cache-control", cache_control_bytes))

                    # Check conditional request: match exact etag or weak etag or "*"
                    matched = False
                    if if_none_match:
                        client_etags = [tag.strip() for tag in if_none_match.split(",")]
                        if "*" in client_etags or etag in client_etags or f"W/{etag}" in client_etags:
                            matched = True

                    if matched:
                        # 304 Not Modified must not have content-length or body
                        header_list_304 = [
                            (k, v) for k, v in updated_headers
                            if k.lower() not in (b"content-length", b"content-type")
                        ]
                        initial_message["status"] = 304
                        initial_message["headers"] = header_list_304
                        await send(initial_message)
                        await send({"type": "http.response.body", "body": b"", "more_body": False})
                        return

                    initial_message["headers"] = updated_headers

                await send(initial_message)
                await send({"type": "http.response.body", "body": full_body, "more_body": False})

        await self.app(scope, receive, send_wrapper)
