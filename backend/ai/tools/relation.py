from typing import Dict, Any
from pydantic import ValidationError
from .base import AITool
from ..schemas import RelationCreationParametersSchema, RelationUpdateParametersSchema
from ..exceptions import AIError
import copy


class RelationCreationTool(AITool):
    @property
    def name(self) -> str:
        return "relation_creation"

    @property
    def description(self) -> str:
        return "Propose a new relationship from the current entity to another entity in context.relation.entities, in the same world. Never invent IDs. Returns a draft for review, not a saved relationship."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return RelationCreationParametersSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        if not context.get("entity"):
            raise AIError(422, "Open the entity to connect first, or request a new entity with relationships.")
            
        try:
            draft = RelationCreationParametersSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid relationship arguments.")
            
        current = context.get("relation")
        if not current:
            raise AIError(422, "Invalid relationship context. Open the entity editor and try again.")
            
        entities = {item["id"]: item["name"] for item in current.get("entities", [])}
        
        if draft.other_entity_id not in entities:
            raise AIError(422, "Choose another existing entity in this world.")
            
        if len(current.get("relations", [])) >= 50:
            raise AIError(422, "An entity can have at most 50 relationships.")
            
        # Check for duplicates
        for item in current.get("relations", []):
            if (item.get("other_entity_id") == draft.other_entity_id and 
                item.get("relation_type") == draft.relation_type and 
                item.get("color", "").lower() == draft.color.lower() and 
                item.get("directed") == draft.directed and 
                (not draft.directed or item.get("direction") == draft.direction)):
                raise AIError(422, "This relationship already exists. Ask to update it instead.")

        other = entities[draft.other_entity_id]
        entity_name = context["entity"].get("name", "Current entity")
        source, destination = (other, entity_name) if draft.direction == "incoming" else (entity_name, other)
        
        content = f"**Relationship:**\n{source} {'→' if draft.directed else '↔'} {destination}\n\n**Type:**\n{draft.relation_type}\n\n**Color:**\n{draft.color}"
        
        # Merge defaults
        args_dump = draft.model_dump()
        args_dump = {"directed": False, "color": "#8d74ff", "direction": "outgoing", **args_dump}
        
        return {
            "function": self.name,
            "target": "relation",
            "operation": "create",
            "arguments": args_dump,
            "content": content,
            "base": {
                "world_id": current.get("world_id"),
                **({"entity_id": current["entity_id"]} if current.get("entity_id") else {}),
                "relation": None
            }
        }


class RelationUpdateTool(AITool):
    @property
    def name(self) -> str:
        return "relation_update"

    @property
    def description(self) -> str:
        return "Propose changes to an existing relationship in context.relation.relations. Copy its key exactly. Include only changed fields; preserve both endpoints and direction. Ask for clarification if ambiguous. Returns a reviewable draft."

    @property
    def parameters_schema(self) -> Dict[str, Any]:
        return RelationUpdateParametersSchema.model_json_schema()

    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        if not context.get("entity"):
            raise AIError(422, "Open the entity to connect first, or request a new entity with relationships.")
            
        try:
            draft = RelationUpdateParametersSchema(**arguments)
        except ValidationError:
            raise AIError(502, "AI returned invalid relationship arguments.")
            
        dump = draft.model_dump(exclude_unset=True)
        if len(dump) <= 1:
            raise AIError(502, "Choose a relationship and at least one field to update.")
            
        current = context.get("relation")
        if not current:
            raise AIError(422, "Invalid relationship context. Open the entity editor and try again.")
            
        base = next((item for item in current.get("relations", []) if item.get("key") == draft.relation_key), None)
        if not base or base.get("other_entity_id") is None:
            raise AIError(422, "The requested relationship is missing or incomplete. Ask for a fresh change.")
            
        updated = {**base, **dump}
        if not updated.get("relation_type", "").strip():
            raise AIError(422, "Provide a label for this incomplete relationship.")
            
        entities = {item["id"]: item["name"] for item in current.get("entities", [])}
        if updated.get("other_entity_id") not in entities:
            raise AIError(422, "The related entity is no longer available in this world.")
            
        other = entities[updated["other_entity_id"]]
        entity_name = context["entity"].get("name", "Current entity")
        source, destination = (other, entity_name) if updated.get("direction") == "incoming" else (entity_name, other)
        
        content = f"**Relationship:**\n{source} {'→' if updated.get('directed') else '↔'} {destination}\n\n**Type:**\n{updated['relation_type']}\n\n**Color:**\n{updated['color']}"
        
        # Strip the key from arguments output to match original behavior, or pass it? original _relation_proposal dicts arguments.
        
        return {
            "function": self.name,
            "target": "relation",
            "operation": "update",
            "arguments": dump,
            "content": content,
            "base": {
                "world_id": current.get("world_id"),
                **({"entity_id": current["entity_id"]} if current.get("entity_id") else {}),
                "relation": copy.deepcopy(base)
            }
        }
