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
