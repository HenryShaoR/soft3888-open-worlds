"""Explicit composition root: add new commands here, without editing providers."""

from .base import AITool
from .entity import CreateEntitiesTool, CreateEntityTool, PatchEntityTool, UpdateEntityTool
from .relation import RelationCreationTool, RelationUpdateTool
from .world import CreateWorldTool, PatchWorldTool, UpdateWorldTool


def default_tools() -> list[AITool]:
    return [CreateWorldTool(), PatchWorldTool(), UpdateWorldTool(),
            CreateEntityTool(), CreateEntitiesTool(), PatchEntityTool(), UpdateEntityTool(),
            RelationCreationTool(), RelationUpdateTool()]
