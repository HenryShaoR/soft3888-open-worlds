"""Relationship commands and shared presentation for bundled entity proposals."""

from collections import Counter
from uuid import uuid4

from .base import AITool
from ..exceptions import AIError
from ..schemas import AIContext, BatchRelationCreationArguments, EntityChoice, EntityContext, FunctionCall, RelationContext, RelationCreationBatchArguments, RelationUpdateArguments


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


def relationship_identity(left: int | None, right: int | None, relation_type: str, directed: bool, color: str) -> tuple:
    endpoints = (left, right) if directed else tuple(sorted((left, right), key=lambda value: value or 0))
    return (*endpoints, relation_type, directed, color.lower())


class RelationTool(AITool):
    argument_error = "AI returned invalid relationship arguments."
    system_prompt_guidance = """Use the latest context.relation choices and saved/unsaved relationships.
Never invent IDs or connect entities across worlds. New or changed relationship
labels must be one word of at most 5 letters. Preserve existing endpoints and
direction on updates. Use relation_creation for one new relationship. For multiple
new relationships, call batch_relation_creation once with every requested connection
in its relations array. Each entry may have a different source_entity_id. On world
pages, provide source_entity_id and other_entity_id from context.relation.entities
for every entry. On entity pages, omitted source_entity_id means the current entity.
Use explicit IDs to connect other entities, such as houses to a school and houses
to one another. A world title is not an entity ID: only use a school as a target if
it exists among the entity choices. For "belongs to", use the directed label "in"
from house to school (or "owns" from school to house). Explicitly set directed=true
for these membership links. For mutual ally/rival relationships explicitly set
directed=false and emit the pair ONCE, not once from each entity's perspective.
For every mutual pair use the smaller entity ID as source_entity_id and the larger
as other_entity_id, with direction="outgoing". A-to-B rival and B-to-A rival are
the SAME mutual relationship, even if direction, color casing, or source order
changes. Do not add reciprocal entries for a mutual link. Do not mark ally/rival
directed=true merely to bypass this rule.
Before returning a batch, check the ENTIRE relations array for duplicates. Resolve
incoming/outgoing into actual endpoints for directed links. For directed=false,
ignore direction and compare the unordered endpoint pair, label and color (case
insensitive); retain one entry per relationship. Generate mutual links by iterating
unique pairs, not by listing each entity's neighbours. Never pad a requested count
with duplicate or reversed entries. Skip connections already present in
context.relation.world_relations or the current entity's context.relation.relations. Include multiple relevant connections when asked to develop
the entity's relationships. Honor an explicit requested count when enough valid
targets exist. Do not invent targets to fill a count. For several existing relationship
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
    description = "Propose a relationship from the current entity to an existing same-world entity in context.relation.entities. Use batch_relation_creation when requesting multiple new relationships. Legacy relations arrays remain supported. Never invent IDs."

    def execute(self, arguments: RelationCreationBatchArguments, context: AIContext) -> dict | list[dict]:
        proposals = self.creation_proposals(arguments, context)
        return proposals[0] if len(proposals) == 1 else proposals

    def creation_proposals(self, arguments: RelationCreationBatchArguments, context: AIContext) -> list[dict]:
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
        return proposals


class BatchRelationCreationTool(RelationTool):
    name = "batch_relation_creation"
    arguments_model = BatchRelationCreationArguments
    description = "Propose two to fifty relationships between existing entities in the same world. Set source_entity_id and other_entity_id per entry to connect any pair of entities, including from a world page without an open entity. Omit source_entity_id only for the current entity. Return unique connections only: mutual A-B and B-A are the same relationship. Each connection can be accepted separately or with Accept All. Never invent IDs."

    def check_context(self, context: AIContext) -> None:
        self.require_relationship_context(context)

    def validate_calls(self, calls: list[FunctionCall]) -> None:
        if any(call.name == "relation_creation" for call in calls) or sum(call.name == self.name for call in calls) > 1:
            raise AIError(502, "Include all new relationships in one batch_relation_creation call. Try again.")

    def execute(self, arguments: BatchRelationCreationArguments, context: AIContext) -> list[dict]:
        current = context.relation
        choices = {item.id: item for item in current.entities}
        if context.entity and context.entity.id:
            entity_id = int(context.entity.id)
            choices[entity_id] = EntityChoice(id=entity_id, name=context.entity.name, entity_type=context.entity.entity_type)
        proposals, identities = [], set()
        counts = Counter()
        existing_identities = set()
        # World pages supply the full graph; entity pages may only know their draft.
        if current.world_relations:
            for edge in current.world_relations:
                counts.update((edge.entity_1, edge.entity_2))
                existing_identities.add(relationship_identity(edge.entity_1, edge.entity_2, edge.relation_type, edge.directed, edge.color))
        else:
            current_id = int(current.entity_id) if current.entity_id else None
            for edge in current.relations:
                if edge.other_entity_id is None:
                    counts[current_id] += 1
                    continue
                left, right = (edge.other_entity_id, current_id) if edge.direction == "incoming" else (current_id, edge.other_entity_id)
                counts.update((left, right))
                existing_identities.add(relationship_identity(left, right, edge.relation_type, edge.directed, edge.color))
        for row in arguments.relations:
            source = row.source_entity_id or (int(current.entity_id) if current.entity_id else None)
            fields = row.model_dump(exclude={"source_entity_id"})
            if source is None:
                if context.entity is None:
                    raise AIError(422, "Specify source_entity_id for each relationship on a world page.")
                rebased = context
            else:
                if source not in choices or row.other_entity_id not in choices or source == row.other_entity_id:
                    raise AIError(422, "Each relationship must connect two different existing entities in this world.")
                owner = choices[source]
                rebased = context.model_copy(update={
                    "entity": EntityContext(id=str(source), name=owner.name, entity_type=owner.entity_type),
                    "relation": RelationContext(
                        world_id=current.world_id, entity_id=str(source),
                        entities=[item for key, item in choices.items() if key != source],
                        relations=current.relations if str(source) == current.entity_id else [],
                    ),
                })
            left, right = (row.other_entity_id, source) if row.direction == "incoming" else (source, row.other_entity_id)
            identity = relationship_identity(left, right, row.relation_type, row.directed, row.color)
            if identity in identities:
                raise AIError(422, "Duplicate relationship proposals in this batch.")
            identities.add(identity)
            if identity in existing_identities:
                raise AIError(422, "This relationship already exists. Ask to update it instead.")
            counts.update((source, row.other_entity_id))
            for endpoint in (source, row.other_entity_id):
                existing_count = counts[endpoint]
                if existing_count > 50:
                    raise AIError(422, "An entity can have at most 50 relationships.")
            proposals.extend(RelationCreationTool().creation_proposals(
                RelationCreationBatchArguments(relations=[fields]), rebased,
            ))
        batch_id = uuid4().hex
        for index, proposal in enumerate(proposals):
            proposal.update({"batch_id": batch_id, "batch_index": index, "batch_count": len(proposals)})
        return proposals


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
