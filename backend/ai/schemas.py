from pydantic import BaseModel, Field
from typing import Optional, Dict, Any


class WorldFieldsSchema(BaseModel):
    title: str = Field(..., min_length=3, max_length=80, description="World title / realm name, 3–80 characters.")
    genre: str = Field(..., max_length=500, description="World genre / theme.")
    tags: list[str] = Field(..., max_length=50, description="List of tags.")
    description: str = Field(..., max_length=200000, description="Complete World Lore & Codex in Markdown.")


class PatchFieldsSchema(BaseModel):
    section: str = Field(..., min_length=1, max_length=200000, description="Exact original Markdown section copied verbatim from the current description, including its heading and content. Must occur exactly once.")
    replacement_section: str = Field(..., min_length=1, max_length=200000, description="Complete replacement Markdown for that section only, including the same heading unless explicitly asked to rename it.")


class RelationCreationParametersSchema(BaseModel):
    other_entity_id: int = Field(..., description="ID of an existing same-world entity in context.relation.entities (or the current saved entity when creating a NEW entity).")
    direction: str = Field(default="outgoing", pattern="^(outgoing|incoming)$", description="Direction relative to the entity being created/edited. Defaults to outgoing.")
    relation_type: str = Field(..., min_length=1, max_length=5, pattern="^[A-Za-z]+$", description="Relationship label: one word of at most 5 letters, e.g. ally, rival, owns, rules. No spaces or punctuation.")
    directed: bool = Field(default=False, description="True for a directional relationship, false for mutual.")
    color: str = Field(default="#8d74ff", pattern="^#[0-9a-fA-F]{6}$", description="Graph color as #RRGGBB; preserve unless asked to change.")


class RelationUpdateParametersSchema(BaseModel):
    relation_key: str = Field(..., description="Exact key of the current saved or unsaved relationship to update.")
    relation_type: Optional[str] = Field(None, min_length=1, max_length=5, pattern="^[A-Za-z]+$", description="Relationship label: one word of at most 5 letters, e.g. ally, rival, owns, rules. No spaces or punctuation.")
    directed: Optional[bool] = Field(None, description="True for a directional relationship, false for mutual.")
    color: Optional[str] = Field(None, pattern="^#[0-9a-fA-F]{6}$", description="Graph color as #RRGGBB; preserve unless asked to change.")


class EntityFieldsSchema(BaseModel):
    name: str = Field(..., min_length=1, max_length=120, description="Entity name, at most 120 characters.")
    entity_type: str = Field(..., min_length=1, max_length=40, description="Entity type, e.g. character, location, faction, item, event, concept.")
    tags: list[str] = Field(..., max_length=50, description="List of tags.")
    description: str = Field(..., max_length=4000, description="Entity description in Markdown, at most 4000 characters.")


class CreateEntitySchema(EntityFieldsSchema):
    relations: list[RelationCreationParametersSchema] = Field(..., max_length=50, description="Relationships from the NEW entity to existing same-world entities. Include at least one when entity choices exist; use [] only for an empty world or unavailable world context. These are reviewed and saved with the new entity.")


# Optional schemas for updates (where fields are not required)
class UpdateWorldFieldsSchema(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=80, description="World title / realm name, 3–80 characters.")
    genre: Optional[str] = Field(None, max_length=500, description="World genre / theme.")
    tags: Optional[list[str]] = Field(None, max_length=50, description="List of tags.")
    description: Optional[str] = Field(None, max_length=200000, description="Complete World Lore & Codex in Markdown.")


class UpdateEntityFieldsSchema(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120, description="Entity name, at most 120 characters.")
    entity_type: Optional[str] = Field(None, min_length=1, max_length=40, description="Entity type, e.g. character, location, faction, item, event, concept.")
    tags: Optional[list[str]] = Field(None, max_length=50, description="List of tags.")
    description: Optional[str] = Field(None, max_length=4000, description="Entity description in Markdown, at most 4000 characters.")


class ChatRequestSchema(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=6000)
    context: Dict[str, Any]
    history: list[Dict[str, str]] = Field(default_factory=list, max_length=12)
