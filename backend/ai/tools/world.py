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
    description = "Propose a complete new world draft for review. The function call must include all four required fields: title, genre, tags, and description. Always include title (3–80 characters), even when the user did not specify one; infer a suitable title from the requested setting. Does not save changes."
    system_prompt_guidance = WorldTool.system_prompt_guidance + """
For create_world, all four fields are required in the function arguments: title,
genre, tags, and description. Never omit title. If the user did not provide a
title, infer a concise suitable title from the requested setting. Check that the
title is 3–80 characters before calling the function.
"""


class PatchWorldTool(PatchDocumentTool, WorldTool):
    name = "patch_world"
    description_type = WorldDescription
    description = "Replace one section of the current world's description. Set section to its exact unique Markdown heading or an exact original passage; return only that section's replacement."
    system_prompt_guidance = PatchDocumentTool.system_prompt_guidance + "\nFor patch_world, do not repeat the world introduction, metadata or existing setting outside the requested section."


class UpdateWorldTool(WorldTool):
    name = "update_world"
    operation = "update"
    arguments_model = UpdateWorldFields
    description = "Propose changes to specified fields or the entire world description. Include only requested fields; use patch_world for one section."
