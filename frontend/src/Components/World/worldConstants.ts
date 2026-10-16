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
