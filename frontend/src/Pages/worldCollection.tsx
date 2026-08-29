import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Clock3,
  Compass,
  Heart,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { useAuth } from "../Context";

export type WorldCollectionMode = "liked" | "recent";

interface ApiCollectionWorld {
  world_id: string | number;
  name?: string | null;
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
  updated_at?: string | null;
  last_viewed_at?: string | null;
}

interface CollectionWorld {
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
  lastViewedAt: string;
}

const PAGE_SIZE = 250;

function normaliseTags(tags: ApiCollectionWorld["tags"]): string[] {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  if (!tags) return [];
  try {
    const parsed = JSON.parse(tags);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return tags.split(",").map((tag) => tag.trim()).filter(Boolean);
  }
}

function normaliseWorld(world: ApiCollectionWorld): CollectionWorld {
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
    lastViewedAt: world.last_viewed_at || "",
  };
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en", {
    notation: value >= 1_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function wasViewedWithinLastWeek(world: CollectionWorld): boolean {
  if (!world.lastViewedAt) return false;
  const viewedAt = new Date(world.lastViewedAt).getTime();
  if (Number.isNaN(viewedAt)) return false;
  return viewedAt >= Date.now() - 7 * 24 * 60 * 60 * 1_000;
}

function formatDate(value: string, prefix: string): string {
  if (!value) return `${prefix} date unavailable`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return `${prefix} date unavailable`;

  return `${prefix} ${new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date)}`;
}

function PageIcon({ mode }: { mode: WorldCollectionMode }) {
  return mode === "liked" ? <Heart className="h-6 w-6 fill-current" /> : <Clock3 className="h-6 w-6" />;
}

