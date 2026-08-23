import { useState, type ReactNode } from "react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import { BookOpen, Compass, Shield, Sparkles, Cpu, PlusCircle } from "lucide-react";
import { MarkdownPreview } from "./MarkdownPreview";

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
    icon: <Compass className="h-4 w-4 text-[#8d74ff]" />,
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
    icon: <Shield className="h-4 w-4 text-[#54d8e4]" />,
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
- **Stance**: Hostile towards Council tithes; open to mercenary pacts.

## Relations Matrix
| Faction | Council | Syndicate | Wanderers |
| :--- | :--- | :--- | :--- |
| **Council** | Allied (Self) | Hostile | Neutral |
| **Syndicate** | Hostile | Allied (Self) | Sympathetic |
| **Wanderers** | Neutral | Sympathetic | Allied (Self) |
`,
  },
  {
    id: "magic-cosmology",
    name: "Magic, Tech & Metaphysics",
    category: "Systems & Rules",
    icon: <Sparkles className="h-4 w-4 text-[#f59e0b]" />,
    description: "Define the fundamental rules of magic, energy sources, cosmic deities, or advanced science.",
    content: `# The Arcane & Technological System

## Fundamental Laws
How does the supernatural or advanced technology function in this universe?
1. **The Law of Equivalent Resonance**: Power requires an anchor or cost.
2. **The Limit of Human Will**: Overchanneling causes mental or physical strain.

## Energy Sources & Artifacts
- **Aether Crystals**: Naturally occurring minerals capable of storing radiant energy.
- **Null-Forged Relics**: Ancient machines that silence all nearby supernatural effects.

## The Pantheon & Higher Powers
- **The Weaver of Stars**: Entity representing entropy, destiny, and gravity.
- **The Deep Architect**: Ancient artificial intelligence revered as a god of forge and construct.
`,
  },
  {
    id: "cyber-scifi",
    name: "Cyberpunk / Sci-Fi Universe",
    category: "Sci-Fi & Cyberpunk",
    icon: <Cpu className="h-4 w-4 text-[#10b981]" />,
    description: "Megacorporations, cybernetic augmentation tiers, planetary colonies, and digital frontiers.",
    content: `# System Dossier: The Neon Grid

## Planetary Setting
- **Primary Sprawl**: Sector 09, a multi-tier vertical megacity spanning 400 levels.
- **Atmospheric Index**: Filter mask mandatory below Tier 150.

## Megacorps & Hegemonies
- **Apex Neuro-Dynamics**: Monopoly over sensory implants and neural wetware.
- **Helios Orbital Logistics**: Controls sky docks, low-orbit solar arrays, and fuel refineries.

## Tech & Augmentations
- **Sub-Dermal Comms**: Direct brain-computer neural interface.
- **Thermal Camouflage**: Military-grade optical refraction cloak.

## Known Flashpoints
- The Datavault Breach of 2088.
- The Worker Riots in Lower Sector 4.
`,
  },
];

export interface TemplateSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (content: string, mode: "replace" | "append") => void;
}

export function TemplateSelectorModal({
  isOpen,
  onClose,
  onSelectTemplate,
}: TemplateSelectorModalProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<LoreTemplate>(
    LORE_TEMPLATES[0]
  );
  const [insertMode, setInsertMode] = useState<"replace" | "append">("replace");

  const handleApply = () => {
    onSelectTemplate(selectedTemplate.content, insertMode);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#8d74ff]" />
          <span>World Lore Starter Templates</span>
        </div>
      }
      description="Select a guided framework to jumpstart your realm codex."
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* Template Choice Cards (Unrestricted, flows naturally) */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-2">
            1. Select Template Framework
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {LORE_TEMPLATES.map((tmpl) => {
              const isSelected = selectedTemplate.id === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  onClick={() => setSelectedTemplate(tmpl)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all duration-200 cursor-pointer select-none ${
                    isSelected
                      ? "border-[#8d74ff] bg-[#8d74ff]/15 ring-2 ring-[#8d74ff]/40 shadow-[0_4px_16px_rgba(141,116,255,0.25)]"
                      : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] border border-white/[0.08] mt-0.5">
                      {tmpl.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <h4 className="truncate text-xs font-bold text-white">
                          {tmpl.name}
                        </h4>
                        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#8b8f9e]">
                          {tmpl.category}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[11px] text-[#8c91a0] leading-snug">
                        {tmpl.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Formatted Markdown Preview */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#8d74ff]" />
              <span>2. Rendered Preview ({selectedTemplate.name})</span>
            </label>

            <div className="flex items-center gap-2 text-xs">
              <label className="text-[#8c91a0] text-[11px]">Insert Mode:</label>
              <select
                value={insertMode}
                onChange={(e) =>
                  setInsertMode(e.target.value as "replace" | "append")
                }
                className="rounded-lg border border-white/[0.1] bg-[#121620] px-2.5 py-1 text-xs font-medium text-white outline-none focus:border-[#8d74ff]"
              >
                <option value="replace" className="bg-[#121620]">
                  Replace current content
                </option>
                <option value="append" className="bg-[#121620]">
                  Append to bottom
                </option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.09] bg-[#090c13] p-4 text-left shadow-inner">
            <MarkdownPreview content={selectedTemplate.content} />
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleApply}
            leftIcon={<PlusCircle className="h-4 w-4" />}
          >
            Apply Template
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default TemplateSelectorModal;
