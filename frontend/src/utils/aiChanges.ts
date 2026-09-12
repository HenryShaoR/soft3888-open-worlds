export type AITarget = "world" | "entity";
export type ApplyMode = "accept" | "append";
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
}
export interface AIProposal {
  function: string;
  target: AITarget;
  operation: "create" | "patch" | "update";
  arguments: Record<string, string | string[]>;
  content: string;
  base: AIDocument | null;
}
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
  const proposal = value as AIProposal;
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
  return proposal;
}

function appendText(original: string, addition: string): string {
  if (!addition.trim()) return original;
  return original.trim() ? `${original.replace(/\s+$/, "")}\n\n${addition}` : addition;
}

/** Pure draft transformation. Saving remains the responsibility of the form. */
export function applyProposal(current: AIDocument, proposal: AIProposal, mode: ApplyMode): AIDocument {
  parseProposal(proposal);
  if (mode !== "accept" && mode !== "append") throw new Error("Invalid change action.");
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
    const updated = mode === "accept" ? replacement : appendText(section, replacement);
    next.description = current.description.slice(0, start) + updated + current.description.slice(start + section.length);
  } else {
    const fields = proposal.arguments as Partial<AIDocument>;
    if (mode === "accept") {
      // A delayed response must not silently overwrite edits made after sending.
      for (const key of Object.keys(fields) as (keyof AIDocument)[]) {
        if (proposal.base && JSON.stringify(current[key]) !== JSON.stringify(proposal.base[key])) {
          throw new Error("The draft has changed since this proposal. Request a fresh change or append it.");
        }
      }
      Object.assign(next, fields);
    } else {
      if (fields.description !== undefined) next.description = appendText(current.description, fields.description);
      if (fields.tags) next.tags = [...new Set([...current.tags, ...fields.tags])];
      for (const key of ["title", "genre", "name", "entity_type"] as const) {
        if (!current[key]?.trim() && fields[key] !== undefined) next[key] = fields[key];
      }
    }
  }
  const descriptionLimit = proposal.target === "entity" ? 4000 : 200000;
  if (next.description.length > descriptionLimit || next.tags.length > 50 ||
      (next.title?.length ?? 0) > 80 || (next.name?.length ?? 0) > 120 || (next.entity_type?.length ?? 0) > 40) {
    throw new Error("This change exceeds the form's field limits. Ask for a shorter change.");
  }
  return next;
}
