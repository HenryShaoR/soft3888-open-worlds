import { useEffect, useMemo, useState, useRef, useCallback, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, Compass, Plus, RotateCcw } from "lucide-react";
import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { useAuth } from "../Context";

export interface WorldItem {
  id: string;
  name: string;
  creatorId: number;
  owner: string;
  category: string;
  visibility: "Public" | "Private";
  description: string;
  tags: string[];
  likes: string | number;
  views: string | number;
  version?: string;
  imageUrl?: string;
}

interface ApiWorldData {
  world_id: string;
  name: string;
  creator_id: number;
  username: string;
  genre: string;
  is_private?: boolean;
  description: string;
  tags?: string[];
  likes?: number | string;
  views?: number;
  image_url?: string;
  version_name?: string;
}

const FILTER_TAGS = [
  "All",
  "Trending",
  "Recently Updated",
  "Most Liked",
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Post-Apocalyptic",
  "Cosmic",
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
  id: world.world_id,
  name: world.name,
  creatorId: world.creator_id,
  owner: world.username,
  category: world.genre,
  visibility: world.is_private ? "Private" : "Public",
  description: world.description,
  tags: world.tags || [],
  likes: world.likes || 0,
  views: formatViewCount(world.views || 0),
  imageUrl: world.image_url,
  version: world.version_name,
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
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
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

    return () => {
      el.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver.disconnect();
    };
  }, [updateScrollState]);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Left transparent gradient transition */}
      <div
        className={`pointer-events-none absolute left-0 top-0 bottom-4 z-20 w-16 sm:w-24 bg-gradient-to-r from-[#090c12] via-[#090c12]/80 to-transparent transition-opacity duration-300 ease-in-out ${canScrollLeft ? "opacity-100" : "opacity-0"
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
        className={`pointer-events-none absolute right-0 top-0 bottom-4 z-20 w-16 sm:w-28 bg-gradient-to-l from-[#090c12] via-[#090c12]/80 to-transparent transition-opacity duration-300 ease-in-out ${canScrollRight ? "opacity-100" : "opacity-0"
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
  onResetFilter,
  onForge,
}: {
  filter: string;
  onResetFilter: () => void;
  onForge: () => void;
}) {
  const isFiltered = filter !== "All";

  return (
    <div className="mt-7 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#141824]/60 to-[#0c0e17]/80 px-6 py-12 text-center backdrop-blur-md transition-all">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-[#8c909f] shadow-inner">
        <Compass className="h-7 w-7 text-[#9b67ff]" />
      </div>
      <h3 className="text-lg font-bold text-white">
        {isFiltered ? `No worlds found for "${filter}"` : "No worlds discovered yet"}
      </h3>
      <p className="mt-1.5 max-w-md text-xs sm:text-sm text-[#8c909f] leading-relaxed">
        {isFiltered
          ? `We couldn't find any public realms matching the "${filter}" category. Try clearing the filter or forge the first one in this genre!`
          : "There are no public realms crafted yet. Be the pioneer worldbuilder and forge the very first realm."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {isFiltered && (
          <button
            onClick={onResetFilter}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs sm:text-sm font-semibold text-[#ded9ec] hover:bg-white/[0.1] hover:text-white transition-all cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Show All Worlds
          </button>
        )}
        <button
          onClick={onForge}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] px-5 py-2 text-xs sm:text-sm font-semibold text-white shadow-[0_8px_24px_rgba(125,56,232,0.35)] hover:from-[#8a4af0] hover:to-[#9e5bff] hover:shadow-[0_12px_30px_rgba(125,56,232,0.48)] transition-all cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Forge New World
        </button>
      </div>
    </div>
  );
}

export default function HomePage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { user, isLoading } = useAuth();
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [allWorlds, setAllWorlds] = useState<WorldItem[]>([]);
  const [myWorlds, setMyWorlds] = useState<WorldItem[]>([]);
  const [isLoadingAllWorlds, setIsLoadingAllWorlds] = useState(true);
  const [isLoadingMyWorlds, setIsLoadingMyWorlds] = useState(true);
  const navigate = useNavigate();

  // FIXME: use /users/{userId}/world-count
  const activeWorldsCount = useMemo(
    () => myWorlds.filter((w: WorldItem) => w.creatorId === user?.user_id).length,
    [myWorlds, user?.user_id],
  );

  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/login");
    }
  }, [isLoading, user, navigate]);

  useEffect(() => {
    fetch(`${API_URL}/worlds`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        const worlds = (data["worlds"] as ApiWorldData[]) || [];
        setAllWorlds(worlds.map(formatWorld));
      })
      .catch((err) => {
        console.error("Failed to load explore worlds:", err);
      })
      .finally(() => {
        setIsLoadingAllWorlds(false);
      });
  }, [API_URL]);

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

  // Filtered worlds for Explore section
  const exploreWorlds = useMemo(() => {
    if (
      selectedFilter === "All" ||
      selectedFilter === "Trending" ||
      selectedFilter === "Recently Updated" ||
      selectedFilter === "Most Liked"
    ) {
      return allWorlds;
    }
    return allWorlds.filter(
      (w) =>
        w.category?.toLowerCase() === selectedFilter.toLowerCase() ||
        w.tags?.some((t) => t.toLowerCase() === selectedFilter.toLowerCase()),
    );
  }, [allWorlds, selectedFilter]);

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
          <EmptyMyWorldsPlaceholder onForge={() => navigate("/worlds/new")} />
        ) : (
          <HorizontalScrollContainer className="grid grid-rows-1 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {myWorlds.map((world) => (
              <WorldCard
                key={world.id}
                name={world.name}
                creatorName={world.owner}
                category={world.category}
                visibility={world.visibility}
                description={world.description}
                tags={world.tags}
                likes={world.likes}
                views={world.views}
                version={world.version}
                imageUrl={world.imageUrl}
                onClick={() => navigate("/worlds/new")}
              />
            ))}
          </HorizontalScrollContainer>
        )}
      </section>

      {/* Explore Worlds Section */}
      <section className="mt-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#f2f2f6]">Explore Worlds</h2>
            <p className="text-xs text-[#8c909f] mt-0.5">
              Discover multiverse realms crafted by other worldbuilders.
            </p>
          </div>
          <button
            onClick={() => navigate("/worlds/new")}
            className="self-start sm:self-auto rounded-xl border border-[#8d74ff]/30 bg-[#8d74ff]/15 px-4 py-2 text-xs font-semibold text-[#c7abff] hover:bg-[#8d74ff]/25 hover:text-white transition-colors cursor-pointer"
          >
            + Forge New World
          </button>
        </div>

        {/* Filter Badges */}
        <div className="mt-6 flex flex-wrap gap-2">
          {FILTER_TAGS.map((filter) => {
            const isActive = selectedFilter === filter;
            return (
              <button
                key={filter}
                onClick={() => setSelectedFilter(filter)}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${isActive
                    ? "border-[#8a52ff] bg-[#8a52ff]/20 text-[#c7abff] shadow-[0_2px_12px_rgba(138,82,255,0.2)]"
                    : "border-white/[0.09] bg-white/[0.02] text-[#858a96] hover:border-white/[0.18] hover:text-white"
                  }`}
              >
                {filter}
              </button>
            );
          })}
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
            onResetFilter={() => setSelectedFilter("All")}
            onForge={() => navigate("/worlds/new")}
          />
        ) : (
          <HorizontalScrollContainer className="mt-7 grid grid-rows-2 grid-flow-col auto-cols-[330px] sm:auto-cols-[380px] md:auto-cols-[420px] gap-6">
            {exploreWorlds.map((world) => (
              <WorldCard
                key={world.id}
                name={world.name}
                creatorName={world.owner}
                category={world.category}
                visibility={world.visibility}
                description={world.description}
                tags={world.tags}
                likes={world.likes}
                views={world.views}
                version={world.version}
                imageUrl={world.imageUrl}
                onClick={() => navigate("/worlds/new")}
              />
            ))}
          </HorizontalScrollContainer>
        )}
      </section>
    </div>
  );
}



