import os
import json
import logging
from time import monotonic, sleep

import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import errors, types

from .exceptions import AIError
from .provider import ChatAIProvider, AIResponse


load_dotenv()

DEFAULT_MODEL = "gemini-3.1-flash-lite"
logger = logging.getLogger(__name__)


class Gemini(ChatAIProvider):
    """Google Gen AI SDK implementation of the AI strategy."""
    
    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict] | None = None, history: list[dict] | None = None) -> AIResponse:
        functions = self.function_declarations if functions is None else functions
        history = history or []
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise AIError(503, "AI is not configured on the server.")
        model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL

        contents = [types.Content(
            role="model" if message["role"] == "assistant" else "user",
            parts=[types.Part(text=message["content"])],
        ) for message in history]
        contents.append(types.Content(role="user", parts=self.prepare_prompt(prompt, context)))
        
        if functions:
            declarations = [
                types.FunctionDeclaration(
                    name=tool["name"], 
                    description=tool["description"],
                    parameters_json_schema=tool["parameters"]
                )
                for tool in functions
            ]
            gemini_tools = [types.Tool(function_declarations=declarations)]
        else:
            gemini_tools = None

        try:
            result = self._generate_content(api_key, model, contents, types.GenerateContentConfig(
                system_instruction=system_prompt,
                tools=gemini_tools,
                tool_config=types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode=types.FunctionCallingConfigMode.AUTO)),
                automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                temperature=2, max_output_tokens=8192,
            ))
            return self.extract_response(result)
        except errors.APIError as error:
            # Never log provider messages: they can include prompt text or credentials.
            logger.warning("Gemini request failed: HTTP %s", error.code)
            if error.code == 429:
                raise AIError(429, "AI usage limit reached. Please try again later.") from None
            if error.code in (408, 504):
                raise AIError(504, self.TIMEOUT_MESSAGE) from None
            if error.code in (401, 403, 404):
                raise AIError(503, "AI is unavailable. Check the server's AI configuration.") from None
            if error.code in (500, 502, 503):
                raise AIError(503, "AI is temporarily unavailable. Please try again shortly.") from None
            if error.code == 400:
                raise AIError(502, "AI rejected this request. Try a shorter prompt or start a new chat.") from None
            raise AIError(502, "AI could not complete this request. Please try again.") from None
        except (httpx.TimeoutException, TimeoutError):
            raise AIError(504, self.TIMEOUT_MESSAGE) from None
        except (httpx.TransportError, OSError):
            raise AIError(502, "Unable to reach AI. Please try again later.") from None
        except (ValueError, TypeError, AttributeError):
            raise AIError(502, "AI returned an unreadable response. Please try again.") from None

    def _generate_content(self, api_key, model, contents, config):
        """Retry one transient server failure using only the remaining time budget."""
        deadline = monotonic() + self.REQUEST_TIMEOUT_SECONDS
        for attempt in range(2):
            remaining_ms = int((deadline - monotonic()) * 1000)
            if remaining_ms <= 0:
                raise TimeoutError()
            try:
                with genai.Client(api_key=api_key, vertexai=False, http_options=types.HttpOptions(
                    timeout=remaining_ms,
                    # Gemini's server deadline must be >=10s, even for shorter client deadlines.
                    headers={"X-Server-Timeout": str(max(10, self.REQUEST_TIMEOUT_SECONDS))},
                    retry_options=types.HttpRetryOptions(attempts=1),
                )) as client:
                    return client.models.generate_content(model=model, contents=contents, config=config)
            except errors.APIError as error:
                if attempt or error.code not in (500, 502, 503):
                    raise
                logger.info("Retrying Gemini after HTTP %s", error.code)
                if deadline - monotonic() <= 0.25:
                    raise TimeoutError() from None
                sleep(0.25)

    def extract_response(self, result: types.GenerateContentResponse) -> AIResponse:
        """Map SDK content into reviewable output, rejecting incomplete responses."""
        if result.prompt_feedback and result.prompt_feedback.block_reason:
            raise AIError(422, "AI could not respond to this prompt. Try rephrasing it.")
        if not result.candidates:
            raise AIError(502, "AI returned an empty response. Please try again.")
        finish_reason = result.candidates[0].finish_reason
        if finish_reason == "MAX_TOKENS":
            raise AIError(502, "AI's response was cut short. Try requesting a shorter description.")
        if finish_reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY"):
            raise AIError(422, "AI could not respond to this prompt. Try rephrasing it.")
        if finish_reason != "STOP":
            raise AIError(502, "AI could not finish its response. Please try again.")

        texts, calls = [], []
        for part in result.parts or []:
            if part.thought:
                continue
            if part.text:
                texts.append(part.text)
            if part.function_call:
                call = part.function_call
                calls.append({"name": call.name, "args": call.args})
        if len(calls) > self.MAX_FUNCTION_CALLS:
            raise AIError(502, "AI proposed too many changes. Try a more focused request.")
        response = "".join(texts).strip()
        if not response and not calls:
            raise AIError(502, "AI returned an empty response. Please try again.")
        return AIResponse(text=response, function_calls=calls)

    def prepare_prompt(self, prompt: str, context: dict) -> list[types.Part]:
        return [types.Part(text=json.dumps({"context": context}, ensure_ascii=False)),
                types.Part(text=f"USER REQUEST:\n{prompt}")]
