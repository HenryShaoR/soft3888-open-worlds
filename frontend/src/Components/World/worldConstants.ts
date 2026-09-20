export interface PresetCover {
  id: string;
  name: string;
  genre: string;
  url: string;
}

export const PRESET_COVERS: PresetCover[] = [
  {
    id: "cosmic-nebula",
    name: "Aetheric Nebula",
    genre: "Sci-Fi",
    url: "https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "cyber-city",
    name: "Neo Neon Metropolis",
    genre: "Cyberpunk",
    url: "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "fantasy-castle",
    name: "Citadel of Storms",
    genre: "Fantasy",
    url: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "mystic-forest",
    name: "Whispering Sylva",
    genre: "High Magic",
    url: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "apocalypse-ruins",
    name: "Sunken Monolith",
    genre: "Post-Apocalyptic",
    url: "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "deep-void",
    name: "Abyssal Horizon",
    genre: "Cosmic",
    url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80",
  },
];

export const CATEGORIES = [
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Space Opera",
  "Post-Apocalyptic",
  "Steampunk",
  "Dark Fantasy",
  "Solarpunk",
  "Mystery & Noir",
  "Mythology",
  "Custom",
];

export const DEFAULT_PRESET_TAGS = [
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Space Opera",
  "Post-Apocalyptic",
  "Steampunk",
  "Dark Fantasy",
  "Solarpunk",
  "Eldritch Lore",
  "Tabletop RPG",
  "Mythology",
];

export const NAME_INSPIRATIONS = [
  "Aethelgard: The Shattered Realm",
  "Neo-Babylon Orbital Arcology",
  "The Whispering Spires of Vael",
  "Chronos Rift: Sector 404",
  "Eldermoor: The Sunken Kingdom",
  "Solaria: Citadel of Glass",
  "The Abyssal Marches",
  "Hyperion Dawn: Frontier 9",
  "Valthera: Age of Ash & Iron",
  "Obsidian Void: The Silent Fleet",
  "Sylvanna: The Living Canopy",
  "Kryptos 7: The Cybernetic Wasteland",
];

export const DEFAULT_LORE = `# World Atlas & Foundations

## Overview & Concept

Briefly introduce the essence of this world. What makes this setting unique? What is the central tone or aesthetic?

## Geography & Major Continents

* **The Core Lands**: Describe the fertile heartlands and major settlements.
* **The Outer Wilds**: Uncharted territories, hazardous wilderness, or ancient frontiers.
* **Climate & Celestial Cycles**: Seasons, twin moons, orbital anomalies, or elemental storms.

## Major Civilizations & Cultures

1. **The Prime Concord**: Governing authority, societal structure, and values.
2. **The Nomad Clans**: Independent wanderers, traders, or survivalists.

## Historical Eras & Turning Points

* **The Dawn Age**: The mythic origin or founding event.
* **The Great Cataclysm**: The crisis or war that reshaped the map.
* **The Present Era**: Current geopolitical tensions and emerging conflicts.
`;

export function isDefaultLore(description: string): boolean {
  // The visual editor inserts blank lines around headings when serializing
  // Markdown. Those spacing changes do not turn starter text into authored lore.
  const normalize = (markdown: string) => markdown
    .split(/\r?\n/)
    .filter((line) => line !== "")
    .join("\n");

  return normalize(description) === normalize(DEFAULT_LORE);
}
