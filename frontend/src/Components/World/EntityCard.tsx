import {
  Image as ImageIcon,
} from "lucide-react";
import { Badge } from "../UI/Badge";
import {
  entityTypeLabel,
  entityTypeBadgeVariant,
} from "./entityConstants";
import { EntityTypeIcon } from "./EntityTypeIcon";

export interface EntityCardProps {
  name: string;
  entityType: string;
  tags?: string[];
  description?: string;
  imageUrl?: string | null;
  imageCount?: number;
  onClick?: () => void;
  className?: string;
}

export function EntityCard({
  name,
  entityType,
  tags = [],
  description = "",
  imageUrl,
  imageCount,
  onClick,
  className = "",
}: EntityCardProps) {
  const cleanSummary = description
    ? description
        .replace(/#+\s+/g, "")
        .replace(/[*_~`]/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .trim()
    : "No codex lore written yet. Add notes or backstory...";

  const badgeVariant = entityTypeBadgeVariant(entityType);

  return (
    <article
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`group relative h-64 sm:h-72 w-full overflow-hidden rounded-2xl isolate [transform:translateZ(0)] border border-white/[0.1] bg-surface-card shadow-[0_14px_40px_rgba(0,0,0,0.32)] transition-all duration-300 hover:-translate-y-1 hover:border-brand-primary/40 hover:shadow-brand-glow/30 focus-visible:-translate-y-1 focus-visible:border-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary/30 outline-none ${
        onClick ? "cursor-pointer" : ""
      } ${className}`}
    >
      {/* Background Cover Image */}
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={name || "Entity cover"}
          className="absolute inset-0 h-full w-full rounded-2xl object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex h-full w-full rounded-2xl items-center justify-center bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-950 via-dark-850 to-surface-base">
          <div className="flex flex-col items-center gap-2 text-center text-text-muted p-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-brand-primary/60 shadow-inner">
              <EntityTypeIcon type={entityType} className="h-6 w-6" />
            </div>
            <span className="text-xs font-medium text-text-muted">
              {entityType ? entityTypeLabel(entityType) : "Codex Entry"}
            </span>
          </div>
        </div>
      )}

      {/* Top Ambient Vignette */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/20" />

      {/* Entity Type Badge (Top Left) */}
      <div className="absolute left-3.5 top-3.5 z-10">
        <Badge
          variant={badgeVariant}
          size="sm"
          icon={<EntityTypeIcon type={entityType} className="h-3 w-3" />}
          className="shadow-md backdrop-blur-md"
        >
          {entityType ? entityTypeLabel(entityType) : "Entity"}
        </Badge>
      </div>

      {/* Image Count / Media Badge (Top Right) */}
      {imageCount !== undefined && imageCount > 1 && (
        <div className="absolute right-3.5 top-3.5 z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-text-secondary backdrop-blur-md shadow-md">
            <ImageIcon className="h-3 w-3 text-brand-300" />
            <span>{imageCount}</span>
          </span>
        </div>
      )}

      {/* Bottom Floating Information Overlay */}
      <div className="absolute inset-x-0 bottom-0 z-20 overflow-hidden rounded-b-2xl">
        {/* Layer 1 (Default State): Feathered background gradient */}
        <div
          className="pointer-events-none absolute inset-0 rounded-b-2xl bg-gradient-to-t from-black/90 via-black/50 to-transparent backdrop-blur-sm"
          style={{
            maskImage: "linear-gradient(to top, black 50%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to top, black 50%, transparent 100%)",
          }}
        />

        {/* Layer 2 (Hover State): Smooth darker background transition */}
        <div
          className="pointer-events-none absolute inset-0 rounded-b-2xl bg-gradient-to-t from-dark-950/98 via-dark-950/92 to-dark-950/75 backdrop-blur-md opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{
            maskImage: "linear-gradient(to top, black 75%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to top, black 75%, transparent 100%)",
          }}
        />

        {/* Content Container */}
        <div className="relative z-10 p-4">
          {/* Main Title & Subtitle */}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base sm:text-lg font-bold text-white tracking-tight drop-shadow-md group-hover:text-brand-300 transition-colors">
                {name || "Untitled Entry"}
              </h3>
              <p className="text-xs text-text-muted font-medium flex items-center gap-1.5 mt-0.5">
                <span className="text-brand-primary">{entityType ? entityTypeLabel(entityType) : "Entry"}</span>
              </p>
            </div>
          </div>

          {/* Hidden on unhover -> Expands upwards on hover to reveal Tags and Description */}
          <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr]">
            <div className="overflow-hidden opacity-0 transition-opacity duration-300 delay-75 group-hover:opacity-100 group-focus-visible:opacity-100">
              <div className="space-y-2.5 pt-3">
                {/* Tags List */}
                <div className="flex flex-wrap gap-1.5">
                  {tags && tags.length > 0 ? (
                    tags.slice(0, 3).map((tag, idx) => (
                      <span
                        key={idx}
                        className="rounded bg-white/[0.06] border border-white/[0.08] px-2 py-0.5 text-2xs font-medium text-text-secondary"
                      >
                        #{tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs italic text-text-subtle">
                      No tags attached
                    </span>
                  )}
                  {tags && tags.length > 3 && (
                    <span className="text-xs font-semibold text-text-muted self-center">
                      +{tags.length - 3} more
                    </span>
                  )}
                </div>

                {/* Description Snippet */}
                <p className="text-xs leading-relaxed text-text-secondary line-clamp-2">
                  {cleanSummary}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export function EntityCardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative h-64 sm:h-72 w-full overflow-hidden rounded-2xl isolate [transform:translateZ(0)] border border-white/[0.08] bg-surface-card shadow-[0_14px_40px_rgba(0,0,0,0.32)] ${className}`}
    >
      <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/[0.03] via-transparent to-white/[0.01] animate-pulse" />

      {/* Top Badge Skeleton */}
      <div className="absolute left-3.5 top-3.5 z-10">
        <div className="h-6 w-20 rounded-full bg-white/[0.07] animate-pulse border border-white/5 backdrop-blur-md" />
      </div>

      {/* Center Icon Decoration */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="h-10 w-10 rounded-full bg-white/[0.03] animate-pulse" />
      </div>

      {/* Bottom Content Skeleton */}
      <div className="absolute inset-x-0 bottom-0 z-20 rounded-b-2xl bg-gradient-to-t from-black/90 via-black/50 to-transparent p-4">
        <div className="space-y-2">
          <div className="h-5 w-3/4 rounded-md bg-white/[0.09] animate-pulse" />
          <div className="h-3.5 w-1/3 rounded-md bg-white/[0.05] animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default EntityCard;
