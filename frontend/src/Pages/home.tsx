import { useEffect, useMemo, useState, useRef, useCallback, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, Compass, Plus, RotateCcw, ChevronDown, Check, Tag } from "lucide-react";
import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { useAuth, useToast } from "../Context";

export interface WorldItem {
  id: string;
  name: string;
  creatorId: number;
  owner: string;
  category: string;
  isPrivate: boolean;
  description: string;
  tags: string[];
  likes: number;
  isLiked: boolean;
  views: string;
  version: string;
  imageUrl?: string;
  createdAt: string;
  updatedAt: string;
  relevance: number;
}

interface ApiWorldData {
  world_id: string;
  name: string;
  creator_id: number;
  username: string;
  genre: string;
  is_private: boolean;
  description: string;
  tags: string[];
  likes: number;
  is_liked: boolean;
  views: number;
  image_hash?: string | null;
  image_url?: string;
  version: number;
  version_name: string;
  created_at: string;
  updated_at: string;
  relevance: number;
}

const SORT_PRESETS = [
  "All",
  "For You",
  "Trending",
  "Recently Updated",
  "Most Liked",
];

// Ranking lives in the API so a preset is just the order_by it maps to.
const SORT_ORDER_BY: Record<string, string[]> = {
  "All": [],
  "For You": ["affinity"],
  "Trending": ["trending"],
  "Recently Updated": ["updated_at"],
  "Most Liked": ["likes"],
};

const EXPLORE_PAGE_SIZE = 50;

function mergeTags(previous: string[], worlds: WorldItem[]): string[] {
  const tagSet = new Set(previous);
  const before = tagSet.size;

  worlds.forEach((w) => {
    if (w.category) tagSet.add(w.category);
    if (Array.isArray(w.tags)) {
      w.tags.forEach((t) => {
        if (t && t.trim()) tagSet.add(t.trim());
      });
    }
  });

  return tagSet.size === before ? previous : Array.from(tagSet);
}

const PREDEFINED_TAGS = [
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Post-Apocalyptic",
  "Cosmic",
  "Steampunk",
  "Space Opera",
  "Horror",
  "Dystopian",
];

const formatViewCount = (views: number) => {
  if (views >= 1_000_000) {
    return `${(views / 1_000_000).toFixed(1)}m`;
  }
  if (views >= 1_000) {
    return `${(views / 1_000).toFixed(1)}k`;
  }
  return `${views}`;
};

const formatWorld = (world: ApiWorldData): WorldItem => ({
  id: String(world.world_id),
  name: world.name,
  creatorId: world.creator_id,
  owner: world.username,
  category: world.genre,
  isPrivate: world.is_private,
  description: world.description,
  tags: world.tags,
  likes: world.likes,
  isLiked: world.is_liked,
  views: formatViewCount(world.views || 0),
  imageUrl: world.image_url,
  version: world.version_name,
  createdAt: world.created_at,
  updatedAt: world.updated_at,
  relevance: world.relevance,
});

