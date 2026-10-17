import { useState, useCallback } from "react";
import { apiMutate } from "../../utils/apiCache";
import { Globe, Lock, Sparkles, Heart, Eye } from "lucide-react";
import { Badge } from "../UI/Badge";
import { useAuth, useToast } from "../../Context";

export interface WorldCardProps {
  id?: number | string;
  name: string;
  category: string;
  tags: string[];
  description: string;
  imageUrl?: string;
  isPrivate: boolean;
  creatorName: string;
  likes?: number | string;
  views?: number | string;
  version?: string;
  isLiked?: boolean;
  onToggleLike?: (e: React.MouseEvent) => void;
  isLiking?: boolean;
  onLikeChange?: (liked: boolean, newCount: number) => void;
  onClick?: () => void;
  className?: string;
}

export function WorldCard({
  id,
  name,
  category,
  tags,
  description,
  imageUrl,
  isPrivate,
  creatorName,
  likes: propLikes = 0,
  views = 0,
  version = "",
  isLiked: propIsLiked = false,
  onToggleLike,
  isLiking: propIsLiking,
  onLikeChange,
  onClick,
  className = "",
}: WorldCardProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [internalLikes, setInternalLikes] = useState<number>(Number(propLikes) || 0);
  const [internalIsLiked, setInternalIsLiked] = useState<boolean>(Boolean(propIsLiked));
  const [internalIsLiking, setInternalIsLiking] = useState<boolean>(false);

  const [prevPropLikes, setPrevPropLikes] = useState(propLikes);
  const [prevPropIsLiked, setPrevPropIsLiked] = useState(propIsLiked);

  if (propLikes !== prevPropLikes) {
    setPrevPropLikes(propLikes);
    setInternalLikes(Number(propLikes) || 0);
  }

  if (propIsLiked !== prevPropIsLiked) {
    setPrevPropIsLiked(propIsLiked);
    setInternalIsLiked(Boolean(propIsLiked));
  }

  const currentLikes = internalLikes;
  const currentIsLiked = internalIsLiked;
  const currentIsLiking = propIsLiking !== undefined ? propIsLiking : internalIsLiking;

  const handleLikeClick = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();

      // If a custom onToggleLike is provided and NO id is provided, defer to custom handler (e.g. preview mode)
      if (onToggleLike && id === undefined) {
        onToggleLike(e);
        return;
      }

      if (!user || user.is_guest) {
        showToast("Please log in to favorite this realm", "info");
        return;
      }

      if (!id || currentIsLiking) {
        if (onToggleLike) onToggleLike(e);
        return;
      }

      const previousLiked = currentIsLiked;
      const previousLikes = currentLikes;
      const nextLiked = !previousLiked;
      const nextLikes = nextLiked ? previousLikes + 1 : Math.max(0, previousLikes - 1);

      // Optimistic update
      setInternalIsLiked(nextLiked);
      setInternalLikes(nextLikes);
      setInternalIsLiking(true);

      showToast(
        nextLiked ? "Realm added to your favorites! ✨" : "Removed from liked realms",
        nextLiked ? "success" : "info"
      );

      if (onToggleLike) {
        onToggleLike(e);
      }

      try {
        const response = await apiMutate(`${API_URL}/worlds/${id}/like`, {
          method: "POST",
          credentials: "include",
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(
            errorData.error || `Server responded with status ${response.status}`
          );
        }

        const data = await response.json();
        const serverLiked = Boolean(data.liked);
        const serverLikes = Number(data.likes);

        setInternalIsLiked(serverLiked);
        setInternalLikes(serverLikes);
        onLikeChange?.(serverLiked, serverLikes);
      } catch (err) {
        console.error("Like toggle error:", err);
        setInternalIsLiked(previousLiked);
        setInternalLikes(previousLikes);
        showToast(
          `Failed to ${previousLiked ? "unlike" : "like"} realm`,
          "error"
        );
      } finally {
        setInternalIsLiking(false);
      }
    },
    [
      onToggleLike,
      id,
      user,
      currentIsLiking,
      currentIsLiked,
      currentLikes,
      showToast,
      API_URL,
      onLikeChange,
    ]
  );
  // Clean and strip markdown for a clean description snippet
  const cleanSummary = description
    ? description
        .replace(/#+\s+/g, "")
        .replace(/[*_~`]/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .trim()
    : "No lore written yet. Add a world summary or overview...";

  return (
    <article
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`group relative h-64 sm:h-72 w-full overflow-hidden rounded-2xl isolate [transform:translateZ(0)] border border-white/[0.1] bg-[#10131a] shadow-[0_14px_40px_rgba(0,0,0,0.32)] transition-all duration-300 hover:-translate-y-1 hover:border-[#8d74ff]/40 hover:shadow-[0_20px_50px_rgba(141,116,255,0.18)] focus-visible:-translate-y-1 focus-visible:border-[#8d74ff] focus-visible:ring-2 focus-visible:ring-[#8d74ff]/30 outline-none ${
        onClick ? "cursor-pointer" : ""
      } ${className}`}
    >
      {/* Background Cover Image */}
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={name || "World cover"}
          className="absolute inset-0 h-full w-full rounded-2xl object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex h-full w-full rounded-2xl items-center justify-center bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#2a174f] via-[#121524] to-[#0a0d14]">
          <div className="flex flex-col items-center gap-2 text-center text-[#7d8294] p-4">
            <Sparkles className="h-8 w-8 text-[#8d74ff]/40" />
            <span className="text-xs font-medium">Cover Art Preview</span>
          </div>
        </div>
      )}

      {/* Top Ambient Vignette */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/20" />

      {/* Category Badge (Top Left) */}
      <div className="absolute left-3.5 top-3.5 z-10">
        <span className="inline-flex items-center rounded-full border border-white/15 bg-black/60 px-3 py-1 text-[11px] font-semibold text-[#ded9ec] backdrop-blur-md shadow-md">
          {category || "Uncategorized"}
        </span>
      </div>

      {/* Visibility Badge (Top Right) */}
      <div className="absolute right-3.5 top-3.5 z-10">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md shadow-md border ${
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

      {/* Bottom Floating Information Overlay */}
      <div className="absolute inset-x-0 bottom-0 z-20 overflow-hidden rounded-b-2xl">
        {/* Layer 1 (Default State): Feathered background gradient + feathered blur edge at the top */}
        <div
          className="pointer-events-none absolute inset-0 rounded-b-2xl bg-gradient-to-t from-black/85 via-black/45 to-transparent backdrop-blur-[6px]"
          style={{
            maskImage: "linear-gradient(to top, black 50%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to top, black 50%, transparent 100%)",
          }}
        />

        {/* Layer 2 (Hover State): Smooth transparency transition from transparent to darker background */}
        <div
          className="pointer-events-none absolute inset-0 rounded-b-2xl bg-gradient-to-t from-[#06080e]/98 via-[#06080e]/92 to-[#06080e]/75 backdrop-blur-md opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{
            maskImage: "linear-gradient(to top, black 75%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to top, black 75%, transparent 100%)",
          }}
        />

        {/* Content Container */}
        <div className="relative z-10 p-4">
          {/* Main Header Row: Title & Creator on Left, Likes & Views on Bottom Right */}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base sm:text-lg font-bold text-white tracking-tight drop-shadow-md">
                {name || "Untitled World"}
              </h3>
              <p className="text-xs text-[#b8b4c7] font-medium flex items-center gap-1.5 mt-0.5">
                <span>by {creatorName}</span>
                {version && !version.toLowerCase().includes("pending") && (
                  <>
                    <span className="text-white/30">•</span>
                    <span className="text-[#8d74ff]">{version}</span>
                  </>
                )}
              </p>
            </div>

            {/* Likes & Views (Anchored to Bottom Right Corner) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLikeClick}
                disabled={currentIsLiking}
                className={`group/like inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  currentIsLiked
                    ? "border-rose-500/40 bg-rose-500/25 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.3)] hover:bg-rose-500/35 hover:border-rose-500/60"
                    : "border-white/10 bg-black/40 text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200 hover:scale-105 active:scale-95"
                }`}
                title={currentIsLiked ? `Liked (${currentLikes} likes) • Click to unlike` : `Like realm (${currentLikes} likes)`}
                aria-label={currentIsLiked ? "Unlike realm" : "Like realm"}
              >
                <Heart
                  className={`h-3 w-3 transition-transform duration-200 group-hover/like:scale-110 active:scale-125 ${
                    currentIsLiked
                      ? "fill-rose-400 text-rose-400"
                      : "fill-transparent text-rose-400 group-hover/like:fill-rose-400/30"
                  }`}
                />
                <span>{currentLikes}</span>
              </button>

              <span
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[11px] font-medium text-[#72e5ff] backdrop-blur-sm shadow-sm"
                title={`${views} views`}
              >
                <Eye className="h-3 w-3 text-[#54d8e4]" />
                <span>{views}</span>
              </span>
            </div>
          </div>

          {/* Hidden on unhover -> Expands upwards on hover to reveal Tags and Description */}
          <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr]">
            <div className="overflow-hidden opacity-0 transition-opacity duration-300 delay-75 group-hover:opacity-100 group-focus-visible:opacity-100">
              <div className="space-y-2.5 pt-3">
                {/* Tags List */}
                <div className="flex flex-wrap gap-1.5">
                  {tags.length > 0 ? (
                    tags.slice(0, 3).map((tag, idx) => (
                      <Badge key={idx} variant="purple" size="sm">
                        #{tag}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-[11px] italic text-[#6a6f7d]">
                      No tags selected
                    </span>
                  )}
                  {tags.length > 3 && (
                    <span className="text-[11px] font-semibold text-[#8b8f9e] self-center">
                      +{tags.length - 3} more
                    </span>
                  )}
                </div>

                {/* Description Snippet */}
                <p className="text-xs leading-relaxed text-[#c3c0ca] line-clamp-2">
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

export function WorldCardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative h-64 sm:h-72 w-full overflow-hidden rounded-2xl isolate [transform:translateZ(0)] border border-white/[0.08] bg-[#10131a] shadow-[0_14px_40px_rgba(0,0,0,0.32)] ${className}`}
    >
      {/* Background Pulse / Shimmer */}
      <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/[0.03] via-transparent to-white/[0.01] animate-pulse" />

      {/* Top Badges Skeleton */}
      <div className="absolute left-3.5 top-3.5 z-10">
        <div className="h-6 w-20 rounded-full bg-white/[0.07] animate-pulse border border-white/5 backdrop-blur-md" />
      </div>
      <div className="absolute right-3.5 top-3.5 z-10">
        <div className="h-6 w-16 rounded-full bg-white/[0.07] animate-pulse border border-white/5 backdrop-blur-md" />
      </div>

      {/* Center Icon Decoration Placeholder */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="h-10 w-10 rounded-full bg-white/[0.03] animate-pulse" />
      </div>

      {/* Bottom Content Skeleton */}
      <div className="absolute inset-x-0 bottom-0 z-20 rounded-b-2xl bg-gradient-to-t from-black/90 via-black/50 to-transparent p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="w-2/3 space-y-2">
            <div className="h-5 w-4/5 rounded-md bg-white/[0.09] animate-pulse" />
            <div className="h-3.5 w-1/2 rounded-md bg-white/[0.05] animate-pulse" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-5 w-12 rounded-full bg-white/[0.06] animate-pulse" />
            <div className="h-5 w-12 rounded-full bg-white/[0.06] animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

