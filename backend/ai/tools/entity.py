"""Entity commands keep bundled relationships attached to the new draft."""

from .base import DocumentTool, PatchDocumentTool
from .relation import relationship_proposal
from ..exceptions import AIError
from ..schemas import AIContext, CreateEntityArguments, EntityDescription, FunctionCall, UpdateEntityFields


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
    description = "Propose a complete new entity draft. Include relationships to existing same-world entities in relations, not separate relation_creation calls."
    argument_error = "AI returned invalid document fields or relationships."
    system_prompt_guidance = EntityTool.system_prompt_guidance + """
For create_entity, include relationships when same-world choices exist, using
context.relation.entities (and the current saved entity if available). Use [] when
there are no choices. Bundle them in relations so they are reviewed with the new
entity; do not also call relation_creation. Labels must be at most 5 letters.
Include multiple relevant relationships when the context supports them, and honor
the user's requested number when possible. Do not stop after the first connection.
On /home, explain that the user needs to create a world first."""

    def validate_calls(self, calls: list[FunctionCall]) -> None:
        if any(call.name == "relation_creation" for call in calls):
            raise AIError(502, "Include new entity relationships inside create_entity so they can be reviewed together. Try again.")

    def check_context(self, context: AIContext) -> None:
        if context.page.rstrip("/") == "/home":
            raise AIError(422, "You need to create a world first.")

    def execute(self, arguments: CreateEntityArguments, context: AIContext) -> dict:
        current = context.relation
        if current is None and arguments.relations:
            raise AIError(422, "Wait for this world's relationship choices to load, or open the entity creation form and try again.")
        if current and (current.entities or (context.entity and context.entity.id)) and not arguments.relations:
            raise AIError(502, "AI omitted the new entity's relationships. Try again to create the entity with relationships.")
        proposal = self.proposal(arguments.model_dump(exclude={"relations"}), context)
        if arguments.relations:
            bundled = [relationship_proposal("relation_creation", "create", item.model_dump(), context,
                                             item.model_dump(), new_entity_name=arguments.name)
                       for item in arguments.relations]
            proposal["relationships"] = bundled
            proposal["content"] += "\n\n**Relationships:**\n\n" + "\n\n".join(item["content"] for item in bundled)
        return proposal


class PatchEntityTool(PatchDocumentTool, EntityTool):
    name = "patch_entity"
    description_type = EntityDescription
    description = "Replace one section of the current entity description. Set section to its exact unique Markdown heading or an exact original passage; return only that section's replacement."


class UpdateEntityTool(EntityTool):
    name = "update_entity"
    operation = "update"
    arguments_model = UpdateEntityFields
    description = "Propose changes to specified fields or the entire entity description. Include only requested fields; use patch_entity for one section."