export default function WorldCollectionPage({ mode }: { mode: WorldCollectionMode }) {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchTerm = searchParams.get("search") ?? "";
  const [worlds, setWorlds] = useState<CollectionWorld[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedRequestKey, setLoadedRequestKey] = useState<string | null>(null);

  const requestKey = `${mode}:${String(user?.user_id ?? "")}:${reloadKey}`;
  const isLoading = loadedRequestKey !== requestKey;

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
    const params = new URLSearchParams({
      max_results: String(PAGE_SIZE),
      order: "desc",
    });

    if (mode === "liked") {
      params.set("liked", "true");
      params.set("order_by", JSON.stringify(["updated_at"]));
    } else {
      params.set("recent", "true");
    }

    fetch(`${API_URL}/worlds/?${params.toString()}`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || `Your ${mode} worlds could not be loaded.`);
        }
        return data;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const loaded = Array.isArray(data.worlds) ? data.worlds : [];
        const normalised = loaded.map((world: ApiCollectionWorld) => normaliseWorld(world));

        // The server is the primary filter, but is_liked is the authoritative
        // per-user save state returned for every world. Keep this guard so an
        // older server that ignores `liked=true` can never leak ordinary
        // explore results into the user's saved collection.
        const verified =
          mode === "liked"
            ? normalised.filter((world: CollectionWorld) => world.isLiked)
            : normalised.filter(wasViewedWithinLastWeek);
        setWorlds(verified);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        console.error(`Failed to load ${mode} worlds:`, requestError);
        setError(
          requestError instanceof Error
            ? requestError.message
            : `Your ${mode} worlds could not be loaded.`,
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedRequestKey(requestKey);
      });

    return () => controller.abort();
  }, [API_URL, mode, requestKey, user?.user_id]);

  const filteredWorlds = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();
    if (!query) return worlds;
    return worlds.filter((world) =>
      [world.name, world.creatorName, world.category, world.description, ...world.tags]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [searchTerm, worlds]);

  const retry = useCallback(() => {
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const handleLikeChange = useCallback(
    (worldId: string, liked: boolean, likes: number) => {
      setWorlds((current) =>
        current
          .map((world) =>
            world.id === worldId ? { ...world, isLiked: liked, likes } : world,
          )
          .filter((world) => mode !== "liked" || world.isLiked),
      );
    },
    [mode],
  );

  const isLikedPage = mode === "liked";
  const title = isLikedPage ? "Liked Worlds" : "Recently Viewed";
  const subtitle = isLikedPage
    ? "A collection of realms you have saved for another adventure."
    : "Worlds you opened during the past seven days, newest visit first.";
  const emptyTitle = isLikedPage ? "No liked worlds yet" : "No recent worlds";
  const emptyBody = isLikedPage
    ? "Explore the community and tap the heart on any realm you want to keep close."
    : "Worlds you open will appear here for seven days, making it easy to continue exploring.";
  const accent = isLikedPage
    ? "border-rose-400/25 bg-rose-400/10 text-rose-300"
    : "border-cyan-400/25 bg-cyan-400/10 text-cyan-300";

  return (
    <div className="mx-auto max-w-[1500px] px-6 py-9 lg:px-10 lg:py-12">
      <section className="relative overflow-hidden rounded-[22px] border border-white/[0.08] bg-[linear-gradient(120deg,#1d123d_0%,#141936_52%,#08252a_100%)] px-6 py-8 shadow-[0_24px_80px_rgba(0,0,0,0.3)] sm:px-9">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#4fd1db]/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border ${accent}`}>
              <PageIcon mode={mode} />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{title}</h1>
            <p className="mt-3 text-sm leading-6 text-[#aaaabd] sm:text-base">{subtitle}</p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-black/15 px-4 py-3 text-center backdrop-blur-sm">
            <p className="text-2xl font-bold text-white">{isLoading ? "—" : worlds.length}</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#858a98]">
              {isLikedPage ? "Saved realms" : "This week"}
            </p>
          </div>
        </div>
      </section>

      <section className="mt-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#f1f1f6]">{isLikedPage ? "Your favourites" : "Pick up where you left off"}</h2>
            <p className="mt-1 text-xs text-[#858a98]">
              {isLoading ? "Loading worlds…" : `${filteredWorlds.length} ${filteredWorlds.length === 1 ? "world" : "worlds"} shown`}
            </p>
          </div>

          <label className="relative block w-full sm:w-80">
            <span className="sr-only">Search this collection</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747987]" />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search this collection…"
              className="w-full rounded-xl border border-white/[0.09] bg-white/[0.035] py-2.5 pl-10 pr-9 text-sm text-[#ececf2] outline-none placeholder:text-[#707583] transition focus:border-[#8d74ff]/50 focus:ring-2 focus:ring-[#8d74ff]/15"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear collection search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747987] transition hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
        </div>

        {isLoading ? (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => <WorldCardSkeleton key={index} />)}
          </div>
        ) : error ? (
          <CollectionMessage
            icon={<RefreshCw className="h-6 w-6" />}
            title="We couldn’t load this collection"
            body={error}
            actionLabel="Try again"
            onAction={retry}
          />
        ) : worlds.length === 0 ? (
          <CollectionMessage
            icon={isLikedPage ? <Heart className="h-6 w-6" /> : <Clock3 className="h-6 w-6" />}
            title={emptyTitle}
            body={emptyBody}
            actionLabel="Explore Worlds"
            onAction={() => navigate("/home")}
          />
        ) : filteredWorlds.length === 0 ? (
          <CollectionMessage
            icon={<Search className="h-6 w-6" />}
            title="No matching worlds"
            body="Try a different world name, creator, genre, or tag."
            actionLabel="Clear search"
            onAction={() => setSearchTerm("")}
          />
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {filteredWorlds.map((world) => (
              <div key={world.id} className="min-w-0">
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
                <div className="mx-2 flex items-center gap-2 rounded-b-xl border border-t-0 border-white/[0.08] bg-[#10141d] px-3.5 py-3 text-[11px] text-[#858a98] shadow-[0_12px_30px_rgba(0,0,0,0.22)]">
                  {isLikedPage ? <CalendarDays className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                  <span className="truncate">
                    {isLikedPage
                      ? formatDate(world.updatedAt, "Updated")
                      : formatDate(world.lastViewedAt, "Viewed")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function CollectionMessage({
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mt-6 flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#141824]/60 to-[#0c0e17]/80 px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#8d74ff]/20 bg-[#8d74ff]/10 text-[#b59cff] shadow-[0_0_26px_rgba(141,116,255,0.14)]">
        {icon}
      </div>
      <h3 className="mt-5 text-lg font-bold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-[#9296a3]">{body}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.055] px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.09] cursor-pointer"
      >
        {actionLabel === "Explore Worlds" ? <Compass className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
        {actionLabel}
      </button>
    </div>
  );
}
