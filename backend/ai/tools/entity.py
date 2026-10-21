"""Entity commands keep bundled relationships attached to the new draft."""

from .base import DocumentTool, PatchDocumentTool
from .relation import relationship_proposal
from ..exceptions import AIError
from ..schemas import AIContext, CreateEntitiesArguments, CreateEntityArguments, EntityDescription, FunctionCall, UpdateEntityFields


class EntityTool(DocumentTool):
    target = "entity"
    labels = {"name": "Name", "entity_type": "Entity type", "tags": "Tags", "description": "Description"}
    system_prompt_guidance = """Use context.entity.description as the current entity description,
and context.world.description as its world's full lore. Preserve name, entity_type
and tags unless asked to change them. Descriptions must fit 4000 characters and
entity types 40 characters. Follow the current description structure."""


class CreateEntityTool(EntityTool):
    name = "create_entity"
    operation = "create"
    arguments_model = CreateEntityArguments
    description = "Propose a complete new entity draft. Include relationships to existing same-world entities in relations, not separate relationship creation calls."
    argument_error = "AI returned invalid document fields or relationships."
    system_prompt_guidance = EntityTool.system_prompt_guidance + """
For create_entity, prefer to include relationships when same-world choices exist, using
context.relation.entities (and the current saved entity if available), but relationships
are optional. If no relationship is appropriate or provided, create the entity without
relationships. Bundle any relationships in relations so they are reviewed with the new
entity; do not also call relation_creation or batch_relation_creation. Labels must be at most 5 letters.
Include multiple relevant relationships when the context supports them, and honor
the user's requested number when possible. Do not stop after the first connection.
On /home, explain that the user needs to create a world first."""

    def validate_calls(self, calls: list[FunctionCall]) -> None:
        if any(call.name in {"relation_creation", "batch_relation_creation"} for call in calls):
            raise AIError(502, "Include new entity relationships inside create_entity or each create_entities entry so they can be reviewed together. Try again.")

    def check_context(self, context: AIContext) -> None:
        if context.world is None or context.world.id is None:
            raise AIError(422, "Create or save a world before creating an entity.")

    def execute(self, arguments: CreateEntityArguments, context: AIContext) -> dict:
        current = context.relation
        if current is None and arguments.relations:
            raise AIError(422, "Wait for this world's relationship choices to load, or open the entity creation form and try again.")
        proposal = self.proposal(arguments.model_dump(exclude={"relations"}), context)
        if arguments.relations:
            bundled = [relationship_proposal("relation_creation", "create", item.model_dump(), context,
                                             item.model_dump(), new_entity_name=arguments.name)
                       for item in arguments.relations]
            proposal["relationships"] = bundled
            proposal["content"] += "\n\n**Relationships:**\n\n" + "\n\n".join(item["content"] for item in bundled)
        return proposal


class CreateEntitiesTool(EntityTool):
    name = "create_entities"
    arguments_model = CreateEntitiesArguments
    description = "Propose a batch of two to twenty distinct new entities. Each entity must include its own name, entity_type, tags, and description, with optional relationships to existing same-world entities. Use this function when the user asks to create multiple entities. Each entity will be reviewed and accepted separately, or accepted together."
    argument_error = "AI returned invalid entity batch fields or duplicate entity names."
    system_prompt_guidance = CreateEntityTool.system_prompt_guidance + """
For requests to create multiple entities, call create_entities once with every
requested entity. Give every entity a distinct name and complete fields. Do not
repeat an entity in the batch. Relationships may target existing same-world
entities only; do not invent IDs or link batch entries to one another.
"""

    def check_context(self, context: AIContext) -> None:
        if context.world is None or context.world.id is None:
            raise AIError(422, "Create or save a world before creating entities.")

    def validate_calls(self, calls: list[FunctionCall]) -> None:
        CreateEntityTool().validate_calls(calls)
        if any(call.name == "create_entity" for call in calls):
            raise AIError(502, "Use one entity creation function per response; retry the request.")

    def execute(self, arguments: CreateEntitiesArguments, context: AIContext) -> list[dict]:
        import uuid

        batch_id = uuid.uuid4().hex
        create_entity = CreateEntityTool()
        count = len(arguments.entities)
        proposals = []
        for index, entity in enumerate(arguments.entities):
            proposal = create_entity.execute(entity, context)
            proposal.update({"batch_id": batch_id, "batch_index": index, "batch_count": count})
            proposals.append(proposal)
        return proposals


class PatchEntityTool(PatchDocumentTool, EntityTool):
    name = "patch_entity"
    description_type = EntityDescription
    description = "Replace one section of the current entity description. Set section to its exact unique Markdown heading or an exact original passage; return only that section's replacement."


class UpdateEntityTool(EntityTool):
    name = "update_entity"
    operation = "update"
    arguments_model = UpdateEntityFields
    description = "Propose changes to specified fields or the entire entity description. Include only requested fields; use patch_entity for one section."
