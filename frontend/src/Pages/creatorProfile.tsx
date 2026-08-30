import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Cake,
  CalendarDays,
  Eye,
  Hash,
  Heart,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { Button } from "../Components/UI/Button";
import { useAuth } from "../Context";

interface ApiCreatorProfile {
  user_id: number;
  username: string;
  email?: string | null;
  dob?: string | null;
  created_at?: string | null;
  is_self?: boolean;
  world_count?: number;
  total_likes?: number;
  total_views?: number;
  last_active_at?: string | null;
  cover_world_id?: number | null;
  cover_image_url?: string | null;
}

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
  updatedAt: string;
}

const MAX_WORLDS = 120;

const SORT_OPTIONS = [
  { value: "popular", label: "Most popular" },
  { value: "updated_at", label: "Recently updated" },
  { value: "name", label: "Name A–Z" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];

/** Only a creator viewing their own page has private realms to filter by. */
type VisibilityFilter = "all" | "public" | "private";

/** A like is a deliberate act, a view is incidental, so likes carry the weight. */
function popularityScore(world: WorldSummary): number {
  return world.likes * 10 + world.views;
}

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
    updatedAt: world.updated_at || "",
  };
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en", {
    notation: value >= 1_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

const DAY_MONTH_YEAR = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function formatJoined(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return DAY_MONTH_YEAR.format(date);
}

function formatDob(value?: string | null): string | null {
  if (!value) return null;
  // The column is a DATE; parsed as a plain day so no timezone can shift it.
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;

  return DAY_MONTH_YEAR.format(date);
}

/** One labelled fact in the header's right-hand panel. */
function HeroDetail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-6">
      <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8f8ca0]">
        {icon}
        {label}
      </span>
      <span className="text-sm font-semibold text-[#e6e4ef]">{value}</span>
    </div>
  );
}

function HeroStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.10] bg-black/40 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center gap-2 text-[#b8b5c8]">
        {icon}
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">
          {label}
        </span>
      </div>
      <p className="mt-1.5 text-2xl font-bold tracking-tight text-white">{value}</p>
    </div>
  );
}

