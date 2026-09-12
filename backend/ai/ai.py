from abc import ABC, abstractmethod
import json
import re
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
    WORLD_REQUIRED_MESSAGE = "You need to create a world first."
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
    RELATION_FIELDS = {
        "relation_type": {"type": "STRING", "description": "Relationship label: one word of at most 5 letters, e.g. ally, rival, owns, rules. No spaces or punctuation."},
        "directed": {"type": "BOOLEAN", "description": "True for a directional relationship, false for mutual."},
        "color": {"type": "STRING", "description": "Graph color as #RRGGBB; preserve unless asked to change."},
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
                if target == "entity" and operation == "create":
                    properties = {**properties, "relations": {"type": "ARRAY",
                        "description": "Relationships from the NEW entity to existing same-world entities. Include at least one when entity choices exist; use [] only for an empty world or unavailable world context. These are reviewed and saved with the new entity.",
                        "items": self.relation_creation_parameters}}
                    explanation += " Include related existing entities in relations, not separate relation_creation calls."
                parameters = {"type": "OBJECT", "properties": properties}
                if operation != "update":
                    parameters["required"] = list(properties)
                declarations.append({
                    "name": f"{operation}_{target}",
                    "description": explanation + " Returns a proposal for user review; does not save changes.",
                    "parameters": parameters,
                })

        declarations.extend([
            {"name": "relation_creation",
             "description": "Propose a new relationship from the current entity to another entity in context.relation.entities, in the same world. Never invent IDs. Returns a draft for review, not a saved relationship.",
             "parameters": self.relation_creation_parameters},
            {"name": "relation_update",
             "description": "Propose changes to an existing relationship in context.relation.relations. Copy its key exactly. Include only changed fields; preserve both endpoints and direction. Ask for clarification if ambiguous. Returns a reviewable draft.",
             "parameters": {"type": "OBJECT", "properties": {
                 "relation_key": {"type": "STRING", "description": "Exact key of the current saved or unsaved relationship to update."},
                 **self.RELATION_FIELDS,
             }, "required": ["relation_key"]}},
        ])
        return deepcopy(declarations)

    @property
    def relation_creation_parameters(self) -> dict:
        return deepcopy({"type": "OBJECT", "properties": {
            "other_entity_id": {"type": "INTEGER", "description": "ID of an existing same-world entity in context.relation.entities (or the current saved entity when creating a NEW entity)."},
            "direction": {"type": "STRING", "enum": ["outgoing", "incoming"], "description": "Direction relative to the entity being created/edited. Defaults to outgoing."},
            **self.RELATION_FIELDS,
        }, "required": ["other_entity_id", "relation_type"]})

    @staticmethod
    def _valid_id(value: object) -> bool:
        return isinstance(value, int) and not isinstance(value, bool) and 0 < value <= 9007199254740991

    def _relation_fields(self, fields: dict, *, draft=False, status=502) -> dict:
        for key, value in fields.items():
            if key == "relation_type":
                if not isinstance(value, str) or len(value) > (80 if draft else 5) or (not draft and not value.isalpha()) or "\n" in value or "\r" in value:
                    raise AIError(status, "AI relationship labels must be a single word of 1–5 letters.")
            elif key == "directed":
                if not isinstance(value, bool):
                    raise AIError(status, "Relationship directed must be a boolean.")
            elif key == "color":
                if not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value):
                    raise AIError(status, "Relationship color must be #RRGGBB.")
            else:
                raise AIError(status, "Invalid relationship fields.")
        return dict(fields)

    def validate_relation_context(self, value: object, context: dict, *, status=400) -> dict:
        """Validate editor context; persistence still checks world membership/permissions."""
        def invalid():
            raise AIError(status, "Invalid relationship context. Open the entity editor and try again.")
        if not isinstance(value, dict) or set(value) - {"world_id", "entity_id", "entities", "relations"}:
            invalid()
        if not context.get("world") or value.get("world_id") != context["world"].get("id") or not value.get("world_id"):
            invalid()
        if value.get("entity_id") != context.get("entity", {}).get("id"):
            invalid()
        entities, relations = value.get("entities"), value.get("relations")
        if not isinstance(entities, list) or len(entities) > 10000 or not isinstance(relations, list) or len(relations) > 50:
            invalid()
        ids, keys, relation_ids = set(), set(), set()
        for entity in entities:
            if not isinstance(entity, dict) or set(entity) != {"id", "name", "entity_type"} or not self._valid_id(entity.get("id")):
                invalid()
            if entity["id"] in ids or str(entity["id"]) == value.get("entity_id"):
                invalid()
            if any(not isinstance(entity.get(key), str) or len(entity[key]) > limit for key, limit in (("name", 120), ("entity_type", 40))):
                invalid()
            ids.add(entity["id"])
        for relation in relations:
            required = {"key", "other_entity_id", "relation_type", "directed", "direction", "color"}
            if not isinstance(relation, dict) or set(relation) - (required | {"relation_id"}) or not required <= set(relation):
                invalid()
            key = relation["key"]
            if not isinstance(key, str) or not key.strip() or len(key) > 100 or key in keys:
                invalid()
            keys.add(key)
            if "relation_id" in relation:
                if not self._valid_id(relation["relation_id"]) or relation["relation_id"] in relation_ids or not value.get("entity_id"):
                    invalid()
                relation_ids.add(relation["relation_id"])
            other = relation["other_entity_id"]
            if other is not None and (not self._valid_id(other) or str(other) == value.get("entity_id")):
                invalid()
            if not isinstance(relation["direction"], str) or relation["direction"] not in ("outgoing", "incoming"):
                invalid()
            self._relation_fields({key: relation[key] for key in self.RELATION_FIELDS}, draft=True, status=status)
        return deepcopy(value)

    def _relation_proposal(self, operation: str, arguments: object, context: dict) -> dict:
        if not context.get("entity"):
            raise AIError(422, "Open the entity to connect first, or request a new entity with relationships.")
        current = self.validate_relation_context(context.get("relation"), context, status=422)
        identifier = "other_entity_id" if operation == "create" else "relation_key"
        allowed = set(self.RELATION_FIELDS) | {identifier} | ({"direction"} if operation == "create" else set())
        if not isinstance(arguments, dict) or set(arguments) - allowed or identifier not in arguments:
            raise AIError(502, "AI returned invalid relationship arguments.")
        fields = self._relation_fields({key: value for key, value in arguments.items() if key in self.RELATION_FIELDS})
        base = None
        if operation == "create":
            if not self._valid_id(arguments[identifier]) or arguments[identifier] not in {item["id"] for item in current["entities"]}:
                raise AIError(422, "Choose another existing entity in this world.")
            if "relation_type" not in fields or arguments.get("direction", "outgoing") not in ("outgoing", "incoming"):
                raise AIError(502, "AI returned an invalid relationship label or direction.")
            if len(current["relations"]) >= 50:
                raise AIError(422, "An entity can have at most 50 relationships.")
            arguments = {"directed": False, "color": "#8d74ff", "direction": "outgoing", **arguments}
            updated = arguments
        else:
            if not isinstance(arguments[identifier], str) or not fields:
                raise AIError(502, "Choose a relationship and at least one field to update.")
            base = next((item for item in current["relations"] if item["key"] == arguments[identifier]), None)
            if not base or base["other_entity_id"] is None:
                raise AIError(422, "The requested relationship is missing or incomplete. Ask for a fresh change.")
            updated = {**base, **fields}
            self._relation_fields({key: updated[key] for key in self.RELATION_FIELDS}, draft=True, status=422)
            if not updated["relation_type"].strip():
                raise AIError(422, "Provide a label for this incomplete relationship.")
            if updated["other_entity_id"] not in {item["id"] for item in current["entities"]}:
                raise AIError(422, "The related entity is no longer available in this world.")
        if operation == "create" and any(
            item["other_entity_id"] == updated["other_entity_id"] and item["relation_type"] == updated["relation_type"]
            and item["color"].lower() == updated["color"].lower()
            and item["directed"] == updated["directed"] and (not updated["directed"] or item["direction"] == updated["direction"])
            for item in current["relations"]
        ):
            raise AIError(422, "This relationship already exists. Ask to update it instead.")
        other = next((item["name"] for item in current["entities"] if item["id"] == updated["other_entity_id"]), f"Entity #{updated['other_entity_id']}")
        entity_name = context["entity"].get("name") or "Current entity"
        source, destination = (other, entity_name) if updated["direction"] == "incoming" else (entity_name, other)
        content = f"**Relationship:**\n{source} {'→' if updated['directed'] else '↔'} {destination}\n\n**Type:**\n{updated['relation_type']}\n\n**Color:**\n{updated['color']}"
        return {"function": "relation_creation" if operation == "create" else "relation_update",
                "target": "relation", "operation": operation, "arguments": dict(arguments), "content": content,
                "base": {"world_id": current["world_id"], **({"entity_id": current["entity_id"]} if current.get("entity_id") else {}), "relation": deepcopy(base)}}

    def relation_creation(self, arguments: object, context: dict) -> dict:
        return self._relation_proposal("create", arguments, context)

    def relation_update(self, arguments: object, context: dict) -> dict:
        return self._relation_proposal("update", arguments, context)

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
        if context.get("page", "").rstrip("/") == "/home":
            raise AIError(422, self.WORLD_REQUIRED_MESSAGE)
        if not isinstance(arguments, dict):
            raise AIError(502, "Invalid AI entity fields.")
        relations = arguments.get("relations", [])
        if not isinstance(relations, list) or len(relations) > 50:
            raise AIError(502, "AI entity relationships must be a list of at most 50 changes.")
        proposal = self._proposal("entity", "create", {key: value for key, value in arguments.items() if key != "relations"}, context)
        if "relation" not in context:
            if relations or context.get("world", {}).get("id"):
                raise AIError(422, "Wait for this world's relationship choices to load, or open the entity creation form and try again.")
            return proposal
        choices = self.validate_relation_context(context["relation"], context, status=422)["entities"]
        # Creating from a saved entity page makes a NEW entity, not edges on the old one.
        existing = context.get("entity", {})
        existing_id = existing.get("id", "")
        if str(existing_id).isdigit() and self._valid_id(int(existing_id)):
            choices.append({"id": int(existing_id), "name": existing["name"], "entity_type": existing["entity_type"]})
        if choices and not relations:
            raise AIError(502, "AI omitted the new entity's relationships. Try again to create the entity with relationships.")
        draft_context = {"world": context["world"], "entity": proposal["arguments"], "relation": {
            "world_id": context["relation"]["world_id"], "entities": choices, "relations": [],
        }}
        bundled = []
        for index, fields in enumerate(relations):
            child = self.relation_creation(fields, draft_context)
            bundled.append(child)
            draft_context["relation"]["relations"].append({"key": f"ai-{index}", **child["arguments"]})
        if bundled:
            proposal["relationships"] = bundled
            proposal["content"] += "\n\n**Relationships:**\n\n" + "\n\n".join(item["content"] for item in bundled)
        return proposal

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
            "relation_creation": self.relation_creation,
            "relation_update": self.relation_update,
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
        self.validate_query(prompt, context)
        result = self.generate(
            prompt, context, system_prompt="\n".join((
                system_prompt, self.CURRENT_CONTEXT_GUIDANCE, self.PATCH_WORLD_GUIDANCE,
            )),
            functions=self.function_declarations, history=history,
        )
        if result.function_calls:
            names = [call.get("name") for call in result.function_calls]
            if "create_entity" in names and "relation_creation" in names:
                raise AIError(502, "Include new entity relationships inside create_entity so they can be reviewed together. Try again.")
            return {"response": "", "proposals": [
                self.dispatch_function(call, context) for call in result.function_calls
            ]}
        return {"response": result.text, "proposals": []}

    def validate_query(self, prompt: str, context: dict) -> None:
        """Reject explicit home-page entity creation before calling the provider."""
        if context.get("page", "").rstrip("/") != "/home":
            return
        if re.search(r"^\s*(?:how\b|what\b|why\b|explain\b|tell me\b)", prompt, re.I) or re.search(
            r"\b(?:don't|do not|never)\s+(?:create|generate|make|design|build|add|invent)\b", prompt, re.I
        ):
            return
        if re.search(
            r"(?:\b(?:create|generate|make|design|build|add|invent)\b|\b(?:i|we)\s+(?:want|need|would like)\b)\s+"
            r"(?:(?!worlds?\b|realms?\b|settings?\b|list\b|guide\b|tutorial\b|summary\b|description\b)[\w'-]+\s+){0,6}"
            r"(?:entity|entities|characters?|locations?|factions?|items?|events?|concepts?|npcs?)\b", prompt, re.I
        ):
            raise AIError(422, self.WORLD_REQUIRED_MESSAGE)
