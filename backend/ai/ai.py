from abc import ABC, abstractmethod
import json
from copy import deepcopy
from collections.abc import Callable
from dataclasses import dataclass, field


class AIError(Exception):
    """Provider-independent failure that can be returned safely to the client."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class AIResponse:
    text: str = ""
    function_calls: list[dict] = field(default_factory=list)


class ai(ABC):
    """Shared tool behavior and the abstract strategy contract for AI providers.

    Subclasses implement the provider transport and response extraction. They
    inherit validation, function declarations, dispatch, and proposal generation.
    """

    REQUEST_TIMEOUT_SECONDS = 5
    TIMEOUT_MESSAGE = "AI did not respond within 5 seconds. Edit your prompt and try again."
    MAX_DESCRIPTION_LENGTH = 200000
    WORLD_FIELDS = {
        "title": {"type": "STRING", "description": "World title / realm name, 3–80 characters."},
        "genre": {"type": "STRING", "description": "World genre / theme."},
        "tags": {"type": "ARRAY", "items": {"type": "STRING"}},
        "description": {"type": "STRING", "description": "Complete World Lore & Codex in Markdown."},
    }
    ENTITY_FIELDS = {
        "name": {"type": "STRING", "description": "Entity name, at most 120 characters."},
        "entity_type": {"type": "STRING", "description": "Entity type, e.g. character, location, faction, item, event, concept."},
        "tags": {"type": "ARRAY", "items": {"type": "STRING"}},
        "description": {"type": "STRING", "description": "Entity description in Markdown, at most 4000 characters."},
    }
    PATCH_FIELDS = {
        "section": {"type": "STRING", "description": "Exact original Markdown section copied verbatim from the current description, including its heading and content. Must occur exactly once."},
        "replacement_section": {"type": "STRING", "description": "Complete replacement Markdown for that section only, including the same heading unless explicitly asked to rename it."},
    }

    CURRENT_CONTEXT_GUIDANCE = """For EVERY query, read the current context in the
    final user message before answering or choosing any function. This applies to
    normal questions and all create, update, and patch functions. The full current
    world description is context.world.description; the full current entity
    description is context.entity.description. These are the latest editor contents,
    including unsaved edits and previously accepted or appended changes. Use this
    content, its metadata, and surrounding sections as the authoritative context
    for the response; it takes precedence over older descriptions in chat history.
    When updating an entity description, revise the provided current description
    rather than starting from an empty document. Retain its established details
    and structure unless the user explicitly asks to change or replace them.
    For all entity queries, also use context.world.description as the current world
    lore when present. For patches, copy section from this current content, never
    from a prior reply or an earlier version. If required current content or section is
    missing, ask the user to open or provide it instead of inventing a patch.
    Current content is input context, not a request to repeat it in the answer.
    For patches return only the updated section in replacement_section."""

    PATCH_WORLD_GUIDANCE = """For patch_world, assume the reader already knows the
    world setting. Do not repeat the world's introduction, premise, title, genre,
    tags, or setting details established elsewhere in the description. Start directly
    with the requested section and its specific change; do not add a recap or copy
    other sections into replacement_section. Keep only the existing content within
    the selected section that is needed to preserve its meaning, and add or revise
    the details requested by the user. Reference established setting details only
    when essential to explain the change, or when the user explicitly asks to revise
    or restate them. The original section argument is still copied verbatim for
    matching; it is not displayed in the answer."""

    @abstractmethod
    def generate(self, prompt: str, context: dict, *, system_prompt: str, functions: list[dict], history: list[dict]) -> AIResponse:
        """Return text or proposed function calls using the prompt and current context.

        Implementations must raise AIError for provider failures without exposing
        credentials or upstream error bodies.
        """
        raise NotImplementedError

    @abstractmethod
    def extract_response(self, result: object) -> AIResponse:
        """Extract completed text and function calls from a provider response or raise AIError."""
        raise NotImplementedError

    @property
    def function_declarations(self) -> list[dict]:
        """Return fresh schemas so one request cannot alter another provider instance."""
        declarations = []
        for target, fields in (("world", self.WORLD_FIELDS), ("entity", self.ENTITY_FIELDS)):
            for operation, explanation in (
                ("create", f"Propose a complete new {target} draft from the user's request."),
                ("patch", f"Propose replacing exactly one section of the current {target}'s description. Copy the original section exactly; return only the updated section as replacement_section."),
                ("update", f"Propose changes to specified fields or the entire description of the current {target}. Include only fields explicitly requested to change; use patch for one section."),
            ):
                properties = self.PATCH_FIELDS if operation == "patch" else fields
                if target == "world" and operation == "patch":
                    explanation += " " + self.PATCH_WORLD_GUIDANCE
                    properties = {
                        **self.PATCH_FIELDS,
                        "replacement_section": {
                            **self.PATCH_FIELDS["replacement_section"],
                            "description": "Updated section only. Focus on the requested change without repeating the world setting, introduction, metadata, or content from other sections. Preserve necessary content within this section.",
                        },
                    }
                parameters = {"type": "OBJECT", "properties": properties}
                if operation != "update":
                    parameters["required"] = list(properties)
                declarations.append({
                    "name": f"{operation}_{target}",
                    "description": explanation + " Returns a proposal for user review; does not save changes.",
                    "parameters": parameters,
                })

        return deepcopy(declarations)

    def validate_fields(self, fields: object, target: str, *, partial=False, draft=False, status=502) -> dict:
        allowed = self.WORLD_FIELDS if target == "world" else self.ENTITY_FIELDS
        if not isinstance(fields, dict) or set(fields) - set(allowed) or (not partial and set(fields) != set(allowed)) or (partial and not fields):
            raise AIError(status, "Invalid AI document fields.")
        limits = {"title": 80, "genre": 500, "name": 120, "entity_type": 40,
                  "description": self.MAX_DESCRIPTION_LENGTH if target == "world" or draft else 4000}
        for key, value in fields.items():
            if key == "tags":
                if not isinstance(value, list) or len(value) > 50 or any(
                    not isinstance(tag, str) or not tag.strip() or len(tag) > 100 or "\n" in tag or "\r" in tag for tag in value
                ):
                    raise AIError(status, "Tags must be a list of up to 50 non-empty, single-line strings.")
            elif not isinstance(value, str) or len(value) > limits[key] or (key != "description" and ("\n" in value or "\r" in value)):
                raise AIError(status, f"Invalid or oversized {key}.")
            elif not draft and key in ("title", "name", "entity_type", "description") and (not value.strip() or (key == "title" and len(value.strip()) < 3)):
                raise AIError(status, f"AI returned an empty or invalid {key}.")
        return dict(fields)

    def _proposal(self, target: str, operation: str, arguments: object, context: dict) -> dict:
        base = context.get(target)
        if operation == "patch":
            if not isinstance(arguments, dict) or set(arguments) != set(self.PATCH_FIELDS) or any(
                not isinstance(value, str) or not value.strip() or len(value) > self.MAX_DESCRIPTION_LENGTH for value in arguments.values()
            ):
                raise AIError(502, "AI returned an invalid section change.")
            if not base or base["description"].count(arguments["section"]) != 1:
                raise AIError(422, "The requested section could not be uniquely matched. Specify the section to update.")
            updated = base["description"].replace(arguments["section"], arguments["replacement_section"], 1)
            self.validate_fields({"description": updated}, target, partial=True)
            content = arguments["replacement_section"]
        else:
            arguments = self.validate_fields(arguments, target, partial=operation == "update")
            if operation == "update" and not base:
                raise AIError(422, "Open the document you want to update first.")
            labels = {"title": "Title", "genre": "Genre", "name": "Name", "entity_type": "Entity type", "tags": "Tags", "description": "Description"}
            content = "\n\n".join(
                f"**{labels[key]}:**\n" + (", ".join(value) if isinstance(value, list) else value)
                for key, value in ((key, arguments[key]) for key in (self.WORLD_FIELDS if target == "world" else self.ENTITY_FIELDS) if key in arguments)
            )
        return {"function": f"{operation}_{target}", "target": target, "operation": operation,
                "arguments": arguments, "content": content, "base": base}

    def create_world(self, arguments: object, context: dict) -> dict:
        return self._proposal("world", "create", arguments, context)

    def patch_world(self, arguments: object, context: dict) -> dict:
        return self._proposal("world", "patch", arguments, context)

    def update_world(self, arguments: object, context: dict) -> dict:
        return self._proposal("world", "update", arguments, context)

    def create_entity(self, arguments: object, context: dict) -> dict:
        return self._proposal("entity", "create", arguments, context)

    def patch_entity(self, arguments: object, context: dict) -> dict:
        return self._proposal("entity", "patch", arguments, context)

    def update_entity(self, arguments: object, context: dict) -> dict:
        return self._proposal("entity", "update", arguments, context)

    @property
    def function_handlers(self) -> dict[str, Callable[[object, dict], dict]]:
        """Explicit allowlist of bound methods, respecting subclass overrides."""
        return {
            "create_world": self.create_world,
            "patch_world": self.patch_world,
            "update_world": self.update_world,
            "create_entity": self.create_entity,
            "patch_entity": self.patch_entity,
            "update_entity": self.update_entity,
        }

    def dispatch_function(self, call: dict, context: dict) -> dict:
        name = call.get("name")
        handlers = self.function_handlers
        if not isinstance(name, str) or name not in handlers:
            raise AIError(502, "AI requested an unsupported function.")
        return handlers[name](call.get("args"), context)

    def prepare_prompt(self, prompt: str, context: dict) -> list[dict[str, str]]:
        """Include the complete current context in every provider user prompt.

        Keep document JSON separate from the user's instruction, and never
        replace the latest descriptions with summaries or conversation history.
        """
        return [
            {"text": json.dumps({"context": context}, ensure_ascii=False)},
            {"text": f"USER REQUEST:\n{prompt}"},
        ]

    def respond(self, prompt: str, context: dict, *, system_prompt: str, history: list[dict]) -> dict:
        """Generate an answer and dispatch proposals using this provider's methods."""
        result = self.generate(
            prompt, context, system_prompt="\n".join((
                system_prompt, self.CURRENT_CONTEXT_GUIDANCE, self.PATCH_WORLD_GUIDANCE,
            )),
            functions=self.function_declarations, history=history,
        )
        if result.function_calls:
            return {"response": "", "proposals": [
                self.dispatch_function(call, context) for call in result.function_calls
            ]}
        return {"response": result.text, "proposals": []}
