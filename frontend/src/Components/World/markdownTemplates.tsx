import { type ReactNode } from "react";
import { Compass, Shield, Sparkles, Cpu } from "lucide-react";

export interface LoreTemplate {
  id: string;
  name: string;
  category: string;
  icon: ReactNode;
  description: string;
  content: string;
}

export const LORE_TEMPLATES: LoreTemplate[] = [
  {
    id: "world-atlas",
    name: "Comprehensive World Atlas",
    category: "General Lore",
    icon: <Compass className="h-4 w-4 text-brand-primary" />,
    description: "A complete framework for geography, climate, major civilizations, and historical eras.",
    content: `# World Atlas & Foundations

## Overview & Concept
Briefly introduce the essence of this world. What makes this setting unique? What is the central tone or aesthetic?

## Geography & Major Continents
- **The Core Lands**: Describe the fertile heartlands and major settlements.
- **The Outer Wilds**: Uncharted territories, hazardous wilderness, or ancient frontiers.
- **Climate & Celestial Cycles**: Seasons, twin moons, orbital anomalies, or elemental storms.

## Major Civilizations & Cultures
1. **The Prime Concord**: Governing authority, societal structure, and values.
2. **The Nomad Clans**: Independent wanderers, traders, or survivalists.

## Historical Eras & Turning Points
- **The Dawn Age**: The mythic origin or founding event.
- **The Great Cataclysm**: The crisis or war that reshaped the map.
- **The Present Era**: Current geopolitical tensions and emerging conflicts.
`,
  },
  {
    id: "factions-politics",
    name: "Factions, Guilds & Power Dynamics",
    category: "Politics & Society",
    icon: <Shield className="h-4 w-4 text-cyan-400" />,
    description: "Detailed structure for competing factions, secret societies, agendas, and alliances.",
    content: `# Factions & Balance of Power

## Dominant Factions
### The High Council
- **Ideology**: Order through arcane supremacy and strict lineage.
- **Key Figures**: Grand Chancellor Vael, Commander Lyra.
- **Territory**: The Obsidian Citadel and surrounding trade routes.
- **Resources**: Arcane crystals, standing legion of sentinel golems.

### The Undercity Syndicate
- **Ideology**: Free trade, information brokering, and underground rebellion.
- **Operations**: Smuggling conduits, encrypted communication relays.
- **Notable Rivals**: The City Watch and Arcane Inquisitors.

## Minor Guilds & Orders
- **The Silent Cartographers**: Mapmakers who guard coordinates to ancient rifts.
- **The Ironwrights**: Master artisans controlling locomotive and weapon production.

## Diplomatic Tensions & Cold Wars
Outline active disputes, embargoes, and proxy skirmishes between the factions.
`,
  },
  {
    id: "magic-cosmology",
    name: "Magic System, Aether & Cosmology",
    category: "Magic & Tech",
    icon: <Sparkles className="h-4 w-4 text-amber-400" />,
    description: "Rigid or soft magic rules, costs, sources, limitations, and cosmic deities.",
    content: `# Magic System & Cosmology

## Source of Arcane Power
What fuels supernatural phenomena? (e.g. Ley lines, cosmic radiation, spiritual communion, planar rifts)

## The Tenets & Limitations
1. **The Law of Equivalent Return**: Magic cannot create matter without equal energetic sacrifice.
2. **The Strain**: Overchanneling causes physical corruption or neural crystallization.
3. **Null Zones**: Areas where ambient magic collapses into inert vacuum.

## Spellcasting Disciplines
- **Chronomancy**: Manipulation of local temporal speed and causality.
- **Aetherforging**: Manifesting solid hard-light structures and weaponry.
- **Bio-Alchemy**: Accelerated cellular regeneration and beast transmutation.

## Cosmic Pantheon & Entities
- **The Celestial Wardens**: Distant progenitor gods who slumber beyond the veil.
- **The Void Horrors**: Extradimensional predators attracted to high concentrations of magical discharge.
`,
  },
  {
    id: "scifi-tech",
    name: "Sci-Fi Codex & Tech Tiers",
    category: "Magic & Tech",
    icon: <Cpu className="h-4 w-4 text-emerald-400" />,
    description: "Classification of propulsion drives, synthetic intelligences, mega-structures, and planetary colonies.",
    content: `# Technological Codex & Infrastructure

## Classification Level & Technological Tier
- **Current Kardashev Scale Tier**: Type I.4
- **Primary Energy Matrix**: Orbital Dyson Swarm Collectors & Dark Matter Synthesis

## Interstellar Transit & FTL
- **Alcubierre Distortion Gates**: Fixed transit rings connecting star systems.
- **Jump Sickness**: Neurological side-effects of traversing non-Euclidean sub-space.

## Artificial Intelligence & Synths
- **Class IV Sentients**: Autonomous synthetic citizens with full legal autonomy.
- **The Shard Protocols**: Safety constraints preventing uncontrolled recursive self-improvement.

## Megastructures & Planetary Habitation
- **The Orbital Ring of Aethel**: Circumferential city housing over 40 million residents.
- **Atmospheric Scrubbers**: Terraforming towers restoring desolate frontier worlds.
`,
  },
];
