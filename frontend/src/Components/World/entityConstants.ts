// Mirrors ENTITY_TYPES in backend/endpoint/entities.py. The API stores and
// filters on the lowercase value; the label is only ever for display.
export const ENTITY_TYPES = [
  "character",
  "location",
  "faction",
  "item",
  "event",
  "concept",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  character: "Character",
  location: "Location",
  faction: "Faction",
  item: "Item",
  event: "Event",
  concept: "Concept",
};

export const MAX_ENTITY_IMAGES = 10;

export function entityTypeLabel(value: string): string {
  return ENTITY_TYPE_LABELS[value as EntityType] ?? value;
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
  entity_type: EntityType;
  images: ApiEntityImage[];
  created_at?: string;
  updated_at?: string;
}
