import { Globe, Lock, Sparkles, Heart, Eye } from "lucide-react";
import { Badge } from "../UI/Badge";

export interface WorldPreviewCardProps {
  name: string;
  category?: string;
  tags: string[];
  description: string;
  imageUrl?: string;
  isPrivate: boolean;
  creatorName?: string;
}

export function WorldPreviewCard({
  name,
  category = "Custom",
  tags,
  description,
  imageUrl,
  isPrivate,
  creatorName = "You",
}: WorldPreviewCardProps) {
  // Strip markdown tags for summary snippet
  const cleanSummary = description
    ? description
        .replace(/#+\s+/g, "")
        .replace(/[*_~`]/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .trim()
    : "No lore written yet. Add a world summary or overview...";

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#10131a] shadow-[0_16px_45px_rgba(0,0,0,0.35)] transition-all duration-300">
      {/* Top Banner / Cover */}
      <div className="relative h-44 sm:h-48 w-full bg-[#151922] overflow-hidden">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={name || "World cover"}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#2a174f] via-[#121524] to-[#0a0d14]">
            <div className="flex flex-col items-center gap-2 text-center text-[#7d8294] p-4">
              <Sparkles className="h-8 w-8 text-[#8d74ff]/40" />
              <span className="text-xs font-medium">Cover Art Preview</span>
            </div>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0d14] via-black/30 to-transparent" />

        {/* Category Badge (Top Left) */}
        <div className="absolute left-3 top-3">
          <span className="rounded-full border border-white/15 bg-black/60 backdrop-blur-md px-3 py-1 text-[11px] font-semibold text-[#dcd7e8] shadow">
            {category || "Uncategorized"}
          </span>
        </div>

        {/* Visibility Badge (Top Right) */}
        <div className="absolute right-3 top-3">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md shadow border ${
              isPrivate
                ? "bg-amber-500/20 text-amber-200 border-amber-500/30"
                : "bg-emerald-500/20 text-emerald-200 border-emerald-500/30"
            }`}
          >
            {isPrivate ? (
              <>
                <Lock className="h-3 w-3" />
                <span>Private</span>
              </>
            ) : (
              <>
                <Globe className="h-3 w-3" />
                <span>Public</span>
              </>
            )}
          </span>
        </div>

        {/* Bottom Card Title & Creator */}
        <div className="absolute inset-x-4 bottom-3 flex items-end justify-between">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold text-white tracking-tight drop-shadow-md">
              {name || "Untitled World"}
            </h3>
            <p className="text-xs text-[#b8b4c7] font-medium flex items-center gap-1.5 mt-0.5">
              <span>by {creatorName}</span>
              <span className="text-white/40">•</span>
              <span className="text-[#8d74ff]">v1.0</span>
            </p>
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 space-y-3">
        {/* Tags */}
        <div className="flex flex-wrap gap-1.5 min-h-[24px]">
          {tags.length > 0 ? (
            tags.slice(0, 4).map((tag, idx) => (
              <Badge key={idx} variant="purple" size="sm">
                #{tag}
              </Badge>
            ))
          ) : (
            <span className="text-[11px] italic text-[#636775]">
              No tags selected
            </span>
          )}
          {tags.length > 4 && (
            <span className="text-[11px] font-semibold text-[#8b8f9e] self-center">
              +{tags.length - 4} more
            </span>
          )}
        </div>

        {/* Description Snippet */}
        <p className="text-xs text-[#9d9aa9] line-clamp-2 leading-relaxed min-h-[32px]">
          {cleanSummary}
        </p>

        {/* Footer Meta */}
        <div className="flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-[#717684]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Heart className="h-3.5 w-3.5 text-rose-400/80" />
              <span>0 likes</span>
            </span>
            <span className="flex items-center gap-1">
              <Eye className="h-3.5 w-3.5 text-[#54d8e4]/80" />
              <span>0 views</span>
            </span>
          </div>

          <span className="text-[10px] uppercase font-bold tracking-wider text-[#b6a0ff]">
            Live Preview
          </span>
        </div>
      </div>
    </div>
  );
}

export default WorldPreviewCard;
