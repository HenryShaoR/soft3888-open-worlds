from typing import Dict, Any
from pydantic import ValidationError
from .base import AITool
from ..schemas import WorldFieldsSchema, PatchFieldsSchema, UpdateWorldFieldsSchema
from ..exceptions import AIError


class CreateWorldTool(AITool):
    @property
    def name(self) -> str:
        return "create_world"

    @property
    def description(self) -> str:
        return "Propose a complete new world draft from the user's request. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return WorldFieldsSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        try:
            draft = WorldFieldsSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid document fields.")

        labels = {"title": "Title", "genre": "Genre", "tags": "Tags", "description": "Description"}
        content = "\n\n".join(
            f"**{labels[key]}:**\n" + (", ".join(val) if isinstance(val, list) else val)
            for key, val in draft.model_dump().items()
        )

        return {
            "function": self.name,
            "target": "world",
            "operation": "create",
            "arguments": draft.model_dump(),
            "content": content,
            "base": context.get("world")
        }


class PatchWorldTool(AITool):
    @property
    def name(self) -> str:
        return "patch_world"

    @property
    def description(self) -> str:
        return "Propose replacing exactly one section of the current world's description. Copy the original section exactly; return only the updated section as replacement_section. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return PatchFieldsSchema.model_json_schema()

    @property
    def system_prompt_guidance(self) -> str:
        return "For patch_world, return only the updated section. Preserve relevant content within it, but do not recap the world setting, introduction, metadata, or other sections unless explicitly requested."

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        try:
            draft = PatchFieldsSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change.")

        base = context.get("world")
        if not base or base.get("description", "").count(draft.section) != 1:
            raise AIError(422, "The requested section could not be uniquely matched. Specify the section to update.")

        updated_description = base["description"].replace(draft.section, draft.replacement_section, 1)
        
        # Validate the entire updated description using WorldFieldsSchema
        try:
            WorldFieldsSchema(
                title=base.get("title", ""),
                genre=base.get("genre", ""),
                tags=base.get("tags", []),
                description=updated_description
            )
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change that exceeds size limits.")

        return {
            "function": self.name,
            "target": "world",
            "operation": "patch",
            "arguments": draft.model_dump(),
            "content": draft.replacement_section,
            "base": base
        }


class UpdateWorldTool(AITool):
    @property
    def name(self) -> str:
        return "update_world"

    @property
    def description(self) -> str:
        return "Propose changes to specified fields or the entire description of the current world. Include only fields explicitly requested to change; use patch for one section. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return UpdateWorldFieldsSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        try:
            draft = UpdateWorldFieldsSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid document fields.")

        base = context.get("world")
        if not base:
            raise AIError(422, "Open the document you want to update first.")
            
        dump = draft.model_dump(exclude_unset=True, exclude_none=True)
        if not dump:
            raise AIError(502, "AI returned invalid document fields.")

        labels = {"title": "Title", "genre": "Genre", "tags": "Tags", "description": "Description"}
        content = "\n\n".join(
            f"**{labels[key]}:**\n" + (", ".join(val) if isinstance(val, list) else val)
            for key, val in dump.items()
        )

        return {
            "function": self.name,
            "target": "world",
            "operation": "update",
            "arguments": dump,
            "content": content,
            "base": base
        }
