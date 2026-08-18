import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

type World = {
  name: string;
  owner: string;
  category: string;
  visibility: "Public" | "Private";
  summary: string;
  likes: string;
};

const worlds: World[] = [
  {
    name: "World 1",
    owner: "Person 1",
    category: "Category 1",
    visibility: "Public",
    summary: "World 1 created by Person 1",
    likes: "123"
  },
  {
    name: "World 2",
    owner: "Person 2",
    category: "Category 2",
    visibility: "Public",
    summary: "World 2 created by Person 2",
    likes: "123"
  },
  {
    name: "World 3",
    owner: "Person 3",
    category: "Category 3",
    visibility: "Private",
    summary: "World 3 created by Person 3",
    likes: "123"
  },
  {
    name: "World 4",
    owner: "Person 4",
    category: "Category 4",
    visibility: "Public",
    summary: "World 4 created by Person 4",
    likes: "123"
  },
  {
    name: "World 5",
    owner: "Person 5",
    category: "Category 5",
    visibility: "Public",
    summary: "World 5 created by Person 5",
    likes: "123"
  },
  {
    name: "World 6",
    owner: "Person 6",
    category: "Category 6",
    visibility: "Public",
    summary: "World 6 created by Person 6",
    likes: "123"
  },
];

// Function used to render each world card in the list of worlds.
function WorldCard({ world }: { world: World }) {
  return (
    <article
      tabIndex={0}
      className="
        group relative overflow-hidden rounded-[14px]
        border border-white/[0.08]
        bg-[#10131a]
        shadow-[0_12px_38px_rgba(0,0,0,0.24)]
        outline-none transition duration-300
        hover:-translate-y-1 hover:border-white/[0.16]
        focus-visible:-translate-y-1 focus-visible:border-[#8d74ff]/60
      "
    >
      <div className="relative h-44 bg-[#151922] md:h-48">
        <div className="absolute left-3 top-3 rounded-full border border-white/10 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-[#d9d6e2]">
          {world.category}
        </div>

        <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 text-center">
          <div className="mx-auto flex h-24 max-w-[150px] items-center justify-center rounded-[10px] border border-white/[0.12] bg-black/20 px-4 text-[10px] font-semibold uppercase leading-4 tracking-[0.12em] text-white/62 shadow-inner">
            [PLACEHOLDER FOR KNOWLEDGE GRAPH]
          </div>
        </div>

        <div
          className="
            absolute inset-0 flex translate-y-5 flex-col justify-end
            bg-[#070910]/92 p-4 opacity-0
            transition duration-300
            group-hover:translate-y-0 group-hover:opacity-100
            group-focus-visible:translate-y-0 group-focus-visible:opacity-100
          "
        >
          <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="rounded-full bg-white/[0.08] px-2.5 py-1 font-semibold text-[#d7d2e2]">
              {world.owner}
            </span>
            <span className="rounded-full bg-white/[0.08] px-2.5 py-1 font-semibold text-[#d7d2e2]">
              {world.likes} likes
            </span>
          </div>

          <p className="text-xs leading-5 text-[#c3c0ca]">{world.summary}</p>
        </div>
      </div>

      <div className="flex min-h-[58px] items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-[#f0eef5]">
            {world.name}
          </h3>
        </div>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            world.visibility === "Public"
              ? "bg-white/[0.08] text-[#d7d2e2]"
              : "bg-white/[0.07] text-[#b4afbf]"
          }`}
        >
          {world.visibility}
        </span>
      </div>
    </article>
  );
}

export default function HomePage() {
  const [userId, setUserId] = useState<number | string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [profileError, setProfileError] = useState("");
  const navigate = useNavigate();

  const activeWorlds = useMemo(
    () => worlds.filter((world) => world.owner === "Person 1").length,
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

  return (
    <main className="min-h-screen bg-[#090c12] text-[#ececf2]">
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#090c12]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-[1500px] items-center gap-6 px-6 lg:px-10">
          <a href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#865dff] to-[#36bdd0] text-lg font-black">
              O
            </span>
            <span className="text-xl font-bold text-[#f3f4f8]">OpenWorld</span>
          </a>

          <nav className="hidden items-center gap-1 text-sm font-semibold text-[#8e93a0] md:flex">
            {["Explore", "My Worlds", "Liked", "Recent"].map((item) => (
              <a
                key={item}
                href="/"
                className={`rounded-lg px-4 py-2 transition hover:bg-white/[0.06] hover:text-white ${
                  item === "Explore" ? "bg-white/[0.08] text-white" : ""
                }`}
              >
                {item}
              </a>
            ))}
          </nav>

          <div className="ml-auto hidden w-full max-w-[520px] items-center rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-sm text-[#727783] lg:flex">
            Search worlds, themes and more...
          </div>

          <button className="ml-auto rounded-xl bg-[#7d38e8] px-5 py-3 text-sm font-bold text-white shadow-[0_12px_35px_rgba(125,56,232,0.30)] transition hover:bg-[#8a4af0] lg:ml-0">
            + Create World
          </button>

          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#4e89ff]/50 bg-[#315fba] text-sm font-bold">
            {userId ?? "..."}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] px-6 py-10 lg:px-10">
        <section className="overflow-hidden rounded-[18px] border border-white/[0.08] bg-[linear-gradient(110deg,#21104a_0%,#15174d_48%,#092126_100%)] px-7 py-8 shadow-[0_24px_80px_rgba(0,0,0,0.30)] md:px-10">
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-3xl font-bold text-white md:text-4xl">
                Good evening, {username ?? userId ?? "..."}!
              </h1>
              <p className="mt-4 text-base text-[#aaa9bb]">
                You have{" "}
                <span className="font-semibold text-[#b59cff]">
                  {activeWorlds} worlds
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

        <section className="mt-12">
          <div className="mb-6 flex items-center justify-between gap-4">
            <h2 className="text-2xl font-bold text-[#f2f2f6]">
              Continue Building
            </h2>
            <a href="/" className="text-sm font-semibold text-[#9b67ff] hover:text-[#b996ff]">
              View all my worlds
            </a>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {worlds.slice(0, 3).map((world) => (
              <WorldCard key={world.name} world={world} />
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-bold text-[#f2f2f6]">Explore Worlds</h2>

          <div className="mt-6 flex flex-wrap gap-2">
            {[
              "Trending",
              "Recently Updated",
              "Most Liked",
              "Fantasy",
              "Sci-Fi",
              "Cyberpunk",
              "Horror",
              "Historical",
              "Custom",
            ].map((filter) => (
              <button
                key={filter}
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                  filter === "Trending"
                    ? "border-[#8a52ff] bg-[#8a52ff]/14 text-[#b795ff]"
                    : "border-white/[0.09] bg-transparent text-[#858a96] hover:border-white/[0.16] hover:text-white"
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {worlds.slice(3).map((world) => (
              <WorldCard key={world.name} world={world} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
