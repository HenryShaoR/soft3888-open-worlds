"""Pydantic contracts for chat context and model-generated tool arguments."""

from typing import Annotated, ClassVar, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class AISchema(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Tags = Annotated[list[Tag], Field(max_length=50)]
WorldTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=80)]
Genre = Annotated[str, Field(max_length=500)]
WorldDescription = Annotated[str, Field(max_length=200000)]
EntityName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
EntityType = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
EntityDescription = Annotated[str, Field(max_length=4000)]
EntityId = Annotated[int, Field(gt=0, le=9007199254740991)]
DocumentId = Annotated[str, StringConstraints(pattern=r"^[1-9][0-9]*$", max_length=16)]
RelationLabel = Annotated[str, StringConstraints(min_length=1, max_length=5, pattern=r"^[A-Za-z]+$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
Direction = Literal["outgoing", "incoming"]


class WorldFields(AISchema):
    title: WorldTitle = Field(description="World title / realm name, 3–80 characters.")
    genre: Genre = Field(description="World genre / theme.")
    tags: Tags = Field(description="List of tags, each 1–100 characters.")
    description: WorldDescription = Field(description="Complete World Lore & Codex in Markdown.")


class EntityFields(AISchema):
    name: EntityName = Field(description="Entity name, at most 120 characters.")
    entity_type: EntityType = Field(description="Entity type, e.g. character, location, faction, item, event, concept.")
    tags: Tags = Field(description="List of tags, each 1–100 characters.")
    description: EntityDescription = Field(description="Entity description in Markdown, at most 4000 characters.")


class PartialUpdate(AISchema):
    """Omitted fields stay untouched; explicit nulls and empty updates are errors."""

    identifier_fields: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def require_changes(self) -> Self:
        changed = self.model_fields_set - self.identifier_fields
        
        has_null_field = False
        for name in self.model_fields_set:
            if getattr(self, name) is None:
                has_null_field = True
                break
                
        if not changed or has_null_field:
            raise ValueError("Supply at least one changed field with a non-null value.")
            
        return self


class UpdateWorldFields(PartialUpdate):
    title: WorldTitle | None = None
    genre: Genre | None = None
    tags: Tags | None = None
    description: WorldDescription | None = None


class UpdateEntityFields(PartialUpdate):
    name: EntityName | None = None
    entity_type: EntityType | None = None
    tags: Tags | None = None
    description: EntityDescription | None = None


class PatchFields(AISchema):
    section: str = Field(min_length=1, max_length=200000, description="Exact unique Markdown heading (including # markers) to replace its entire section, or an exact original passage copied from the current description. Must identify one section unambiguously.")
    replacement_section: str = Field(min_length=1, max_length=200000, description="Complete replacement Markdown for that section only, including its heading. Do not repeat other sections.")


class RelationCreationArguments(AISchema):
    other_entity_id: EntityId = Field(description="ID of an existing same-world entity from context.relation.entities. For a new entity, the current saved entity is also allowed.")
    direction: Direction = Field(default="outgoing", description="Direction relative to the entity being created/edited.")
    relation_type: RelationLabel = Field(description="One word, at most 5 letters: ally, rival, owns, rules. No spaces or punctuation.")
    directed: bool = Field(default=False, description="True for a directional relationship; false for mutual.")
    color: Color = Field(default="#8d74ff", description="Graph color as #RRGGBB; preserve unless asked to change.")

    def identity(self) -> tuple:
        eff_direction = self.direction if self.directed else None
        return (
            self.other_entity_id, 
            self.relation_type, 
            self.directed,
            eff_direction, 
            self.color.lower()
        )


class BatchRelationCreationItem(RelationCreationArguments):
    source_entity_id: EntityId | None = Field(default=None, description="ID of the source/owner entity from context.relation.entities or context.entity.id. Required on a world page; omit only to use the currently open entity. Direction is relative to this entity.")

    def identity(self) -> tuple:
        return (self.source_entity_id, *super().identity())


class BatchRelationCreationArguments(AISchema):
    relations: list[BatchRelationCreationItem] = Field(
        min_length=2, max_length=50,
        description="Two to fifty connections between existing entities in this world. Specify source_entity_id and other_entity_id for each connection, including links between entities other than the open entity. Emit each mutual pair once with the smaller ID as source; never include the reverse pair or duplicate a connection.",
    )

    @model_validator(mode="after")
    def unique_relationships(self) -> Self:
        identities = [relation.identity() for relation in self.relations]
        if len(identities) != len(set(identities)):
            raise ValueError("Duplicate relationship proposals.")
        return self


class RelationCreationBatchArguments(AISchema):
    """Legacy relation_creation accepts one relationship or a relations array."""

    relations: list[RelationCreationArguments] = Field(
        min_length=1, max_length=50,
        description="New relationships from the current entity. Use batch_relation_creation for connections between multiple entities.",
    )

    @model_validator(mode="before")
    @classmethod
    def accept_single_relationship(cls, value):
        if isinstance(value, dict) and "relations" not in value:
            return {"relations": [value]}
        return value

    @model_validator(mode="after")
    def unique_relationships(self) -> Self:
        identities = [relation.identity() for relation in self.relations]
        if len(identities) != len(set(identities)):
            raise ValueError("Duplicate relationship proposals.")
        return self


class RelationUpdateArguments(PartialUpdate):
    identifier_fields = frozenset({"relation_key"})
    relation_key: str = Field(min_length=1, max_length=200, description="Exact key of the saved or unsaved relationship to update.")
    relation_type: RelationLabel | None = None
    directed: bool | None = None
    color: Color | None = None


class CreateEntityArguments(EntityFields):
    relations: list[RelationCreationArguments] = Field(default_factory=list, max_length=50, description="Optional relationships from the NEW entity to existing same-world entities. Prefer relevant relationships when appropriate, including multiple when useful; the entity can be created without any. Reviewed together with the entity.")

    @model_validator(mode="after")
    def unique_relationships(self) -> Self:
        identities = [relation.identity() for relation in self.relations]
        if len(identities) != len(set(identities)):
            raise ValueError("Duplicate new entity relationships.")
        return self


class CreateEntitiesArguments(AISchema):
    entities: list[CreateEntityArguments] = Field(
        min_length=2,
        max_length=20,
        description="Two to twenty distinct new entities. Provide each entity's name, type, tags, Markdown description, and optional relationships to existing same-world entities.",
    )

    @model_validator(mode="after")
    def unique_entity_names(self) -> Self:
        names = [entity.name.strip().casefold() for entity in self.entities]
        if len(names) != len(set(names)):
            raise ValueError("Batch entities must have distinct names.")
        return self


# Context describes unfinished forms, so blank names and descriptions are valid.
# Do not trim it: patches and proposal bases must match the editor exactly.
class DocumentContext(AISchema):
    id: DocumentId | None = None
    tags: list[Annotated[str, Field(max_length=100)]] = Field(default_factory=list, max_length=50)
    description: WorldDescription = ""


class WorldContext(DocumentContext):
    title: str = Field(default="", max_length=80)
    genre: Genre = ""


class EntityContext(DocumentContext):
    name: str = Field(default="", max_length=120)
    entity_type: str = Field(default="", max_length=40)
    # Existing editor text may exceed creation limits; allow AI to shorten it.


class EntityChoice(AISchema):
    id: EntityId
    name: str = Field(max_length=120)
    entity_type: str = Field(max_length=40)


class RelationDraft(AISchema):
    key: str = Field(min_length=1, max_length=200)
    relation_id: EntityId | None = None
    other_entity_id: EntityId | None
    # Older saved labels and incomplete drafts remain usable as context.
    relation_type: str = Field(max_length=80)
    directed: bool
    direction: Direction
    color: Color


class WorldRelationContext(AISchema):
    entity_1: EntityId
    entity_2: EntityId
    relation_type: str = Field(max_length=80)
    directed: bool
    color: Color


class RelationContext(AISchema):
    world_id: DocumentId
    entity_id: DocumentId | None = None
    entities: list[EntityChoice]
    relations: list[RelationDraft] = Field(max_length=50)
    world_relations: list[WorldRelationContext] = Field(default_factory=list)

    @model_validator(mode="after")
    def unique_identifiers(self) -> Self:
        ids = [entity.id for entity in self.entities]
        keys = [relation.key for relation in self.relations]
        if len(ids) != len(set(ids)) or len(keys) != len(set(keys)):
            raise ValueError("Relationship choices and keys must be unique.")
        if self.entity_id and int(self.entity_id) in ids:
            raise ValueError("Relationship choices cannot include the current entity.")
        return self


class AIContext(AISchema):
    page: str = Field(default="", max_length=2000)
    world: WorldContext | None = None
    entity: EntityContext | None = None
    relation: RelationContext | None = None

    @model_validator(mode="after")
    def matching_documents(self) -> Self:
        if self.relation:
            if self.world and self.world.id and self.world.id != self.relation.world_id:
                raise ValueError("Relationship context belongs to another world.")
            entity_id = self.entity.id if self.entity else None
            if entity_id != self.relation.entity_id:
                raise ValueError("Relationship context belongs to another entity.")
        return self

    def snapshot(self) -> dict:
        return self.model_dump(exclude_unset=True)


class ChatMessage(AISchema):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=200000)


class ChatRequest(AISchema):
    prompt: Annotated[str, StringConstraints(min_length=1, max_length=6000)]
    context: AIContext
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)
    conversation_id: int | None = None

    @model_validator(mode="after")
    def nonblank_prompt(self) -> Self:
        if not self.prompt.strip():
            raise ValueError("Enter a prompt.")
        return self


class FunctionCall(AISchema):
    name: str = Field(min_length=1)
    args: dict = Field(default_factory=dict)
