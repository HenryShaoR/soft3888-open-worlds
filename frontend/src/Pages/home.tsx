import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { WorldCard } from "../Components/World/WorldCard";

export interface WorldItem {
  id: string;
  name: string;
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

const PLACEHOLDER_WORLDS: WorldItem[] = [
  {
    id: "world-1",
    name: "Aethelgard: The Shattered Realm",
    owner: "Person 1",
    category: "Fantasy",
    visibility: "Public",
    description:
      "A high-magic world of floating celestial archipelagos bound by ancient gravity runes, where aether-skiffs navigate elemental tempest rifts.",
    tags: ["Fantasy", "High Magic", "Airships", "Runic"],
    likes: "342",
    views: "1.4k",
    version: "v1.2",
    imageUrl:
      "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "world-2",
    name: "Neo-Babylon Orbital Arcology",
    owner: "Person 2",
    category: "Cyberpunk",
    visibility: "Public",
    description:
      "Drenched in holographic rain and corporate intrigue, Neo-Babylon towers fifty kilometers above Earth's poisoned atmosphere.",
    tags: ["Cyberpunk", "Dystopian", "Megacity", "Synth"],
    likes: "289",
    views: "2.1k",
    version: "v2.0",
    imageUrl:
      "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "world-3",
    name: "Whispering Sylva",
    owner: "Person 1",
    category: "High Magic",
    visibility: "Private",
    description:
      "An endless primeval forest interconnected by sentient fungal networks, bioluminescent spirits, and forbidden druidic enclaves.",
    tags: ["High Magic", "Nature", "Bioluminescent", "Druids"],
    likes: "95",
    views: "430",
    imageUrl:
      "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "world-4",
    name: "Aetheric Nebula & Sector 404",
    owner: "Person 4",
    category: "Sci-Fi",
    visibility: "Public",
    description:
      "Deep space research stations orbiting an unstable dying star that pulses with temporal radiation, warping time for those within its gravity well.",
    tags: ["Sci-Fi", "Space Opera", "Cosmic", "Time Travel"],
    likes: "512",
    views: "3.8k",
    imageUrl:
      "https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "world-5",
    name: "Sunken Monolith of Valthera",
    owner: "Person 5",
    category: "Post-Apocalyptic",
    visibility: "Public",
    description:
      "Centuries after the Great Deluge, scavengers and rival factions dive deep into the drowned ruins of a forgotten hyper-advanced civilization.",
    tags: ["Post-Apocalyptic", "Ruins", "Underwater", "Exploration"],
    likes: "174",
    views: "980",
    imageUrl:
      "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "world-6",
    name: "Abyssal Horizon: Dark Void",
    owner: "Person 6",
    category: "Cosmic",
    visibility: "Public",
    description:
      "The uncharted perimeter beyond known warp gates, where eldritch leviathans drift silently across derelict star dreadnoughts.",
    tags: ["Cosmic", "Mystery", "Void", "Horror"],
    likes: "420",
    views: "2.6k",
    imageUrl:
      "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80",
  },
];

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
  const [userId, setUserId] = useState<number | string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [profileError, setProfileError] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("All");
  const navigate = useNavigate();

  const activeWorldsCount = useMemo(
    () => PLACEHOLDER_WORLDS.filter((w) => w.owner === "Person 1").length,
    [],
  );

  useEffect(() => {
    const fetchUser = async () => {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

      try {
        const response = await fetch(`${API_URL}/users/me`, {
          method: "GET",
          credentials: "include",
        });

        if (response.status === 401) {
          navigate("/login");
          return;
        }

        if (!response.ok) {
          setProfileError("Could not load your profile.");
          return;
        }

        const data = await response.json();
        setUserId(data.user.user_id);
        setUsername(data.user.username);
        setProfileError("");
      } catch (error) {
        console.error("Failed to fetch session user:", error);
        setProfileError("Could not reach the backend.");
      }
    };

    fetchUser();
  }, [navigate]);

  // Filtered worlds for Explore section
  const exploreWorlds = useMemo(() => {
    if (selectedFilter === "All" || selectedFilter === "Trending" || selectedFilter === "Recently Updated" || selectedFilter === "Most Liked") {
      return PLACEHOLDER_WORLDS;
    }
    return PLACEHOLDER_WORLDS.filter(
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
              Good evening, {username ?? userId ?? "Creator"}!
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
            {profileError && (
              <p className="mt-3 text-sm font-medium text-[#ffb4b4]">
                {profileError}
              </p>
            )}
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
            onClick={() => navigate("/my-worlds")}
            className="text-sm font-semibold text-[#9b67ff] hover:text-[#b996ff] transition-colors cursor-pointer"
          >
            View all my worlds
          </button>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {PLACEHOLDER_WORLDS.slice(0, 3).map((world) => (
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
              onClick={() => navigate("/create-world")}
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
            onClick={() => navigate("/create-world")}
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
              onClick={() => navigate("/create-world")}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