function HorizontalScrollContainer({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollWidth - (scrollLeft + clientWidth) > 4);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    updateScrollState();

    el.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);

    const resizeObserver = new ResizeObserver(() => {
      updateScrollState();
    });
    resizeObserver.observe(el);
    Array.from(el.children).forEach((child) => {
      resizeObserver.observe(child);
    });

    const mutationObserver = new MutationObserver(() => {
      updateScrollState();
      Array.from(el.children).forEach((child) => {
        resizeObserver.observe(child);
      });
    });
    mutationObserver.observe(el, { childList: true, subtree: true });

    return () => {
      el.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [updateScrollState]);

  useEffect(() => {
    updateScrollState();
    const rafId = requestAnimationFrame(updateScrollState);
    const timer1 = setTimeout(updateScrollState, 50);
    const timer2 = setTimeout(updateScrollState, 200);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [children, updateScrollState]);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Left transparent gradient transition */}
      <div
        className={`pointer-events-none absolute left-0 top-0 bottom-4 z-20 w-16 sm:w-24 bg-gradient-to-r from-[#090c12] via-[#090c12]/80 to-transparent transition-opacity duration-300 ease-in-out ${
          canScrollLeft ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Scrollable content container */}
      <div
        ref={containerRef}
        className={`overflow-x-auto pb-4 pt-1 px-1 custom-scrollbar ${className}`}
      >
        {children}
      </div>

      {/* Right transparent gradient transition */}
      <div
        className={`pointer-events-none absolute right-0 top-0 bottom-4 z-20 w-16 sm:w-28 bg-gradient-to-l from-[#090c12] via-[#090c12]/80 to-transparent transition-opacity duration-300 ease-in-out ${
          canScrollRight ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}

function EmptyMyWorldsPlaceholder({ onForge }: { onForge: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#141824]/60 to-[#0c0e17]/80 px-6 py-12 text-center backdrop-blur-md transition-all">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#8d74ff]/20 bg-[#8d74ff]/10 text-[#a78bfa] shadow-[0_0_24px_rgba(141,116,255,0.15)]">
        <Sparkles className="h-7 w-7" />
      </div>
      <h3 className="text-lg font-bold text-white">No active realms yet</h3>
      <p className="mt-1.5 max-w-md text-xs sm:text-sm text-[#8c909f] leading-relaxed">
        You haven't forged any worlds yet. Bring your imagination to life by creating your first realm with lore, factions, and maps.
      </p>
      <button
        onClick={onForge}
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_8px_24px_rgba(125,56,232,0.35)] hover:from-[#8a4af0] hover:to-[#9e5bff] hover:shadow-[0_12px_30px_rgba(125,56,232,0.48)] transition-all cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        Forge Your First World
      </button>
    </div>
  );
}

function EmptyExploreWorldsPlaceholder({
  filter,
  tag,
  onResetFilter,
}: {
  filter: string;
  tag: string;
  onResetFilter: () => void;
}) {
  const isFiltered = filter !== "All" || tag !== "All";
  const filterLabel = tag !== "All" ? `tag "${tag}"` : `category "${filter}"`;

  return (
    <div className="mt-7 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#141824]/60 to-[#0c0e17]/80 px-6 py-12 text-center backdrop-blur-md transition-all">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-[#8c909f] shadow-inner">
        <Compass className="h-7 w-7 text-[#9b67ff]" />
      </div>
      <h3 className="text-lg font-bold text-white">
        {isFiltered ? `No worlds found for ${filterLabel}` : "No worlds discovered yet"}
      </h3>
      <p className="mt-1.5 max-w-md text-xs sm:text-sm text-[#8c909f] leading-relaxed">
        {isFiltered
          ? `We couldn't find any public realms matching the ${filterLabel}. Try clearing the filter to explore all available worlds!`
          : "There are no public realms crafted yet. Check back soon or create your own realm from the menu."}
      </p>
      {isFiltered && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onResetFilter}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs sm:text-sm font-semibold text-[#ded9ec] hover:bg-white/[0.1] hover:text-white transition-all cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Show All Worlds
          </button>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { user, isLoading } = useAuth();
  const { showToast } = useToast();
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [selectedTag, setSelectedTag] = useState("All");
  const [isTagDropdownOpen, setIsTagDropdownOpen] = useState(false);
  const [allWorlds, setAllWorlds] = useState<WorldItem[]>([]);
  const [myWorlds, setMyWorlds] = useState<WorldItem[]>([]);
  // Grows as responses arrive and never shrinks: filtering by one tag narrows
  // the results, and the dropdown must not narrow with them or there would be
  // no way back to the other tags.
  const [seenTags, setSeenTags] = useState<string[]>([]);
  const [loadedExploreQuery, setLoadedExploreQuery] = useState<string | null>(null);
  const [isLoadingMyWorlds, setIsLoadingMyWorlds] = useState(true);
  const [likingWorldIds, setLikingWorldIds] = useState<Set<string>>(new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Affinity is built from what this viewer has opened, so a guest has nothing
  // to rank by. Derived rather than corrected in an effect, so logging out
  // cannot leave a preset selected that no longer applies.
  const canPersonalise = Boolean(user?.user_id) && !user?.is_guest;
  const visiblePresets = useMemo(
    () =>
      canPersonalise
        ? SORT_PRESETS
        : SORT_PRESETS.filter((preset) => preset !== "For You"),
    [canPersonalise],
  );
  const activeFilter = visiblePresets.includes(selectedFilter)
    ? selectedFilter
    : "All";

  const exploreQuery = useMemo(() => {
    const params = new URLSearchParams({
      max_results: String(EXPLORE_PAGE_SIZE),
    });

    const orderBy = SORT_ORDER_BY[activeFilter] ?? [];
    if (orderBy.length) {
      params.set("order_by", JSON.stringify(orderBy));
    }
    if (selectedTag !== "All") {
      params.set("tags", JSON.stringify([selectedTag]));
    }

    return params.toString();
  }, [activeFilter, selectedTag]);

  const isLoadingAllWorlds = loadedExploreQuery !== exploreQuery;

  // FIXME: use /users/{userId}/world-count
  const activeWorldsCount = useMemo(
    () => myWorlds.filter((w: WorldItem) => w.creatorId === user?.user_id).length,
    [myWorlds, user?.user_id],
  );

  // Close tag dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsTagDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/login");
    }
  }, [isLoading, user, navigate]);

  const handleCreateWorld = useCallback(() => {
    if (!user?.user_id) {
      showToast("You are not logged in", "warning", 6000, {
        label: "Login",
        onClick: () => navigate("/login"),
      });
      return;
    }

    navigate("/worlds/new");
  }, [navigate, showToast, user?.user_id]);

  useEffect(() => {
    let ignore = false;

    fetch(`${API_URL}/worlds?${exploreQuery}`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const worlds = ((data["worlds"] as ApiWorldData[]) || []).map(formatWorld);
        setAllWorlds(worlds);
        setSeenTags((previous) => mergeTags(previous, worlds));
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load explore worlds:", err);
        setAllWorlds([]);
      })
      .finally(() => {
        if (!ignore) setLoadedExploreQuery(exploreQuery);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, exploreQuery]);

  useEffect(() => {
    if (!user?.user_id) return;

    fetch(`${API_URL}/worlds?creator_id=${user.user_id}&order_by=["created_at"]`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        const worlds = (data["worlds"] as ApiWorldData[]) || [];
        setMyWorlds(worlds.map(formatWorld));
      })
      .catch((err) => {
        console.error("Failed to load my worlds:", err);
      })
      .finally(() => {
        setIsLoadingMyWorlds(false);
      });
  }, [API_URL, user?.user_id]);

  const isMyWorldsLoading = isLoading || (!!user?.user_id && isLoadingMyWorlds);

  // Dynamic available tags extracted from all worlds plus predefined list
  const availableTags = useMemo(
    () => Array.from(new Set([...PREDEFINED_TAGS, ...seenTags])),
    [seenTags],
  );

  // Already filtered and ranked by the API
  const exploreWorlds = allWorlds;

  // Toggle World Like
  const handleToggleLike = useCallback(
    async (worldId: string) => {
      if (!user || user.is_guest) {
        showToast("Please log in to favorite this realm", "info");
        return;
      }

      if (likingWorldIds.has(worldId)) return;

      const target =
        allWorlds.find((w) => String(w.id) === String(worldId)) ||
        myWorlds.find((w) => String(w.id) === String(worldId));
      if (!target) return;

      const previousLiked = target.isLiked;
      const previousLikes = target.likes;
      const nextLiked = !previousLiked;
      const nextLikes = nextLiked
        ? previousLikes + 1
        : Math.max(0, previousLikes - 1);

      // Optimistic update
      const updateList = (list: WorldItem[]) =>
        list.map((w) =>
          String(w.id) === String(worldId)
            ? { ...w, isLiked: nextLiked, likes: nextLikes }
            : w
        );

      setAllWorlds(updateList);
      setMyWorlds(updateList);

      showToast(
        nextLiked ? "Realm added to your favorites! ✨" : "Removed from liked realms",
        nextLiked ? "success" : "info"
      );

      setLikingWorldIds((prev) => new Set(prev).add(worldId));

      try {
        const response = await fetch(`${API_URL}/worlds/${worldId}/like`, {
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

        const syncList = (list: WorldItem[]) =>
          list.map((w) =>
            String(w.id) === String(worldId)
              ? { ...w, isLiked: serverLiked, likes: serverLikes }
              : w
          );

        setAllWorlds(syncList);
        setMyWorlds(syncList);
      } catch (err) {
        console.error("Like world error:", err);
        const revertList = (list: WorldItem[]) =>
          list.map((w) =>
            String(w.id) === String(worldId)
              ? { ...w, isLiked: previousLiked, likes: previousLikes }
              : w
          );

        setAllWorlds(revertList);
        setMyWorlds(revertList);
        showToast(
          `Failed to ${previousLiked ? "unlike" : "like"} realm`,
          "error"
        );
      } finally {
        setLikingWorldIds((prev) => {
          const next = new Set(prev);
          next.delete(worldId);
          return next;
        });
      }
    },
    [user, likingWorldIds, allWorlds, myWorlds, API_URL, showToast]
  );

  return (
    <div className="mx-auto max-w-[1500px] px-6 py-10 lg:px-10">
      {/* Hero Welcome Banner */}
      <section className="overflow-hidden rounded-[18px] border border-white/[0.08] bg-[linear-gradient(110deg,#21104a_0%,#15174d_48%,#092126_100%)] px-7 py-8 shadow-[0_24px_80px_rgba(0,0,0,0.30)] md:px-10">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white md:text-4xl">
              Good evening, {user?.username ?? (user?.user_id ? `User #${user.user_id}` : "Creator")}!
            </h1>
            <p className="mt-4 text-base text-[#aaa9bb]">
              You have{" "}
              <span className="font-semibold text-[#b59cff]">
                {activeWorldsCount} worlds
              </span>{" "}
              active and{" "}
              <span className="font-semibold text-[#54d8e4]">
                5 new contributions
              </span>{" "}
              since your last visit.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 text-center sm:gap-10">
            {[
              ["124", "Wiki Pages"],
              ["52", "Contributors"],
              ["318", "Likes Earned"],
            ].map(([value, label]) => (
              <div key={label}>
                <div className="text-3xl font-bold text-white">{value}</div>
                <div className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#777b89]">
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Continue Building Section */}
      <section className="mt-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#f2f2f6]">
              Continue Building
            </h2>
            <p className="text-xs text-[#8c909f] mt-0.5">
              Pick up where you left off in your active realms.
            </p>
          </div>
          <button
            onClick={() => navigate("/worlds/mine")}
            className="text-sm font-semibold text-[#9b67ff] hover:text-[#b996ff] transition-colors cursor-pointer"
          >
            View all my worlds
          </button>
        </div>

        {isMyWorldsLoading ? (
          <HorizontalScrollContainer className="grid grid-rows-1 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {[1, 2, 3].map((i) => (
              <WorldCardSkeleton key={i} />
            ))}
          </HorizontalScrollContainer>
        ) : myWorlds.length === 0 ? (
          <EmptyMyWorldsPlaceholder onForge={handleCreateWorld} />
        ) : (
          <HorizontalScrollContainer className="grid grid-rows-1 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {myWorlds.map((world) => (
              <WorldCard
                key={world.id}
                name={world.name}
                creatorName={world.owner}
                category={world.category}
                isPrivate={world.isPrivate}
                description={world.description}
                tags={world.tags}
                likes={world.likes}
                views={world.views}
                version={world.version}
                imageUrl={world.imageUrl}
                isLiked={world.isLiked}
                onToggleLike={() => handleToggleLike(world.id)}
                isLiking={likingWorldIds.has(world.id)}
                onClick={() => navigate(`/worlds/${world.id}`)}
              />
            ))}
          </HorizontalScrollContainer>
        )}
      </section>

      {/* Explore Worlds Section */}
      <section className="mt-14">
        <div>
          <h2 className="text-2xl font-bold text-[#f2f2f6]">Explore Worlds</h2>
          <p className="text-xs text-[#8c909f] mt-0.5">
            Discover multiverse realms crafted by the community.
          </p>
        </div>

        {/* Filter and Tag Dropdown Controls */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {/* Sort Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {visiblePresets.map((filter) => {
              const isActive = activeFilter === filter;
              return (
                <button
                  key={filter}
                  onClick={() => setSelectedFilter(filter)}
                  className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? "border-[#8a52ff] bg-[#8a52ff]/20 text-[#c7abff] shadow-[0_2px_12px_rgba(138,82,255,0.2)]"
                      : "border-white/[0.09] bg-white/[0.02] text-[#858a96] hover:border-white/[0.18] hover:text-white"
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>

          {/* Divider */}
          <div className="hidden sm:block h-5 w-[1px] bg-white/10" />

          {/* Tag Dropdown List */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setIsTagDropdownOpen((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                selectedTag !== "All"
                  ? "border-[#8a52ff] bg-[#8a52ff]/20 text-[#c7abff] shadow-[0_2px_12px_rgba(138,82,255,0.2)]"
                  : "border-white/[0.09] bg-white/[0.02] text-[#858a96] hover:border-white/[0.18] hover:text-white"
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>{selectedTag === "All" ? "Filter by Tag / Genre" : `Tag: ${selectedTag}`}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isTagDropdownOpen ? "rotate-180" : ""}`} />
            </button>

            {isTagDropdownOpen && (
              <div className="absolute left-0 mt-2 z-30 w-56 rounded-2xl border border-white/[0.1] bg-[#12151f]/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl">
                <div className="max-h-60 overflow-y-auto custom-scrollbar p-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTag("All");
                      setIsTagDropdownOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition cursor-pointer ${
                      selectedTag === "All"
                        ? "bg-[#8a52ff]/20 text-[#c7abff]"
                        : "text-[#a6a9b6] hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <span>All Tags & Genres</span>
                    {selectedTag === "All" && <Check className="h-3.5 w-3.5 text-[#8a52ff]" />}
                  </button>

                  <div className="my-1 border-t border-white/[0.06]" />

                  {availableTags.map((tag) => {
                    const isSelected = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setSelectedTag(tag);
                          setIsTagDropdownOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition cursor-pointer ${
                          isSelected
                            ? "bg-[#8a52ff]/20 text-[#c7abff]"
                            : "text-[#a6a9b6] hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <span>{tag}</span>
                        {isSelected && <Check className="h-3.5 w-3.5 text-[#8a52ff]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* World Grid - 2 rows, horizontally scrollable */}
        {isLoadingAllWorlds ? (
          <HorizontalScrollContainer className="mt-7 grid grid-rows-2 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <WorldCardSkeleton key={i} />
            ))}
          </HorizontalScrollContainer>
        ) : exploreWorlds.length === 0 ? (
          <EmptyExploreWorldsPlaceholder
            filter={selectedFilter}
            tag={selectedTag}
            onResetFilter={() => {
              setSelectedFilter("All");
              setSelectedTag("All");
            }}
          />
        ) : (
          <HorizontalScrollContainer className="mt-7 grid grid-rows-2 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {exploreWorlds.map((world) => (
              <WorldCard
                key={world.id}
                name={world.name}
                creatorName={world.owner}
                category={world.category}
                isPrivate={world.isPrivate}
                description={world.description}
                tags={world.tags}
                likes={world.likes}
                views={world.views}
                version={world.version}
                imageUrl={world.imageUrl}
                isLiked={world.isLiked}
                onToggleLike={() => handleToggleLike(world.id)}
                isLiking={likingWorldIds.has(world.id)}
                onClick={() => navigate(`/worlds/${world.id}`)}
              />
            ))}
          </HorizontalScrollContainer>
        )}
      </section>
    </div>
  );
}



