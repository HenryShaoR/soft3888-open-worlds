// Mirrors ENTITY_TYPES in backend/endpoint/entities.py. These are the types the
// picker offers; a world can define its own beyond them. The API stores and
// filters on the folded value, and the label is only ever for display.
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

// Matches normalise_entity_type in the backend, so what the picker highlights
// as already-selected is what the API will store.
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

// Graph glyphs. The six colours were validated as a categorical palette against
// the graph surface (#0b0e15) on the all-pairs pairlist, where any two nodes can
// sit side by side. Worst-case CVD separation lands in the 6-8 floor band, which
// is only legal alongside a second, non-colour channel - hence the per-type shape
// and the name printed under every node. Custom types share one neutral glyph
// rather than being handed a generated hue.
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

// The six type defaults, offered as swatches so the common choice stays one
// click away. They were validated together as a categorical palette; a custom
// colour is free to leave that set, which is why shape carries type identity
// independently of colour.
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

// An entity may override either half of its type's look, so an unset field is
// resolved against the type rather than against a fixed fallback: rename the
// type later and anything left unset follows it.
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
