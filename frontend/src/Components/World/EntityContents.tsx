import type { RefObject } from "react";
import { List } from "lucide-react";

interface EntityContentsProps {
  description: string;
  articleRef: RefObject<HTMLDivElement | null>;
}

export function EntityContents({ description, articleRef }: EntityContentsProps) {
  const headings = description.split("\n")
    .map((line) => line.trim().match(/^(#{1,3}) (.+)$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => ({
      level: match[1].length,
      label: match[2].replace(/\*\*|`|\*/g, ""),
    }));

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <aside className="min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <div className="border-l border-white/[0.1] pl-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
          <List className="h-3.5 w-3.5 text-brand-primary" /> Contents
        </div>
        <nav className="space-y-0.5 text-xs" aria-label="Table of contents">
          <button type="button" onClick={() => scrollToSection("wiki-description")} className="block w-full rounded-md px-2 py-1.5 text-left text-text-muted hover:bg-white/[0.05] hover:text-white">
            Description
          </button>
          {headings.map((heading, index) => (
            <button
              key={`${index}-${heading.label}`}
              type="button"
              onClick={() => articleRef.current?.querySelectorAll("h1, h2, h3")[index]?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className={`block w-full break-words rounded-md py-1.5 pr-2 text-left text-text-muted hover:bg-white/[0.05] hover:text-white ${heading.level === 1 ? "pl-2" : heading.level === 2 ? "pl-5" : "pl-8"}`}
            >
              {heading.label}
            </button>
          ))}
          <button type="button" onClick={() => scrollToSection("entity-relations")} className="block w-full rounded-md px-2 py-1.5 text-left text-text-muted hover:bg-white/[0.05] hover:text-white">
            Relations
          </button>
          <button type="button" onClick={() => scrollToSection("wiki-knowledge-graph")} className="block w-full rounded-md px-2 py-1.5 text-left text-text-muted hover:bg-white/[0.05] hover:text-white">
            Knowledge graph
          </button>
        </nav>
      </div>
    </aside>
  );
}