export default function CreatorProfilePage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [profile, setProfile] = useState<ApiCreatorProfile | null>(null);
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isLoadingWorlds, setIsLoadingWorlds] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortValue, setSortValue] = useState<SortValue>("popular");
  const [searchTerm, setSearchTerm] = useState("");
  const [visibility, setVisibility] = useState<VisibilityFilter>("all");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    fetch(`${API_URL}/users/${userId}`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "This creator could not be found.");
        }
        return data;
      })
      .then((data) => setProfile(data.user ?? null))
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        console.error("Failed to load creator profile:", requestError);
        setError(
          requestError instanceof Error
            ? requestError.message
            : "This creator could not be found.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingProfile(false);
      });

    return () => controller.abort();
  }, [API_URL, reloadKey, userId]);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    const params = new URLSearchParams({
      creator_id: String(userId),
      order_by: JSON.stringify(["updated_at"]),
      order: "desc",
      max_results: String(MAX_WORLDS),
    });

    fetch(`${API_URL}/worlds?${params.toString()}`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "These realms could not be loaded.");
        }
        return data;
      })
      .then((data) => {
        const loaded = Array.isArray(data.worlds) ? data.worlds : [];
        setWorlds(loaded.map((world: ApiWorldSummary) => normaliseWorld(world)));
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        console.error("Failed to load creator worlds:", requestError);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingWorlds(false);
      });

    return () => controller.abort();
  }, [API_URL, reloadKey, userId]);

  const reload = useCallback(() => {
    setIsLoadingProfile(true);
    setIsLoadingWorlds(true);
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const clearFilters = useCallback(() => {
    setSearchTerm("");
    setVisibility("all");
  }, []);

  const handleLikeChange = useCallback((id: string, liked: boolean, likes: number) => {
    setWorlds((current) =>
      current.map((world) => (world.id === id ? { ...world, isLiked: liked, likes } : world)),
    );
  }, []);

  const creator =
    profile && String(profile.user_id) === String(userId) ? profile : null;
  const isProfilePending = isLoadingProfile || !creator;

  const isSelf = Boolean(
    creator?.is_self ?? (user?.user_id && String(user.user_id) === String(userId)),
  );

  const displayName = creator?.username?.trim() || `Creator #${userId}`;
  const birthday = formatDob(creator?.dob);
  const initial = displayName.charAt(0).toUpperCase();

  // The header borrows a cover from the creator's own work; if the profile call
  // has not landed yet, the loaded realms already carry a usable one.
  const coverImage = useMemo(
    () => creator?.cover_image_url || worlds.find((world) => world.imageUrl)?.imageUrl || null,
    [creator?.cover_image_url, worlds],
  );

  const visibleWorlds = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();

    const matching = worlds.filter((world) => {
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

    if (sortValue === "popular") {
      matching.sort((a, b) => popularityScore(b) - popularityScore(a));
    } else if (sortValue === "name") {
      matching.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      matching.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }

    return matching;
  }, [searchTerm, sortValue, visibility, worlds]);

  const stats = useMemo(
    () => ({
      worlds: creator?.world_count ?? worlds.length,
      likes: creator?.total_likes ?? worlds.reduce((total, w) => total + w.likes, 0),
      views: creator?.total_views ?? worlds.reduce((total, w) => total + w.views, 0),
    }),
    [creator, worlds],
  );

  if (error) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-[1500px] flex-col items-center justify-center px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/10 text-red-300">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-white">Creator not found</h1>
        <p className="mt-2 max-w-md text-sm text-[#9a9aad]">{error}</p>
        <div className="mt-6 flex items-center gap-3">
          <Button variant="secondary" onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
          <Button onClick={() => navigate("/home")}>Back to Explore</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-16">
      {/* Hero: a cover borrowed from one of the creator's own realms */}
      <section className="relative isolate overflow-hidden border-b border-white/[0.07]">
        {coverImage ? (
          <>
            <img
              src={coverImage}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full scale-105 object-cover opacity-45 blur-[2px]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#090c12]/60 via-[#090c12]/85 to-[#090c12]" />
          </>
        ) : (
          <div className="absolute inset-0 bg-[linear-gradient(120deg,#211047_0%,#171947_48%,#09262b_100%)]" />
        )}

        {/* Ambient glows */}
        <div className="pointer-events-none absolute -top-20 left-1/4 h-96 w-96 rounded-full bg-[#8d74ff]/15 blur-[110px]" />
        <div className="pointer-events-none absolute top-8 right-1/4 h-80 w-80 rounded-full bg-[#00b4d8]/12 blur-[95px]" />

        <div className="relative mx-auto max-w-[1500px] px-6 pb-12 pt-6 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/home"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md transition-all hover:bg-white/[0.1] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Explore Realms</span>
            </Link>

            {isSelf && (
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md transition-all hover:border-[#8d74ff]/50 hover:bg-white/[0.1] hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit my profile</span>
              </Link>
            )}
          </div>

          {/* Identity and stats form one column, so the particulars beside them
              can hang off the same baseline as the bottom row of tiles. */}
          <div className="mt-10 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1">
              {/* Left: who they are */}
              <div className="flex min-w-0 items-end gap-5">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-white/15 bg-gradient-to-br from-[#8d74ff] to-[#00b4d8] text-4xl font-black text-white shadow-[0_18px_45px_rgba(141,116,255,0.35)] sm:h-28 sm:w-28 sm:text-5xl">
                  {isProfilePending ? "" : initial}
                </div>

                <div className="min-w-0 space-y-2.5 pb-1">
                  {isProfilePending ? (
                    <div className="h-10 w-56 animate-pulse rounded-lg bg-white/[0.08]" />
                  ) : (
                    <h1 className="truncate text-3xl font-black tracking-tight text-white drop-shadow-lg sm:text-4xl md:text-5xl">
                      {displayName}
                    </h1>
                  )}

                  {creator?.email && (
                    <p className="truncate text-sm font-medium text-[#b0aec2]">
                      {creator.email}
                    </p>
                  )}
                </div>
              </div>

              {/* Stats */}
              <div className="mt-8 grid max-w-2xl grid-cols-3 gap-3">
                <HeroStat
                  icon={<BookOpen className="h-3.5 w-3.5" />}
                  label="Realms"
                  value={isProfilePending ? "—" : compactNumber(stats.worlds)}
                />
                <HeroStat
                  icon={<Heart className="h-3.5 w-3.5" />}
                  label="Likes"
                  value={isProfilePending ? "—" : compactNumber(stats.likes)}
                />
                <HeroStat
                  icon={<Eye className="h-3.5 w-3.5" />}
                  label="Views"
                  value={isProfilePending ? "—" : compactNumber(stats.views)}
                />
              </div>
            </div>

            {/* Right: the account's own particulars */}
            <div className="w-full shrink-0 space-y-2.5 pb-1 sm:w-auto sm:min-w-[16rem] lg:pb-4">
              <HeroDetail
                icon={<Hash className="h-3.5 w-3.5" />}
                label="User ID"
                value={creator ? String(creator.user_id) : "—"}
              />
              <HeroDetail
                icon={<Cake className="h-3.5 w-3.5" />}
                label="Born"
                value={birthday ?? "Not set"}
              />
              <HeroDetail
                icon={<CalendarDays className="h-3.5 w-3.5" />}
                label="Joined"
                value={formatJoined(creator?.created_at) ?? "—"}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Their realms */}
      <section className="mx-auto max-w-[1500px] px-6 pt-10 lg:px-10">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#f1f1f6]">
              {isSelf ? "Your realms" : `Realms by ${displayName}`}
            </h2>
            <p className="mt-1 text-xs text-[#858a98]">
              {isLoadingWorlds
                ? "Charting the archive…"
                : `${visibleWorlds.length} ${visibleWorlds.length === 1 ? "world" : "worlds"} shown`}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block sm:w-72">
              <span className="sr-only">Search these worlds</span>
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
              {/* Only the owner sees private realms, so only they can filter by it. */}
              {isSelf && (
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
              )}

              <label className="relative">
                <span className="sr-only">Sort worlds</span>
                <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#858a98]" />
                <select
                  value={sortValue}
                  onChange={(event) => setSortValue(event.target.value as SortValue)}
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

        {isLoadingWorlds ? (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <WorldCardSkeleton key={index} />
            ))}
          </div>
        ) : worlds.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-6 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.1] bg-white/[0.04] text-[#b6a0ff]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white">No realms to show</h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#8b8f9e]">
              {isSelf
                ? "You have not published a realm yet. Create one and it will appear here."
                : `${displayName} has not published any realm you can view yet.`}
            </p>
            {isSelf && (
              <Button className="mt-6" onClick={() => navigate("/worlds/new")}>
                Create your first realm
              </Button>
            )}
          </div>
        ) : visibleWorlds.length === 0 ? (
          <div className="mt-6 flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-6 text-center">
            <Search className="h-7 w-7 text-[#8d74ff]" />
            <h3 className="mt-4 text-lg font-bold text-white">No matching worlds</h3>
            <p className="mt-2 text-sm text-[#9296a3]">
              {isSelf
                ? "Try another search or clear the current visibility filter."
                : "Try another search."}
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
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleWorlds.map((world) => (
              <WorldCard
                key={world.id}
                id={world.id}
                name={world.name}
                category={world.category}
                tags={world.tags}
                description={world.description}
                imageUrl={world.imageUrl}
                isPrivate={world.isPrivate}
                creatorName={world.creatorName}
                likes={world.likes}
                views={world.views}
                version={world.version}
                isLiked={world.isLiked}
                onLikeChange={(liked, likes) => handleLikeChange(world.id, liked, likes)}
                onClick={() => navigate(`/worlds/${world.id}`)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
