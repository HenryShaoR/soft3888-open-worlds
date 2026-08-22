import { Link } from "react-router-dom";
import { Bot, Boxes, Sparkles } from "lucide-react";

function LandingPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080a10] text-white">
      <div className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(circle_at_12%_18%,rgba(125,56,232,0.26),transparent_34%),radial-gradient(circle_at_88%_20%,rgba(49,185,200,0.16),transparent_30%),radial-gradient(circle_at_78%_78%,rgba(91,126,255,0.16),transparent_34%),linear-gradient(135deg,#080a10_0%,#111322_48%,#07090e_100%)]" />
      <div className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,transparent_20%,rgba(3,4,7,0.28)_72%,rgba(2,3,5,0.72)_100%)]" />

      <header className="relative z-10 mx-auto flex h-20 w-full max-w-7xl items-center justify-between px-6 lg:px-10">
        <Link to="/" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#865dff] to-[#36bdd0] text-lg font-black shadow-[0_8px_28px_rgba(54,189,208,0.22)]">
            O
          </span>
          <span className="text-xl font-bold text-[#f3f4f8]">OpenWorld</span>
        </Link>

        <nav className="flex items-center gap-3">
          <Link
            to="/login"
            className="rounded-lg border border-white/[0.10] px-4 py-2 text-sm font-semibold text-[#d8d5e6] transition hover:border-[#7f77ff]/50 hover:bg-white/[0.06] hover:text-white"
          >
            Login
          </Link>
          <Link
            to="/register"
            className="rounded-lg bg-gradient-to-r from-[#7d38e8] to-[#31b9c8] px-4 py-2 text-sm font-bold text-white shadow-[0_10px_28px_rgba(49,185,200,0.20)] transition hover:brightness-110"
          >
            Register
          </Link>
        </nav>
      </header>

      <section className="relative mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-7xl items-center px-6 pb-14 pt-4 lg:px-10">
        <div className="absolute bottom-0 left-8 right-8 -z-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

        <div className="relative z-10 grid w-full items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.045] px-3 py-2 text-xs font-semibold text-[#9ce7ef]">
              <Sparkles className="h-4 w-4" />
              AI-assisted world building
            </div>

            <h1 className="max-w-3xl text-4xl font-black leading-tight text-[#f4f2fb] md:text-6xl">
              Create richer world entities with{" "}
              <span className="bg-gradient-to-r from-[#a98dff] via-[#79a8f8] to-[#54d8df] bg-clip-text text-transparent">
                AI as your co-writer
              </span>
              .
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-7 text-[#a8adba] md:text-lg">
              Start with a rough idea for a character, faction, location, item,
              or event. OpenWorld helps turn it into a structured entity with
              names, traits, relationships, history, and details that fit the
              world you are building.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="rounded-lg bg-white px-5 py-3 text-sm font-bold text-[#0b0d13] transition hover:bg-[#e7e4f1]"
              >
                Start creating
              </Link>
              <Link
                to="/login"
                className="rounded-lg border border-white/[0.12] px-5 py-3 text-sm font-bold text-[#efedf8] transition hover:border-[#54d8df]/50 hover:bg-white/[0.06]"
              >
                Continue building
              </Link>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.10] bg-[#10131d]/80 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
            <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase text-[#7e8798]">
                  New entity draft
                </p>
                <h2 className="mt-1 text-xl font-bold text-[#f2effa]">
                  The Glass Cartographer
                </h2>
              </div>
              <Bot className="h-6 w-6 text-[#54d8df]" />
            </div>

            <div className="space-y-3 text-sm">
              {[
                ["Type", "Character"],
                ["Role", "Maps unstable borders between dream-realms"],
                ["AI suggestion", "Tie their memory loss to each map they finish"],
                ["World link", "Connected to the Moonwell Archive faction"],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.035] p-3"
                >
                  <p className="mb-1 text-xs font-bold text-[#8d94a3]">{label}</p>
                  <p className="leading-6 text-[#d9d6e5]">{value}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#17202a] p-3 text-sm text-[#9ce7ef]">
              <Boxes className="h-4 w-4 shrink-0" />
              <span>Generate, refine, and connect entities without losing your world logic.</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default LandingPage;
