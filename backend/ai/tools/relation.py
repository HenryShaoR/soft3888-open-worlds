"""Relationship commands and shared presentation for bundled entity proposals."""

from .base import AITool
from ..exceptions import AIError
from ..schemas import AIContext, RelationCreationBatchArguments, RelationUpdateArguments


def relationship_proposal(name: str, operation: str, arguments: dict, context: AIContext,
                          relation: dict, *, base: dict | None = None, new_entity_name: str | None = None) -> dict:
    current = context.relation
    choices = {item.id: item.name for item in current.entities}
    if new_entity_name and context.entity and context.entity.id:
        choices[int(context.entity.id)] = context.entity.name or "Current entity"
    other = choices.get(relation["other_entity_id"])
    if other is None:
        raise AIError(422, "Choose another existing entity in this world.")
    entity_name = new_entity_name or (context.entity.name if context.entity else "") or "Current entity"
    source, destination = (other, entity_name) if relation["direction"] == "incoming" else (entity_name, other)
    content = (f"**Relationship:**\n{source} {'→' if relation['directed'] else '↔'} {destination}"
               f"\n\n**Type:**\n{relation['relation_type']}\n\n**Color:**\n{relation['color']}")
    return {"function": name, "target": "relation", "operation": operation,
            "arguments": arguments, "content": content,
            "base": {"world_id": current.world_id,
                     **({"entity_id": current.entity_id} if current.entity_id and not new_entity_name else {}),
                     "relation": base}}


class RelationTool(AITool):
    argument_error = "AI returned invalid relationship arguments."
    system_prompt_guidance = """Use the latest context.relation choices and saved/unsaved relationships.
Never invent IDs or connect entities across worlds. New or changed relationship
labels must be one word of at most 5 letters. Preserve existing endpoints and
direction on updates. For relation_creation, put all requested relationships in its
relations array; include multiple relevant connections when asked to develop the
entity's relationships. Honor an explicit requested count when enough valid targets
exist. Do not invent targets to fill a count. For several existing relationship
updates, issue a relation_update call for each. Ask for clarification when the
relationship is ambiguous."""

    def check_context(self, context: AIContext) -> None:
        if context.entity is None:
            raise AIError(422, "Open the entity to connect first, or request a new entity with relationships.")

    def require_relationship_context(self, context: AIContext) -> None:
        if context.relation is None:
            raise AIError(422, "Invalid relationship context. Open the entity editor and try again.")


class RelationCreationTool(RelationTool):
    name = "relation_creation"
    arguments_model = RelationCreationBatchArguments
    description = "Propose one or more relationships from the current entity in a single call. Put every requested connection in relations, using existing IDs from context.relation.entities in the same world. Never invent IDs."

    def execute(self, arguments: RelationCreationBatchArguments, context: AIContext) -> dict | list[dict]:
        self.require_relationship_context(context)
        if len(context.relation.relations) + len(arguments.relations) > 50:
            raise AIError(422, "An entity can have at most 50 relationships.")
        proposals = []
        for relation in arguments.relations:
            for item in context.relation.relations:
                if (item.other_entity_id == relation.other_entity_id
                        and item.relation_type == relation.relation_type
                        and item.color.lower() == relation.color.lower()
                        and item.directed == relation.directed
                        and (not relation.directed or item.direction == relation.direction)):
                    raise AIError(422, "This relationship already exists. Ask to update it instead.")
            fields = relation.model_dump()
            proposals.append(relationship_proposal(self.name, "create", fields, context, fields))
        return proposals[0] if len(proposals) == 1 else proposals


class RelationUpdateTool(RelationTool):
    name = "relation_update"
    arguments_model = RelationUpdateArguments
    description = "Propose changes to an existing saved or unsaved relationship. Copy its key exactly and include only changed fields; preserve endpoints and direction."

    def execute(self, arguments: RelationUpdateArguments, context: AIContext) -> dict:
        self.require_relationship_context(context)
        base = next((item for item in context.relation.relations if item.key == arguments.relation_key), None)
        if base is None or base.other_entity_id is None:
            raise AIError(422, "The requested relationship is missing or incomplete. Ask for a fresh change.")
        fields = arguments.model_dump(exclude_unset=True)
        updated = {**base.model_dump(), **fields}
        if not updated["relation_type"].strip():
            raise AIError(422, "Provide a label for this incomplete relationship.")
        return relationship_proposal(self.name, "update", fields, context, updated,
                                     base=base.model_dump(exclude_unset=True))
