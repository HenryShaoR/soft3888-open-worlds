"""World creation, section patches, and field updates."""

from .base import DocumentTool, PatchDocumentTool
from ..schemas import UpdateWorldFields, WorldDescription, WorldFields


class WorldTool(DocumentTool):
    target = "world"
    labels = {"title": "Title", "genre": "Genre", "tags": "Tags", "description": "Description"}
    system_prompt_guidance = """Use context.world.description as the full current World Lore & Codex.
Preserve title, genre and tags unless requested otherwise; create appropriate values
for a new draft. Follow its current Markdown structure when expanding the description.
World titles must be 3–80 characters."""


class CreateWorldTool(WorldTool):
    name = "create_world"
    operation = "create"
    arguments_model = WorldFields
    description = "Propose a complete new world draft for review, with title, genre, tags and Markdown description. Does not save changes."


class PatchWorldTool(PatchDocumentTool, WorldTool):
    name = "patch_world"
    description_type = WorldDescription
    description = "Replace exactly one section of the current world's description. Copy section verbatim; return only the updated section as replacement_section."
    system_prompt_guidance = PatchDocumentTool.system_prompt_guidance + "\nFor patch_world, do not repeat the world introduction, metadata or existing setting outside the requested section."


class UpdateWorldTool(WorldTool):
    name = "update_world"
    operation = "update"
    arguments_model = UpdateWorldFields
    description = "Propose changes to specified fields or the entire world description. Include only requested fields; use patch_world for one section."
