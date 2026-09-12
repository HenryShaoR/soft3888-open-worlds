import json
import os
import re
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request as UpstreamRequest, urlopen

from dotenv import load_dotenv

from .ai import AIError, AIResponse, ai


load_dotenv(Path(__file__).resolve().parents[1] / ".env")

DEFAULT_MODEL = "gemini-3.1-flash-lite"
REQUEST_TIMEOUT_SECONDS = 45


class Gemini(ai):
    """Gemini REST implementation of the AI strategy."""

    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict], history: list[dict]) -> AIResponse:
        """Send a structured request to Gemini and return its text response."""
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise AIError(503, "AI is not configured on the server.")

        model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
        if not re.fullmatch(r"gemini-[A-Za-z0-9._-]+", model):
            raise AIError(503, "The AI model is not configured correctly on the server.")

        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "tools": [{"functionDeclarations": functions}],
            "toolConfig": {"functionCallingConfig": {"mode": "AUTO"}},
            "contents": [{"role": "model" if message["role"] == "assistant" else "user",
                          "parts": [{"text": message["content"]}]} for message in history] + [{
                "role": "user",
                "parts": [
                    {"text": json.dumps({
                            "context": context,
                    }, ensure_ascii=False)},
                    {"text": f"USER REQUEST:\n{prompt}"},
                ],
            }],
            "generationConfig": {
                "temperature": 0.7,
                "maxOutputTokens": 8192,
            },
        }
        
        upstream_request = UpstreamRequest(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
            method="POST",
        )
        try:
            with urlopen(upstream_request, timeout=REQUEST_TIMEOUT_SECONDS) as upstream:
                result = json.load(upstream)
        except HTTPError as error:
            error.close()
            if error.code == 429:
                raise AIError(429, "AI usage limit reached. Please try again later.") from None
            if error.code in (408, 504):
                raise AIError(504, "AI took too long to respond. Please try again.") from None
            if error.code in (401, 403, 404):
                raise AIError(503, "AI is unavailable. Check the server's AI configuration.") from None
            raise AIError(502, "AI could not complete this request. Please try again.") from None
        except TimeoutError:
            raise AIError(504, "AI took too long to respond. Please try again.") from None
        except URLError as error:
            if isinstance(error.reason, TimeoutError):
                raise AIError(504, "AI took too long to respond. Please try again.") from None
            raise AIError(502, "Unable to reach AI. Please try again later.") from None
        except (OSError, ValueError, HTTPException):
            raise AIError(502, "AI returned an unreadable response. Please try again.") from None

        return self.extract_response(result)

    def extract_response(self, result: object) -> AIResponse:
        if not isinstance(result, dict):
            raise AIError(502, "AI returned an unexpected response. Please try again.")
        feedback = result.get("promptFeedback")
        if isinstance(feedback, dict) and feedback.get("blockReason"):
            raise AIError(422, "AI could not respond to this prompt. Try rephrasing it.")

        candidates = result.get("candidates")
        if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], dict):
            raise AIError(502, "AI returned an empty response. Please try again.")
        candidate = candidates[0]
        finish_reason = candidate.get("finishReason")
        if finish_reason == "MAX_TOKENS":
            raise AIError(502, "AI's response was cut short. Try requesting a shorter description.")
        if finish_reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY"):
            raise AIError(422, "AI could not respond to this prompt. Try rephrasing it.")
        if finish_reason != "STOP":
            raise AIError(502, "AI could not finish its response. Please try again.")

        content = candidate.get("content")
        parts = content.get("parts") if isinstance(content, dict) else None
        if not isinstance(parts, list):
            raise AIError(502, "AI returned an empty response. Please try again.")
        response = "".join(
            part["text"] for part in parts
            if isinstance(part, dict) and isinstance(part.get("text"), str) and not part.get("thought")
        ).strip()
        calls = []
        for part in parts:
            if not isinstance(part, dict) or part.get("thought") or "functionCall" not in part:
                continue
            call = part["functionCall"]
            if not isinstance(call, dict) or not isinstance(call.get("name"), str) or not isinstance(call.get("args"), dict):
                raise AIError(502, "AI returned an invalid function call.")
            calls.append({"name": call["name"], "args": call["args"]})
        if len(calls) > 6:
            raise AIError(502, "AI proposed too many changes. Try a more focused request.")
        if not response and not calls:
            raise AIError(502, "AI returned an empty response. Please try again.")
        return AIResponse(text=response, function_calls=calls)
