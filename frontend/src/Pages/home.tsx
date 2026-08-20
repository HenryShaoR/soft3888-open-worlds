import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { WorldCard } from "../Components/World/WorldCard";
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

export default function HomePage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const { user, isLoading } = useAuth();
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [allWorlds, setAllWorlds] = useState<WorldItem[]>([]);
  const [myWorlds, setMyWorlds] = useState<WorldItem[]>([]);
  const navigate = useNavigate();

  // FIXME: use /users/{userId}/world-count
  const activeWorldsCount = useMemo(
    () => myWorlds.filter((w: WorldItem) => w.creatorId === user!.user_id).length,
    [myWorlds],
  );

  const formatViewCount = (views: number) => {
    if (views >= 1_000_000) {
      return `${(views / 1_000_000).toFixed(1)}m`
    }
    if (views >= 1_000) {
      return `${(views / 1_000).toFixed(1)}k`
    }
    return `${views}`
  }

  const formatWorld = (world: any): WorldItem => ({
    id: world.world_id,
    name: world.name,
    creatorId: world.creator_id,
    owner: world.username,
    category: world.genre,
    visibility: world.is_private ? "Private" : "Public",
    description: world.description,
    tags: world.tags,
    likes: world.likes,
    views: formatViewCount(world.views),
    imageUrl: world.image_url,
    version: world.version_name,
  });

  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/login");
    }
  }, [isLoading, user, navigate]);

  useEffect(() => {
    fetch(`${API_URL}/worlds`, {
      credentials: "include"
    })
    .then(data => data.json())
    .then(worlds => {
      setAllWorlds(worlds["worlds"].map(formatWorld));
    });


    fetch(`${API_URL}/worlds?creator_id=${user!.user_id}&order_by=["created_at"]`, {
      credentials: "include"
    })
    .then(data => data.json())
    .then(worlds => {
      setMyWorlds(worlds["worlds"].map(formatWorld));
    });
  }, []);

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
        w.category.toLowerCase() === selectedFilter.toLowerCase() ||
        w.tags.some((t) => t.toLowerCase() === selectedFilter.toLowerCase()),
    );
  }, [selectedFilter]);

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

        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {allWorlds.slice(0, 3).map((world) => (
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
        </div>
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

        {/* World Grid */}
        <div className="mt-7 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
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
        </div>
      </section>
    </div>
  );
}
