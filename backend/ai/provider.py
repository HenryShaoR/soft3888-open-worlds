"""Provider-independent generation contract and registered command dispatch."""

import json
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Annotated

from pydantic import Field, TypeAdapter, ValidationError

from .exceptions import AIError
from .markdown import normalize_ai_markdown
from .schemas import AIContext, FunctionCall
from .tools.base import AITool


@dataclass
class AIResponse:
    text: str = ""
    function_calls: list[dict] = field(default_factory=list)


class AIProvider(ABC):
    REQUEST_TIMEOUT_SECONDS = 60
    TIMEOUT_MESSAGE = f"AI did not respond within {REQUEST_TIMEOUT_SECONDS} seconds. Edit your prompt and try again."

    @abstractmethod
    def generate(self, prompt: str, context: dict, *, system_prompt: str) -> AIResponse:
        """Generate a response from a prompt and context, for any modality."""

    @abstractmethod
    def extract_response(self, result) -> AIResponse:
        """Map a provider result to its AIResponse subtype."""


class ChatAIProvider(AIProvider):
    """Chat-only tool dispatch and history support."""

    MAX_FUNCTION_CALLS = 20
    calls_adapter = TypeAdapter(Annotated[list[FunctionCall], Field(max_length=MAX_FUNCTION_CALLS)])

    def __init__(self, tools: list[AITool]):
        self.tools = {tool.name: tool for tool in tools}
        if len(self.tools) != len(tools):
            raise ValueError("AI tool names must be unique.")

    @property
    def function_declarations(self) -> list[dict]:
        return [{"name": tool.name, "description": tool.description, "parameters": tool.parameters_schema}
                for tool in self.tools.values()]

    @abstractmethod
    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict] | None = None, history: list[dict] | None = None) -> AIResponse:
        """Return chat text or tool calls, with optional history and declarations."""

    def _tool_for(self, call: FunctionCall) -> AITool:
        try:
            return self.tools[call.name]
        except KeyError:
            raise AIError(502, "AI requested an unsupported function.") from None

    def dispatch_function(self, call: dict | FunctionCall, context: dict | AIContext) -> dict | list[dict]:
        try:
            validated = FunctionCall.model_validate(call)
        except ValidationError:
            raise AIError(502, "AI returned an invalid function call.") from None
        return self._tool_for(validated).build_proposal(validated.args, context)

    def prepare_prompt(self, prompt: str, context: dict) -> list[object]:
        return [{"text": json.dumps({"context": context}, ensure_ascii=False)},
                {"text": f"USER REQUEST:\n{prompt}"}]

    def respond(self, prompt: str, context: dict, *, system_prompt: str, history: list[dict]) -> dict:
        """Orchestrate text/tool chat; image routes consume generate() directly."""
        # All domain guidance belongs to tools; new tools require no provider edits.
        
        # Deduplicate guidance strings from all tools
        guidance_strings = []
        for tool in self.tools.values():
            if tool.system_prompt_guidance and tool.system_prompt_guidance not in guidance_strings:
                guidance_strings.append(tool.system_prompt_guidance)
                
        full_system_prompt = "\n\n".join([system_prompt] + guidance_strings)

        result = self.generate(
            prompt, 
            context, 
            system_prompt=full_system_prompt,
            functions=self.function_declarations, 
            history=history
        )
        try:
            calls = self.calls_adapter.validate_python(result.function_calls)
        except ValidationError:
            raise AIError(502, "AI returned invalid function calls. Try a more focused request.") from None
        for call in calls:
            self._tool_for(call).validate_calls(calls)
        if calls:
            proposals = []
            for call in calls:
                result = self.dispatch_function(call, context)
                proposals.extend(result if isinstance(result, list) else [result])
            return {"response": "", "proposals": proposals}
        return {"response": normalize_ai_markdown(result.text), "proposals": []}
