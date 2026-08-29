import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  CalendarDays,
  Globe2,
  Heart,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";

import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { useAuth } from "../Context";

interface ApiWorldSummary {
  world_id: string | number;
  name?: string | null;
  creator_id: number;
  username?: string | null;
  genre?: string | null;
  is_private?: boolean;
  description?: string | null;
  tags?: string[] | string | null;
  likes?: number | string | null;
  is_liked?: boolean;
  views?: number | string | null;
  image_url?: string | null;
  version_name?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface WorldSummary {
  id: string;
  name: string;
  creatorName: string;
  category: string;
  isPrivate: boolean;
  description: string;
  tags: string[];
  likes: number;
  isLiked: boolean;
  views: number;
  imageUrl?: string;
  version: string;
  createdAt: string;
  updatedAt: string;
}

type VisibilityFilter = "all" | "public" | "private";

const MAX_WORLDS = 250;

const SORT_OPTIONS = [
  { value: "updated_at-desc", label: "Recently updated", field: "updated_at", order: "desc" },
  { value: "created_at-desc", label: "Newest created", field: "created_at", order: "desc" },
  { value: "name-asc", label: "Name A–Z", field: "name", order: "asc" },
  { value: "likes-desc", label: "Most liked", field: "likes", order: "desc" },
  { value: "views-desc", label: "Most viewed", field: "views", order: "desc" },
] as const;

function normaliseTags(tags: ApiWorldSummary["tags"]): string[] {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  if (!tags) return [];

  try {
    const parsed = JSON.parse(tags);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
}

function normaliseWorld(world: ApiWorldSummary): WorldSummary {
  return {
    id: String(world.world_id),
    name: world.name?.trim() || "Untitled World",
    creatorName: world.username?.trim() || "Creator",
    category: world.genre?.trim() || "Uncategorized",
    isPrivate: Boolean(world.is_private),
    description: world.description || "",
    tags: normaliseTags(world.tags),
    likes: Number(world.likes) || 0,
    isLiked: Boolean(world.is_liked),
    views: Number(world.views) || 0,
    imageUrl: world.image_url || undefined,
    version: world.version_name || "",
    createdAt: world.created_at || "",
    updatedAt: world.updated_at || "",
  };
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en", {
    notation: value >= 1_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatUpdatedAt(value: string): string {
  if (!value) return "Update date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Update date unavailable";

  return `Updated ${new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date)}`;
}

function StatCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  tone: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 backdrop-blur-sm">
      <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${tone}`}>
        {icon}
      </div>
      <p className="mt-4 text-2xl font-bold tracking-tight text-white">{value}</p>
      <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#777c8c]">
        {label}
      </p>
    </div>
  );
}

export default function MyWorldsPage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchTerm = searchParams.get("search") ?? "";

  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [visibility, setVisibility] = useState<VisibilityFilter>("all");
  const [sortValue, setSortValue] = useState<(typeof SORT_OPTIONS)[number]["value"]>(
    "updated_at-desc",
  );

  const loadWorlds = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const setSearchTerm = useCallback(
    (value: string) => {
      const nextParams = new URLSearchParams(searchParams);
      if (value) nextParams.set("search", value);
      else nextParams.delete("search");
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    if (!user?.user_id) return;

    const controller = new AbortController();
    const selectedSort =
      SORT_OPTIONS.find((option) => option.value === sortValue) ?? SORT_OPTIONS[0];
    const params = new URLSearchParams({
      creator_id: String(user.user_id),
      order_by: JSON.stringify([selectedSort.field]),
      order: selectedSort.order,
      max_results: String(MAX_WORLDS),
    });

    fetch(`${API_URL}/worlds?${params.toString()}`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "Your worlds could not be loaded.");
        }
        return data;
      })
      .then((data) => {
        const loaded = Array.isArray(data.worlds) ? data.worlds : [];
        setWorlds(loaded.map((world: ApiWorldSummary) => normaliseWorld(world)));
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        console.error("Failed to load my worlds:", requestError);
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Your worlds could not be loaded.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [API_URL, reloadKey, sortValue, user?.user_id]);

  const filteredWorlds = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();

    return worlds.filter((world) => {
      const matchesVisibility =
        visibility === "all" ||
        (visibility === "private" ? world.isPrivate : !world.isPrivate);
      if (!matchesVisibility) return false;
      if (!query) return true;

      return [world.name, world.category, world.description, ...world.tags]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    });
  }, [searchTerm, visibility, worlds]);

  const statistics = useMemo(
    () => ({
      total: worlds.length,
      public: worlds.filter((world) => !world.isPrivate).length,
      private: worlds.filter((world) => world.isPrivate).length,
      likes: worlds.reduce((total, world) => total + world.likes, 0),
    }),
    [worlds],
  );

  const clearFilters = () => {
    setSearchTerm("");
    setVisibility("all");
  };

  const handleLikeChange = useCallback((id: string, liked: boolean, likes: number) => {
    setWorlds((current) =>
      current.map((world) => (world.id === id ? { ...world, isLiked: liked, likes } : world)),
    );
  }, []);

  const handleSortChange = (value: (typeof SORT_OPTIONS)[number]["value"]) => {
    setIsLoading(true);
    setError(null);
    setSortValue(value);
  };

  return (
    <div className="mx-auto max-w-[1500px] px-6 py-9 lg:px-10 lg:py-12">
      <section className="relative overflow-hidden rounded-[22px] border border-white/[0.08] bg-[linear-gradient(120deg,#211047_0%,#171947_48%,#09262b_100%)] px-6 py-8 shadow-[0_24px_80px_rgba(0,0,0,0.3)] sm:px-9 lg:px-10">
        <div className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full bg-[#38c7d5]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-[#8d74ff]/15 blur-3xl" />

        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#ae98ff]/20 bg-[#9d7dff]/10 px-3 py-1.5 text-xs font-semibold text-[#c9bbff]">
              <Sparkles className="h-3.5 w-3.5" />
              Your creative library
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">My Worlds</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#aaaabd] sm:text-base">
              Continue shaping your realms, manage their visibility, and keep every story within reach.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate("/worlds/new")}
            className="inline-flex w-fit items-center gap-2 rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_30px_rgba(125,56,232,0.35)] transition hover:-translate-y-0.5 hover:from-[#8a4af0] hover:to-[#9e5bff] hover:shadow-[0_14px_36px_rgba(125,56,232,0.48)] active:translate-y-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create New World
          </button>
        </div>
      </section>

      <section aria-label="World statistics" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<BookOpen className="h-4.5 w-4.5" />}
          label="Total worlds"
          value={isLoading ? "—" : statistics.total}
          tone="border-[#8d74ff]/20 bg-[#8d74ff]/10 text-[#b59cff]"
        />
        <StatCard
          icon={<Globe2 className="h-4.5 w-4.5" />}
          label="Public"
          value={isLoading ? "—" : statistics.public}
          tone="border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
        />
        <StatCard
          icon={<Lock className="h-4.5 w-4.5" />}
          label="Private"
          value={isLoading ? "—" : statistics.private}
          tone="border-amber-400/20 bg-amber-400/10 text-amber-300"
        />
        <StatCard
          icon={<Heart className="h-4.5 w-4.5" />}
          label="Likes earned"
          value={isLoading ? "—" : compactNumber(statistics.likes)}
          tone="border-rose-400/20 bg-rose-400/10 text-rose-300"
        />
      </section>

      <section className="mt-9">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#f1f1f6]">Your realms</h2>
            <p className="mt-1 text-xs text-[#858a98]">
              {isLoading
                ? "Loading your creative library…"
                : `${filteredWorlds.length} ${filteredWorlds.length === 1 ? "world" : "worlds"} shown`}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block sm:w-72">
              <span className="sr-only">Search your worlds</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747987]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setSearchTerm(event.target.value)}
                placeholder="Search worlds, genres, tags…"
                className="w-full rounded-xl border border-white/[0.09] bg-white/[0.035] py-2.5 pl-10 pr-9 text-sm text-[#ececf2] outline-none placeholder:text-[#707583] transition focus:border-[#8d74ff]/50 focus:bg-white/[0.055] focus:ring-2 focus:ring-[#8d74ff]/15"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747987] transition hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>

            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-white/[0.09] bg-white/[0.025] p-1">
                {(["all", "public", "private"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setVisibility(option)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition cursor-pointer ${
                      visibility === option
                        ? "bg-[#8d74ff]/20 text-[#c8b8ff] shadow-sm"
                        : "text-[#838896] hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <label className="relative">
                <span className="sr-only">Sort worlds</span>
                <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#858a98]" />
                <select
                  value={sortValue}
                  onChange={(event) =>
                    handleSortChange(
                      event.target.value as (typeof SORT_OPTIONS)[number]["value"],
                    )
                  }
                  className="appearance-none rounded-xl border border-white/[0.09] bg-[#0d1119] py-2.5 pl-9 pr-8 text-xs font-semibold text-[#c9c7d2] outline-none transition hover:border-white/[0.16] focus:border-[#8d74ff]/50 cursor-pointer"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <WorldCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <div className="mt-6 flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-red-400/20 bg-red-400/[0.035] px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/20 bg-red-400/10 text-red-300">
              <RefreshCw className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white">We couldn’t load your worlds</h3>
            <p className="mt-2 max-w-md text-sm text-[#9296a3]">{error}</p>
            <button
              type="button"
              onClick={loadWorlds}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.055] px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.09] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        ) : worlds.length === 0 ? (
          <div className="mt-6 flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#141824]/65 to-[#0c0e17]/85 px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#8d74ff]/20 bg-[#8d74ff]/10 text-[#b59cff] shadow-[0_0_28px_rgba(141,116,255,0.15)]">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="mt-5 text-xl font-bold text-white">Forge your first world</h3>
            <p className="mt-2 max-w-md text-sm leading-6 text-[#9296a3]">
              Start with an idea, then grow it into a living realm filled with lore, characters, factions, and maps.
            </p>
            <button
              type="button"
              onClick={() => navigate("/worlds/new")}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] px-5 py-2.5 text-sm font-bold text-white shadow-[0_8px_24px_rgba(125,56,232,0.35)] transition hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create Your First World
            </button>
          </div>
        ) : filteredWorlds.length === 0 ? (
          <div className="mt-6 flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-6 text-center">
            <Search className="h-7 w-7 text-[#8d74ff]" />
            <h3 className="mt-4 text-lg font-bold text-white">No matching worlds</h3>
            <p className="mt-2 text-sm text-[#9296a3]">
              Try another search or clear the current visibility filter.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.09] cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {filteredWorlds.map((world) => (
              <div key={world.id} className="group/manager min-w-0">
                <WorldCard
                  id={world.id}
                  name={world.name}
                  creatorName={world.creatorName}
                  category={world.category}
                  isPrivate={world.isPrivate}
                  description={world.description}
                  tags={world.tags}
                  likes={world.likes}
                  views={compactNumber(world.views)}
                  version={world.version}
                  imageUrl={world.imageUrl}
                  isLiked={world.isLiked}
                  onLikeChange={(liked, likes) => handleLikeChange(world.id, liked, likes)}
                  onClick={() => navigate(`/worlds/${world.id}`)}
                />

                <div className="mx-2 flex items-center justify-between gap-3 rounded-b-xl border border-t-0 border-white/[0.08] bg-[#10141d] px-3.5 py-2.5 shadow-[0_12px_30px_rgba(0,0,0,0.22)]">
                  <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-[#7f8492]">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{formatUpdatedAt(world.updatedAt || world.createdAt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/worlds/${world.id}/edit`)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#8d74ff]/20 bg-[#8d74ff]/10 px-2.5 py-1.5 text-xs font-semibold text-[#c2b0ff] transition hover:border-[#8d74ff]/35 hover:bg-[#8d74ff]/18 hover:text-white cursor-pointer"
                    aria-label={`Edit ${world.name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
