export const ENTITY_TYPES = [
  "character",
  "location",
  "faction",
  "item",
  "event",
  "concept",
] as const;

export type PresetEntityType = (typeof ENTITY_TYPES)[number];

export const ENTITY_TYPE_LABELS: Record<PresetEntityType, string> = {
  character: "Character",
  location: "Location",
  faction: "Faction",
  item: "Item",
  event: "Event",
  concept: "Concept",
};

export const MAX_ENTITY_IMAGES = 10;
export const MAX_ENTITY_TYPE_LENGTH = 40;

/** Read all active entity choices from one world/version, with a shared deadline. */
export async function fetchWorldEntities(apiUrl: string, worldId: string, signal: AbortSignal, version?: string): Promise<ApiEntity[]> {
  const entities: ApiEntity[] = [];
  let snapshot = version;
  while (entities.length <= 10000) {
    const query = new URLSearchParams({ limit: "200", offset: String(entities.length) });
    if (snapshot) query.set("version", snapshot);
    const response = await fetch(`${apiUrl}/worlds/${encodeURIComponent(worldId)}/entities?${query}`, { credentials: "include", signal, cache: "no-store" });
    if (!response.ok) throw new Error("Could not load this world's entity choices.");
    const data = await response.json();
    if (!Array.isArray(data.entities)) throw new Error("Invalid entity choices.");
    snapshot ??= data.version == null ? undefined : String(data.version);
    entities.push(...data.entities);
    if (entities.length > 10000) break;
    if (data.entities.length < 200) return entities;
  }
  throw new Error("This world has too many entities to load for relationship suggestions.");
}

/** Load the complete graph for the same snapshot used by AI entity choices. */
export async function fetchWorldRelations(apiUrl: string, worldId: string, signal: AbortSignal, version?: string): Promise<ApiEntityRelation[]> {
  const query = new URLSearchParams();
  if (version) query.set("version", version);
  const response = await fetch(`${apiUrl}/worlds/${encodeURIComponent(worldId)}/relations?${query}`, {
    credentials: "include", signal, cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not load this world's relationships.");
  const data = await response.json();
  if (!Array.isArray(data.relations)) throw new Error("Invalid world relationships.");
  return data.relations;
}

export function normaliseEntityType(value: string): string {
  return value.trim().split(/\s+/).join(" ").toLowerCase();
}

export function entityTypeLabel(value: string): string {
  const preset = ENTITY_TYPE_LABELS[value as PresetEntityType];
  if (preset) return preset;

  return value.replace(/\b\w/g, (character) => character.toUpperCase());
}

export const ENTITY_TYPE_BADGE_VARIANTS: Record<string, "purple" | "cyan" | "emerald" | "amber" | "rose" | "slate"> = {
  character: "purple",
  location: "emerald",
  faction: "amber",
  item: "cyan",
  event: "rose",
  concept: "slate",
};

export function entityTypeBadgeVariant(value: string): "purple" | "cyan" | "emerald" | "amber" | "rose" | "slate" {
  const norm = normaliseEntityType(value);
  return ENTITY_TYPE_BADGE_VARIANTS[norm] || "purple";
}

export const ENTITY_GLYPH_SHAPES = [
  "circle",
  "square",
  "diamond",
  "triangle",
  "triangle-down",
  "pentagon",
  "hexagon",
  "star",
  "cross",
] as const;

export type EntityGlyphShape = (typeof ENTITY_GLYPH_SHAPES)[number];

export const ENTITY_GLYPH_SHAPE_LABELS: Record<EntityGlyphShape, string> = {
  circle: "Circle",
  square: "Square",
  diamond: "Diamond",
  triangle: "Triangle",
  "triangle-down": "Inverted triangle",
  pentagon: "Pentagon",
  hexagon: "Hexagon",
  star: "Star",
  cross: "Cross",
};

export const ENTITY_GLYPH_COLOR_PRESETS: { value: string; label: string }[] = [
  { value: "#be63df", label: "Amethyst" },
  { value: "#119381", label: "Jade" },
  { value: "#a2922c", label: "Brass" },
  { value: "#5957fe", label: "Indigo" },
  { value: "#c85642", label: "Ember" },
  { value: "#7d5694", label: "Orchid" },
  { value: "#8b93a7", label: "Slate" },
];

export function hexFromRgbInt(value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;

  const safe = Math.max(0, Math.min(0xffffff, Math.trunc(value)));
  return `#${safe.toString(16).padStart(6, "0")}`;
}

export function rgbIntFromHex(value: string): number | null {
  const parsed = Number.parseInt(value.replace("#", ""), 16);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(0xffffff, parsed)) : null;
}

export function isEntityGlyphShape(value: unknown): value is EntityGlyphShape {
  return ENTITY_GLYPH_SHAPES.includes(value as EntityGlyphShape);
}

export interface EntityTypeVisual {
  color: string;
  shape: EntityGlyphShape;
}

export const ENTITY_TYPE_VISUALS: Record<PresetEntityType, EntityTypeVisual> = {
  character: { color: "#be63df", shape: "circle" },
  location: { color: "#119381", shape: "hexagon" },
  faction: { color: "#a2922c", shape: "pentagon" },
  item: { color: "#5957fe", shape: "square" },
  event: { color: "#c85642", shape: "diamond" },
  concept: { color: "#7d5694", shape: "triangle" },
};

export const CUSTOM_ENTITY_TYPE_VISUAL: EntityTypeVisual = {
  color: "#8b93a7",
  shape: "circle",
};

export function entityTypeVisual(value: string): EntityTypeVisual {
  const preset = ENTITY_TYPE_VISUALS[normaliseEntityType(value) as PresetEntityType];
  return preset || CUSTOM_ENTITY_TYPE_VISUAL;
}

export function entityVisual(entity: {
  entity_type: string;
  glyph_shape?: string | null;
  glyph_color?: number | null;
}): EntityTypeVisual {
  const base = entityTypeVisual(entity.entity_type);

  return {
    shape: isEntityGlyphShape(entity.glyph_shape) ? entity.glyph_shape : base.shape,
    color: hexFromRgbInt(entity.glyph_color) || base.color,
  };
}

export interface ApiEntityImage {
  image_hash: string;
  image_url: string;
  s3_key?: string | null;
  caption: string | null;
  alt: string | null;
}

export interface ApiEntity {
  entity_id: number;
  name: string;
  description: string;
  tags: string[];
  entity_type: string;
  glyph_shape?: string | null;
  glyph_color?: number | null;
  images: ApiEntityImage[];
  creator_id?: number | null;
  creator_username?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ApiEntityRelation {
  relation_id: number;
  world_id: number;
  entity_1: number;
  entity_2: number;
  relation_type: string;
  directed: boolean;
  color: number;
  is_active: boolean;
  blob_version: number;
  entity_1_name?: string | null;
  entity_1_type?: string | null;
  entity_2_name?: string | null;
  entity_2_type?: string | null;
  related_entity_id?: number;
  related_entity_name?: string | null;
  related_entity_type?: string | null;
}
