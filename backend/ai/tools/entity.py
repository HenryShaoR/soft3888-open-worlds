from typing import Dict, Any
from pydantic import ValidationError
from .base import AITool
from ..schemas import CreateEntitySchema, PatchFieldsSchema, UpdateEntityFieldsSchema, EntityFieldsSchema
from ..exceptions import AIError


class CreateEntityTool(AITool):
    @property
    def name(self) -> str:
        return "create_entity"

    @property
    def description(self) -> str:
        return "Propose a complete new entity draft from the user's request. Include related existing entities in relations, not separate relation_creation calls. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return CreateEntitySchema.model_json_schema()

    def _format_relationship(self, relation: Dict[str, Any], context: Dict[str, Any], index: int) -> Dict[str, Any]:
        # Validate relation context presence
        if "relation" not in context:
            raise AIError(422, "Wait for this world's relationship choices to load, or open the entity creation form and try again.")
            
        current = context["relation"]
        entities = {item["id"]: item["name"] for item in current.get("entities", [])}
        
        # Also allow the current existing entity as a choice if editing an entity creates a new one
        existing = context.get("entity", {})
        existing_id = str(existing.get("id", ""))
        if existing_id.isdigit():
            entities[int(existing_id)] = existing.get("name", "Current entity")
            
        other_id = relation["other_entity_id"]
        if other_id not in entities:
            raise AIError(422, "Choose another existing entity in this world.")
            
        other = entities[other_id]
        entity_name = "Current entity" # Will be replaced by actual name when saved, but here it's generic
        
        direction = relation.get("direction", "outgoing")
        directed = relation.get("directed", False)
        
        source, destination = (other, entity_name) if direction == "incoming" else (entity_name, other)
        arrow = '→' if directed else '↔'
        
        content = f"**Relationship:**\n{source} {arrow} {destination}\n\n**Type:**\n{relation['relation_type']}\n\n**Color:**\n{relation.get('color', '#8d74ff')}"
        
        # The arguments for the relationship creation proposal itself
        rel_arguments = {
            "directed": False, "color": "#8d74ff", "direction": "outgoing",
            **relation
        }
        
        return {
            "function": "relation_creation",
            "target": "relation",
            "operation": "create",
            "arguments": rel_arguments,
            "content": content,
            "base": {
                "world_id": current.get("world_id"),
                **({"entity_id": current["entity_id"]} if current.get("entity_id") else {}),
                "relation": None
            }
        }

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        if context.get("page", "").rstrip("/") == "/home":
            raise AIError(422, "You need to create a world first.")

        try:
            draft = CreateEntitySchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid document fields or relationships.")

        dump = draft.model_dump()
        relations = dump.pop("relations", [])
        
        if "relation" not in context and relations:
            raise AIError(422, "Wait for this world's relationship choices to load, or open the entity creation form and try again.")
            
        if "relation" in context:
            choices = context["relation"].get("entities", [])
            existing = context.get("entity", {})
            existing_id = str(existing.get("id", ""))
            if existing_id.isdigit():
                # For validation logic size check
                choices_len = len(choices) + 1
            else:
                choices_len = len(choices)
                
            if choices_len > 0 and not relations:
                raise AIError(502, "AI omitted the new entity's relationships. Try again to create the entity with relationships.")

        labels = {"name": "Name", "entity_type": "Entity type", "tags": "Tags", "description": "Description"}
        content = "\n\n".join(
            f"**{labels[key]}:**\n" + (", ".join(val) if isinstance(val, list) else val)
            for key, val in dump.items()
        )

        proposal = {
            "function": self.name,
            "target": "entity",
            "operation": "create",
            "arguments": dump,
            "content": content,
            "base": context.get("entity")
        }

        if relations:
            bundled = []
            for idx, rel in enumerate(relations):
                bundled_proposal = self._format_relationship(rel, context, idx)
                bundled.append(bundled_proposal)
            
            proposal["relationships"] = bundled
            proposal["content"] += "\n\n**Relationships:**\n\n" + "\n\n".join(item["content"] for item in bundled)

        return proposal


class PatchEntityTool(AITool):
    @property
    def name(self) -> str:
        return "patch_entity"

    @property
    def description(self) -> str:
        return "Propose replacing exactly one section of the current entity's description. Copy the original section exactly; return only the updated section as replacement_section. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return PatchFieldsSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        try:
            draft = PatchFieldsSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change.")

        base = context.get("entity")
        if not base or base.get("description", "").count(draft.section) != 1:
            raise AIError(422, "The requested section could not be uniquely matched. Specify the section to update.")

        updated_description = base["description"].replace(draft.section, draft.replacement_section, 1)
        
        try:
            EntityFieldsSchema(
                name=base.get("name", ""),
                entity_type=base.get("entity_type", ""),
                tags=base.get("tags", []),
                description=updated_description
            )
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change that exceeds size limits.")

        return {
            "function": self.name,
            "target": "entity",
            "operation": "patch",
            "arguments": draft.model_dump(),
            "content": draft.replacement_section,
            "base": base
        }


class UpdateEntityTool(AITool):
    @property
    def name(self) -> str:
        return "update_entity"

    @property
    def description(self) -> str:
        return "Propose changes to specified fields or the entire description of the current entity. Include only fields explicitly requested to change; use patch for one section. Returns a proposal for user review; does not save changes."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return UpdateEntityFieldsSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        try:
            draft = UpdateEntityFieldsSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid document fields.")

        base = context.get("entity")
        if not base:
            raise AIError(422, "Open the document you want to update first.")
            
        dump = draft.model_dump(exclude_unset=True, exclude_none=True)
        if not dump:
            raise AIError(502, "AI returned invalid document fields.")

        labels = {"name": "Name", "entity_type": "Entity type", "tags": "Tags", "description": "Description"}
        content = "\n\n".join(
            f"**{labels[key]}:**\n" + (", ".join(val) if isinstance(val, list) else val)
            for key, val in dump.items()
        )

        return {
            "function": self.name,
            "target": "entity",
            "operation": "update",
            "arguments": dump,
            "content": content,
            "base": base
        }
