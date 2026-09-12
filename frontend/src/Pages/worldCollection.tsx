import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Clock3,
  Compass,
  Heart,
  RefreshCw,
  Search,
} from "lucide-react";

import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { useAuth } from "../Context";
import { compactNumber } from "../utils/number";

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

function wasViewedWithinLastWeek(world: CollectionWorld): boolean {
  if (!world.lastViewedAt) return false;
  const viewedAt = new Date(world.lastViewedAt).getTime();
  if (Number.isNaN(viewedAt)) return false;
  return viewedAt >= Date.now() - 7 * 24 * 60 * 60 * 1_000;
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

    fetch(`${API_URL}/worlds?${params.toString()}`, {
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
  const emptyTitle = isLikedPage ? "No liked worlds yet" : "No recent worlds";
  const emptyBody = isLikedPage
    ? "Explore the community and tap the heart on any realm you want to keep close."
    : "Worlds you open will appear here for seven days, making it easy to continue exploring.";

  return (
    <div className="mx-auto max-w-[1500px] px-6 lg:px-10">
      <section className="py-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#f1f1f6]">{isLikedPage ? "Your favourites" : "Pick up where you left off"}</h2>
            <p className="mt-1 text-xs text-[#858a98]">
              {isLoading ? "Loading worlds…" : `${filteredWorlds.length} ${filteredWorlds.length === 1 ? "world" : "worlds"} shown`}
            </p>
          </div>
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
