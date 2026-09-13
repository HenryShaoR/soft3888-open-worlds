import os

import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import errors, types

from .exceptions import AIError
from .provider import AIProvider, AIResponse


load_dotenv()

DEFAULT_MODEL = "gemini-3.1-flash-lite"


class Gemini(AIProvider):
    """Google Gen AI SDK implementation of the AI strategy."""
    
    @property
    def formatted_tools(self) -> list[dict]:
        """Returns the tools formatted for the Gemini SDK (standard OpenAPI schema)."""
        def inline_refs(schema: dict, defs: dict = None) -> dict:
            if defs is None:
                schema = dict(schema)
                defs = schema.pop("$defs", {})
                
            if isinstance(schema, dict):
                if "$ref" in schema:
                    ref_key = schema["$ref"].split("/")[-1]
                    return inline_refs(defs[ref_key], defs)
                return {k: inline_refs(v, defs) for k, v in schema.items()}
            elif isinstance(schema, list):
                return [inline_refs(i, defs) for i in schema]
            return schema

        return [
            {
                "name": tool.name,
                "description": tool.description,
                "parameters": inline_refs(tool.parameters_schema)
            }
            for tool in self.tools.values()
        ]

    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict], history: list[dict]) -> AIResponse:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise AIError(503, "AI is not configured on the server.")
        model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL

        contents = [types.Content(
            role="model" if message["role"] == "assistant" else "user",
            parts=[types.Part(text=message["content"])],
        ) for message in history]
        contents.append(types.Content(role="user", parts=self.prepare_prompt(prompt, context)))
        
        try:
            with genai.Client(api_key=api_key, vertexai=False, http_options=types.HttpOptions(
                timeout=self.REQUEST_TIMEOUT_SECONDS * 1000,
                # Gemini requires a >=10s server deadline; the client still stops at 5s.
                headers={"X-Server-Timeout": f"{max(10, self.REQUEST_TIMEOUT_SECONDS)}"},
                retry_options=types.HttpRetryOptions(attempts=1),
            )) as client:
                result = client.models.generate_content(
                    model=model, contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        tools=[types.Tool(function_declarations=functions)],
                        tool_config=types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode="AUTO")),
                        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                        temperature=0.7, max_output_tokens=8192,
                    ),
                )
                return self.extract_response(result)
        except errors.APIError as error:
            if error.code == 429:
                raise AIError(429, "AI usage limit reached. Please try again later.") from None
            if error.code in (408, 504):
                raise AIError(504, self.TIMEOUT_MESSAGE) from None
            if error.code in (401, 403, 404):
                raise AIError(503, "AI is unavailable. Check the server's AI configuration.") from None
            raise AIError(502, "AI could not complete this request. Please try again.") from None
        except (httpx.TimeoutException, TimeoutError):
            raise AIError(504, self.TIMEOUT_MESSAGE) from None
        except (httpx.TransportError, OSError):
            raise AIError(502, "Unable to reach AI. Please try again later.") from None
        except (ValueError, TypeError, AttributeError):
            raise AIError(502, "AI returned an unreadable response. Please try again.") from None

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
