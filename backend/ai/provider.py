import json
from abc import ABC, abstractmethod
from typing import List, Dict, Any
from dataclasses import dataclass, field
from .tools.base import AITool
from .exceptions import AIError


@dataclass
class AIResponse:
    text: str = ""
    function_calls: list[dict] = field(default_factory=list)


class AIProvider(ABC):
    """Shared tool behavior and the abstract strategy contract for AI providers."""

    REQUEST_TIMEOUT_SECONDS = 5
    TIMEOUT_MESSAGE = "AI did not respond within 5 seconds. Edit your prompt and try again."

    MAX_FUNCTION_CALLS = 6

    CURRENT_CONTEXT_GUIDANCE = """For EVERY query and function call, use the latest
    context, including unsaved and accepted edits, over older chat history.
    context.world.description is the full World Lore & Codex; also use it for entity
    queries. context.entity.description is the current entity description to revise.
    Preserve established details, heading levels, section order, lists and tables
    unless asked to change them. Copy patch sections verbatim from current content;
    ask for clarification if missing or ambiguous. Return the full description for
    a rewrite, and only replacement_section for a patch."""

    def __init__(self, tools: List[AITool]):
        self.tools = {tool.name: tool for tool in tools}

    @property
    @abstractmethod
    def formatted_tools(self) -> List[Dict[str, Any]]:
        """Property that child classes override to return tools in their SDK's specific format."""
        pass

    @abstractmethod
    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict], history: list[dict]) -> AIResponse:
        """Return text or proposed function calls using the prompt and current context."""

    @abstractmethod
    def extract_response(self, result) -> AIResponse:
        """Extract completed text and function calls from a provider response or raise AIError."""

    def dispatch_function(self, call: dict, context: dict) -> dict:
        name = call.get("name")
        if not isinstance(name, str) or name not in self.tools:
            raise AIError(502, "AI requested an unsupported function.")
        return self.tools[name].build_proposal(call.get("args", {}), context)

    def prepare_prompt(self, prompt: str, context: dict) -> list[dict[str, str]]:
        """Include the complete current context in every provider user prompt."""
        return [
            {"text": json.dumps({"context": context}, ensure_ascii=False)},
            {"text": f"USER REQUEST:\n{prompt}"},
        ]

    def respond(self, prompt: str, context: dict, *, system_prompt: str, history: list[dict]) -> dict:
        """Generate an answer and dispatch proposals using this provider's methods."""
        
        # Append base guidance
        full_system_prompt = "\n".join([
            system_prompt,
            self.CURRENT_CONTEXT_GUIDANCE
        ])
        
        # Append specific tool guidance
        for tool in self.tools.values():
            if tool.system_prompt_guidance:
                full_system_prompt += "\n" + tool.system_prompt_guidance

        result = self.generate(
            prompt, 
            context, 
            system_prompt=full_system_prompt,
            functions=self.formatted_tools, 
            history=history
        )
        
        if result.function_calls:
            names = [call.get("name") for call in result.function_calls]
            if "create_entity" in names and "relation_creation" in names:
                raise AIError(502, "Include new entity relationships inside create_entity so they can be reviewed together. Try again.")
            return {"response": "", "proposals": [
                self.dispatch_function(call, context) for call in result.function_calls
            ]}
        return {"response": result.text, "proposals": []}
