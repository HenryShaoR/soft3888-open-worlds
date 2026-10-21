import { canEditProposal, parseProposal, relationCreationPayload, type AIContext, type AIProposal, type ApplyMode, type PendingAIChange } from "./aiChanges";
import type { VersionContext } from "./versioning";

interface AIProposalActions {
  apiUrl: string;
  context: AIContext;
  versionContext?: VersionContext | null;
  saveWorld: (url: string, request: RequestInit) => Promise<Response>;
  saveVersioned: (url: string, snapshot: VersionContext | null | undefined, request: RequestInit) => Promise<Response>;
  navigate: (path: string, options?: { state: { aiChange: PendingAIChange } }) => void;
  notifyWorldChanged: (worldId: string) => void;
  showToast: (message: string, type: "success") => void;
}

/** Accept persists creations; Edit transports a proposal to its prefilled form. */
export async function applyAIProposalAction(proposal: AIProposal, mode: ApplyMode, actions: AIProposalActions): Promise<void> {
  parseProposal(proposal);
  if ((mode !== "accept" && mode !== "edit") || (mode === "edit" && !canEditProposal(proposal))) {
    throw new Error("Invalid change action.");
  }
  const { apiUrl, context, versionContext, saveWorld, saveVersioned, navigate, notifyWorldChanged, showToast } = actions;
  const worldId = context.world?.id;

  if (mode === "accept" && proposal.target === "relation") {
    if (!worldId || worldId !== proposal.base.world_id || !proposal.base.entity_id) {
      throw new Error("Save the related entity first, then accept this relationship.");
    }
    const args = proposal.arguments;
    const isCreate = proposal.operation === "create";
    const relationId = proposal.base.relation?.relation_id;
    if (!isCreate && !relationId) throw new Error("Save this entity's relationships before accepting an update.");
    const url = isCreate ? `${apiUrl}/worlds/${worldId}/relations` : `${apiUrl}/worlds/${worldId}/relations/${relationId}`;
    const body = isCreate ? relationCreationPayload(proposal, worldId) : {
      ...(args.relation_type !== undefined ? { relation_type: args.relation_type } : {}),
      ...(args.directed !== undefined ? { directed: args.directed } : {}),
      ...(args.color !== undefined ? { color: Number.parseInt(args.color.slice(1), 16) } : {}),
    };
    const response = await saveVersioned(url, versionContext, {
      method: isCreate ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
      credentials: "include", body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || data?.detail || "Could not save this relationship.");
    notifyWorldChanged(worldId);
    if (!proposal.batch_id) showToast(isCreate ? "Relationship created." : "Relationship updated.", "success");
    return;
  }

  if (mode === "accept" && proposal.target !== "relation" && proposal.operation === "create") {
    const isWorld = proposal.target === "world";
    const payload = isWorld ? {
      name: proposal.arguments.title, genre: proposal.arguments.genre, tags: proposal.arguments.tags,
      description: proposal.arguments.description, image_url: "", is_private: false,
    } : {
      name: proposal.arguments.name, entity_type: proposal.arguments.entity_type,
      tags: proposal.arguments.tags, description: proposal.arguments.description, images: [],
      ...(proposal.relationships?.length ? { relations: proposal.relationships.map((relation) => ({
        other_entity_id: relation.arguments.other_entity_id, direction: relation.arguments.direction,
        relation_type: relation.arguments.relation_type, directed: relation.arguments.directed,
        color: Number.parseInt((relation.arguments.color ?? "#8d74ff").slice(1), 16),
      })) } : {}),
    };
    const url = isWorld ? `${apiUrl}/worlds/new` : worldId ? `${apiUrl}/worlds/${worldId}/entities` : null;
    if (!url) throw new Error("Create or open a world before accepting a new entity.");
    const request: RequestInit = {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(payload),
    };
    const response = isWorld ? await saveWorld(url, request) : await saveVersioned(url, versionContext, request);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || data?.detail || `Could not create ${isWorld ? "world" : "entity"}.`);
    if (!isWorld && worldId) notifyWorldChanged(worldId);
    if (!proposal.batch_id) {
      const count = !isWorld && proposal.relationships?.length;
      showToast(isWorld ? "World created successfully." : count
        ? `Entity and ${count} relationship${count === 1 ? "" : "s"} created successfully.`
        : "Entity created successfully.", "success");
    }
    if (isWorld && data?.world?.world_id) navigate(`/worlds/${data.world.world_id}`);
    return;
  }

  let destination: string | undefined;
  if (proposal.target === "relation") {
    if (worldId !== proposal.base.world_id) throw new Error("Open this relationship's world before editing it.");
    if (worldId && proposal.base.entity_id) destination = `/worlds/${worldId}/entities/${proposal.base.entity_id}/edit`;
  } else if (proposal.operation === "create") {
    destination = proposal.target === "world" ? "/worlds/new" : worldId ? `/worlds/${worldId}/entities/new` : undefined;
  } else if (proposal.target === "world" && worldId) {
    destination = `/worlds/${worldId}/edit`;
  } else if (worldId && context.entity?.id) {
    destination = `/worlds/${worldId}/entities/${context.entity.id}/edit`;
  }
  if (!destination) throw new Error("Open or save the relevant world or entity first, then apply this change.");
  navigate(destination, { state: { aiChange: {
    proposal: proposal.target !== "relation" && proposal.operation === "create" ? { ...proposal, base: null } : proposal,
    mode,
  } } });
}
