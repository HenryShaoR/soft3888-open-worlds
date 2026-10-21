import type { ApiEntityRelation } from "../Components/World/entityConstants";

export type AITarget = "world" | "entity";
export type ApplyMode = "accept";
export interface AIDocument {
  id?: string;
  title?: string;
  genre?: string;
  name?: string;
  entity_type?: string;
  tags: string[];
  description: string;
}
export interface AIContext {
  page?: string;
  world?: AIDocument;
  entity?: AIDocument;
  relation?: AIRelationContext;
}

export const WORLD_REQUIRED_MESSAGE = "You need to create a world first.";

/** Fast feedback for explicit creation requests; the server also guards the tool. */
export function getAIPromptError(prompt: string, context: AIContext): string | null {
  if (context.page?.replace(/\/$/, "") !== "/home") return null;
  if (/^\s*(?:how\b|what\b|why\b|explain\b|tell me\b)/i.test(prompt) ||
      /\b(?:don't|do not|never)\s+(?:create|generate|make|design|build|add|invent)\b/i.test(prompt)) return null;
  const creation = /(?:\b(?:create|generate|make|design|build|add|invent)\b|\b(?:i|we)\s+(?:want|need|would like)\b)\s+(?:(?!worlds?\b|realms?\b|settings?\b|list\b|guide\b|tutorial\b|summary\b|description\b)[\w'-]+\s+){0,6}(?:entity|entities|characters?|locations?|factions?|items?|events?|concepts?|npcs?)\b/i;
  return creation.test(prompt) ? WORLD_REQUIRED_MESSAGE : null;
}
export interface AIRelationDraft {
  key: string;
  relation_id?: number;
  other_entity_id: number | null;
  relation_type: string;
  directed: boolean;
  direction: "outgoing" | "incoming";
  color: string;
}
export interface AIWorldRelation {
  entity_1: number;
  entity_2: number;
  relation_type: string;
  directed: boolean;
  color: string;
}
export function worldRelationFromApi(relation: ApiEntityRelation): AIWorldRelation {
  return { entity_1: relation.entity_1, entity_2: relation.entity_2,
    relation_type: relation.relation_type, directed: relation.directed,
    color: `#${relation.color.toString(16).padStart(6, "0")}` };
}
export interface AIRelationContext {
  world_id: string;
  entity_id?: string;
  entities: { id: number; name: string; entity_type: string }[];
  relations: AIRelationDraft[];
  world_relations?: AIWorldRelation[];
}
export function relationDraftFromApi(relation: ApiEntityRelation, entityId: string): AIRelationDraft {
  const outgoing = relation.entity_1 === Number(entityId);
  return { key: `existing-${relation.relation_id}`, relation_id: relation.relation_id,
    other_entity_id: outgoing ? relation.entity_2 : relation.entity_1,
    relation_type: relation.relation_type, directed: relation.directed,
    direction: outgoing ? "outgoing" : "incoming", color: `#${relation.color.toString(16).padStart(6, "0")}` };
}
export interface AIBatchMetadata {
  batch_id?: string;
  batch_index?: number;
  batch_count?: number;
}
export interface AIRelationProposal extends AIBatchMetadata {
  function: "relation_creation" | "relation_update";
  target: "relation";
  operation: "create" | "update";
  arguments: { other_entity_id?: number; relation_key?: string; relation_type?: string;
    directed?: boolean; direction?: "outgoing" | "incoming"; color?: string };
  content: string;
  base: { world_id: string; entity_id?: string; relation: AIRelationDraft | null };
}
export interface AIDocumentProposal extends AIBatchMetadata {
  function: string;
  target: AITarget;
  operation: "create" | "patch" | "update";
  arguments: Record<string, string | string[]>;
  content: string;
  base: AIDocument | null;
  relationships?: AIRelationProposal[];
}
export type AIProposal = AIDocumentProposal | AIRelationProposal;
export interface PendingAIChange { proposal: AIProposal; mode: ApplyMode }

const FUNCTIONS: Record<string, { target: AITarget; operation: AIProposal["operation"] }> = {
  create_world: { target: "world", operation: "create" },
  patch_world: { target: "world", operation: "patch" },
  update_world: { target: "world", operation: "update" },
  create_entity: { target: "entity", operation: "create" },
  patch_entity: { target: "entity", operation: "patch" },
  update_entity: { target: "entity", operation: "update" },
};

export function parseProposal(value: unknown): AIProposal {
  if (!value || typeof value !== "object") throw new Error("Invalid AI change.");
  if ((value as AIProposal).target === "relation") return parseRelationProposal(value as AIRelationProposal);
  const proposal = value as AIDocumentProposal;
  const spec = Object.hasOwn(FUNCTIONS, proposal.function) ? FUNCTIONS[proposal.function] : undefined;
  if (!spec || proposal.target !== spec.target || proposal.operation !== spec.operation ||
      typeof proposal.content !== "string" || !proposal.content.trim() ||
      !proposal.arguments || typeof proposal.arguments !== "object" || Array.isArray(proposal.arguments)) {
    throw new Error("Invalid AI change.");
  }
  const fields = spec.operation === "patch" ? ["section", "replacement_section"]
    : spec.target === "world" ? ["title", "genre", "tags", "description"]
      : ["name", "entity_type", "tags", "description"];
  const args = proposal.arguments;
  if (!Object.keys(args).length || Object.keys(args).some((key) => !fields.includes(key)) ||
      (spec.operation !== "update" && fields.some((key) => !(key in args))) ||
      Object.entries(args).some(([key, value]) => key === "tags"
        ? !Array.isArray(value) || !value.every((tag) => typeof tag === "string")
        : typeof value !== "string") ||
      (spec.operation === "patch" && !(args.section as string).trim())) {
    throw new Error("Invalid AI change fields.");
  }
  if (proposal.base !== null && (!proposal.base || typeof proposal.base.description !== "string" || !Array.isArray(proposal.base.tags))) {
    throw new Error("Invalid AI change context.");
  }
  if (proposal.relationships !== undefined) {
    if (proposal.function !== "create_entity" || !Array.isArray(proposal.relationships) || proposal.relationships.length > 50) {
      throw new Error("Invalid AI entity relationships.");
    }
    for (const child of proposal.relationships) {
      const parsed = parseProposal(child);
      if (parsed.target !== "relation" || parsed.function !== "relation_creation" || parsed.base.entity_id !== undefined) {
        throw new Error("Invalid AI entity relationships.");
      }
    }
  }
  return proposal;
}

/** Pure draft transformation. Saving remains the responsibility of the form. */
export function applyProposal(current: AIDocument, proposal: AIProposal, mode: ApplyMode): AIDocument {
  parseProposal(proposal);
  if (proposal.target === "relation") throw new Error("Open the entity relationship editor to apply this change.");
  if (mode !== "accept") throw new Error("Invalid change action.");
  if (proposal.base?.id !== current.id && (proposal.base?.id || current.id)) {
    throw new Error("This change belongs to another document. Request a new change here.");
  }
  const next: AIDocument = { ...current, tags: [...current.tags] };
  if (proposal.operation === "patch") {
    const section = proposal.arguments.section as string;
    const replacement = proposal.arguments.replacement_section as string;
    const start = current.description.indexOf(section);
    if (start < 0 || current.description.indexOf(section, start + section.length) >= 0) {
      throw new Error("This section has changed or is ambiguous. Ask the AI for a fresh change.");
    }
    const updated = replacement;
    next.description = current.description.slice(0, start) + updated + current.description.slice(start + section.length);
  } else {
    const fields = proposal.arguments as Partial<AIDocument>;
    // A delayed response must not silently overwrite edits made after sending.
    for (const key of Object.keys(fields) as (keyof AIDocument)[]) {
      if (proposal.base && JSON.stringify(current[key]) !== JSON.stringify(proposal.base[key])) {
        throw new Error("The draft has changed since this proposal. Request a fresh change.");
      }
    }
    Object.assign(next, fields);
  }
  const descriptionLimit = proposal.target === "entity" ? 4000 : 200000;
  if (next.description.length > descriptionLimit || next.tags.length > 50 ||
      (next.title?.length ?? 0) > 80 || (next.name?.length ?? 0) > 120 || (next.entity_type?.length ?? 0) > 40) {
    throw new Error("This change exceeds the form's field limits. Ask for a shorter change.");
  }
  return next;
}

function validRelationFields(fields: Pick<AIRelationProposal["arguments"], "relation_type" | "directed" | "color">, legacy = false): boolean {
  return (fields.relation_type === undefined || (typeof fields.relation_type === "string" && (legacy
    ? Boolean(fields.relation_type.trim()) && fields.relation_type.length <= 80 && !/[\r\n]/.test(fields.relation_type)
    : /^[\p{L}]{1,5}$/u.test(fields.relation_type)))) &&
    (fields.directed === undefined || typeof fields.directed === "boolean") &&
    (fields.color === undefined || (typeof fields.color === "string" && /^#[0-9a-f]{6}$/i.test(fields.color)));
}

function parseRelationProposal(proposal: AIRelationProposal): AIRelationProposal {
  const create = proposal.function === "relation_creation";
  const args = proposal.arguments;
  if ((!create && proposal.function !== "relation_update") || proposal.operation !== (create ? "create" : "update") ||
      typeof proposal.content !== "string" || !proposal.content.trim() ||
      !proposal.base || typeof proposal.base.world_id !== "string" || !proposal.base.world_id ||
      (proposal.base.entity_id !== undefined && typeof proposal.base.entity_id !== "string") ||
      !args || typeof args !== "object" || Array.isArray(args) || !validRelationFields(args)) {
    throw new Error("Invalid AI relationship change.");
  }
  const allowed = create ? ["other_entity_id", "relation_type", "directed", "direction", "color"]
    : ["relation_key", "relation_type", "directed", "color"];
  if (Object.keys(args).some((key) => !allowed.includes(key)) || (create
    ? !Number.isSafeInteger(args.other_entity_id) || (args.other_entity_id ?? 0) <= 0 || !args.relation_type ||
      typeof args.directed !== "boolean" || !args.color || !["outgoing", "incoming"].includes(args.direction ?? "") || proposal.base.relation !== null
    : typeof args.relation_key !== "string" || !args.relation_key || Object.keys(args).length < 2 ||
      !proposal.base.relation || proposal.base.relation.key !== args.relation_key)) {
    throw new Error("Invalid AI relationship fields.");
  }
  return proposal;
}

/** Build the REST request using the proposal owner, including world-wide batches. */
export function relationCreationPayload(proposal: AIRelationProposal, worldId: string) {
  parseRelationProposal(proposal);
  const owner = Number(proposal.base.entity_id);
  if (proposal.operation !== "create" || proposal.base.world_id !== worldId ||
      !Number.isSafeInteger(owner) || owner <= 0 || owner === proposal.arguments.other_entity_id) {
    throw new Error("This relationship needs two saved entities in the current world.");
  }
  const args = proposal.arguments;
  return {
    entity_1: args.direction === "incoming" ? args.other_entity_id : owner,
    entity_2: args.direction === "incoming" ? owner : args.other_entity_id,
    relation_type: args.relation_type, directed: args.directed,
    color: Number.parseInt(args.color!.slice(1), 16),
  };
}

/** Apply an AI relationship change to the editor draft. */
export function applyRelationProposal(current: AIRelationContext, proposal: AIRelationProposal, mode: ApplyMode): AIRelationDraft[] {
  parseRelationProposal(proposal);
  if (mode !== "accept") throw new Error("Invalid change action.");
  if (current.world_id !== proposal.base.world_id || current.entity_id !== proposal.base.entity_id) {
    throw new Error("This relationship change belongs to another entity or world.");
  }
  const args = proposal.arguments;
  const existing = proposal.operation === "update" ? current.relations.find((item) => item.key === args.relation_key) : undefined;
  if (proposal.operation === "update" && (!existing || !proposal.base.relation ||
      (["relation_id", "other_entity_id", "relation_type", "directed", "direction", "color"] as const)
        .some((key) => existing[key] !== proposal.base.relation?.[key]))) {
    throw new Error("This relationship has changed or was removed. Ask for a fresh change.");
  }
  const next: AIRelationDraft = existing ? {
    ...existing,
    ...(args.relation_type !== undefined ? { relation_type: args.relation_type } : {}),
    ...(args.directed !== undefined ? { directed: args.directed } : {}),
    ...(args.color !== undefined ? { color: args.color } : {}),
  } : {
    key: "", other_entity_id: args.other_entity_id!, relation_type: args.relation_type!,
    directed: args.directed!, direction: args.direction!, color: args.color!,
  };
  if (!validRelationFields(next, Boolean(existing)) || !current.entities.some((item) => item.id === next.other_entity_id) || String(next.other_entity_id) === current.entity_id) {
    throw new Error("Choose another existing entity in this world.");
  }
  if (existing) return current.relations.map((item) => item.key === existing.key ? next : { ...item });
  if (current.relations.length >= 50) throw new Error("An entity can have at most 50 relationships.");
  if (current.relations.some((item) => item.other_entity_id === next.other_entity_id && item.relation_type === next.relation_type &&
      item.color.toLowerCase() === next.color.toLowerCase() &&
      item.directed === next.directed && (!next.directed || item.direction === next.direction))) {
    throw new Error("This relationship already exists. Update it instead.");
  }
  delete next.relation_id;
  next.key = crypto.randomUUID();
  return [...current.relations.map((item) => ({ ...item })), next];
}

/** Prepare a whole editor batch before notifying the form, so later failures are atomic. */
export function applyRelationProposals(current: AIRelationContext, proposals: AIRelationProposal[], mode: ApplyMode): AIRelationDraft[] {
  let relations = current.relations;
  for (const proposal of proposals) {
    relations = applyRelationProposal({ ...current, relations }, proposal, mode);
  }
  return relations;
}

/** Validate the entire entity/relationship bundle before changing either form state. */
export function applyEditorProposal(current: AIDocument, proposal: AIProposal, mode: ApplyMode, relation?: AIRelationContext): { document: AIDocument; relations?: AIRelationDraft[] } {
  const document = applyProposal(current, proposal, mode);
  if (proposal.target === "relation" || !proposal.relationships?.length) return { document };
  if (!relation) throw new Error("Wait for relationship choices to load before applying this entity.");
  let relations = relation.relations;
  for (const child of proposal.relationships) {
    relations = applyRelationProposal({ ...relation, relations }, child, mode);
  }
  return { document, relations };
}
