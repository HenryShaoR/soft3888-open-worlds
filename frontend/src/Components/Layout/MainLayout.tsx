import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth, useToast } from "../../Context";
import NotificationBell from "./NotificationBell";
import { ChatbotButton, type ChatbotButtonProps } from "../UI/ChatbotButton";
import { ChatbotContext } from "../../Context/Chatbot";
import type { AIProposal, ApplyMode } from "../../utils/aiChanges";

const SEARCHABLE_PATHS = new Set([
  "/home",
  "/search",
  "/worlds/liked",
  "/worlds/recent",
]);

export interface MainLayoutUser {
  userId: number | string | null;
  username: string | null;
}

export interface MainLayoutProps {
  children?: ReactNode;
  user?: MainLayoutUser | null;
  onSearch?: (query: string) => void;
  onCreateWorld?: () => void;
}

export default function MainLayout({
  children,
  user: initialUser,
  onSearch,
  onCreateWorld,
}: MainLayoutProps) {
  const location = useLocation();
  const [chatbot, setChatbot] = useState<{
    routeKey: string;
    configuration: ChatbotButtonProps;
  } | null>(null);
  const configureChatbot = useCallback((configuration: ChatbotButtonProps | null) => {
    setChatbot(configuration ? { routeKey: location.key, configuration } : null);
  }, [location.key]);
  const chatbotProps: ChatbotButtonProps = chatbot?.routeKey === location.key
    ? chatbot.configuration
    : {};
  const searchesCurrentPage = SEARCHABLE_PATHS.has(location.pathname);
  const locationKey = `${location.pathname}${location.search}`;
  const routeSearchTerm =
    searchesCurrentPage
      ? new URLSearchParams(location.search).get("search") ?? ""
      : "";
  const [searchDraft, setSearchDraft] = useState({
    source: locationKey,
    value: routeSearchTerm,
  });
  const searchTerm = searchDraft.source === locationKey ? searchDraft.value : routeSearchTerm;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { user: authUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const user: MainLayoutUser | null =
    initialUser !== undefined
      ? initialUser
      : authUser
        ? {
            userId: authUser.user_id,
            username: authUser.username,
          }
        : null;
  const isGuest = authUser?.is_guest === true;
  const isAuthenticatedUser = Boolean(user?.userId) && !isGuest;

  const openAIChange = (proposal: AIProposal, mode: ApplyMode) => {
    if (!isAuthenticatedUser) throw new Error("Log in to apply AI changes.");
    const context = chatbotProps.context ?? {};
    const worldId = context.world?.id;
    const destinations = {
      create_world: "/worlds/new",
      create_entity: worldId ? `/worlds/${worldId}/entities/new` : null,
      patch_world: worldId ? `/worlds/${worldId}/edit` : null,
      update_world: worldId ? `/worlds/${worldId}/edit` : null,
      patch_entity: worldId && context.entity?.id ? `/worlds/${worldId}/entities/${context.entity.id}/edit` : null,
      update_entity: worldId && context.entity?.id ? `/worlds/${worldId}/entities/${context.entity.id}/edit` : null,
      relation_creation: worldId && context.entity?.id ? `/worlds/${worldId}/entities/${context.entity.id}/edit` : null,
      relation_update: worldId && context.entity?.id ? `/worlds/${worldId}/entities/${context.entity.id}/edit` : null,
    };
    const destination = destinations[proposal.function as keyof typeof destinations];
    if (!destination) throw new Error("Open or save the relevant world or entity first, then apply this change.");
    navigate(destination, { state: { aiChange: {
      proposal: proposal.target !== "relation" && proposal.operation === "create" ? { ...proposal, base: null } : proposal,
      mode,
    } } });
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const query = searchTerm.trim();

    if (onSearch) {
      onSearch(query);
      return;
    }

    setIsMobileMenuOpen(false);
    // Let the destination URL become the source of truth, including when the
    // user later returns here with the browser back/forward buttons.
    setSearchDraft({ source: "", value: "" });
    const isCollection = location.pathname === "/worlds/liked" || location.pathname === "/worlds/recent";
    const targetPath = isCollection ? location.pathname : "/search";
    const nextParams = new URLSearchParams(
      location.pathname === targetPath ? location.search : "",
    );
    if (query) nextParams.set("search", query);
    else nextParams.delete("search");
    nextParams.delete("page");
    const nextQuery = nextParams.toString();
    navigate(`${targetPath}${nextQuery ? `?${nextQuery}` : ""}`);
  };

  const handleClearSearch = () => {
    if (!onSearch && searchesCurrentPage && location.search) {
      const nextParams = new URLSearchParams(location.search);
      nextParams.delete("search");
      nextParams.delete("page");
      const nextQuery = nextParams.toString();
      setSearchDraft({ source: "", value: "" });
      navigate(`${location.pathname}${nextQuery ? `?${nextQuery}` : ""}`, {
        replace: true,
      });
      return;
    }
    setSearchDraft({ source: locationKey, value: "" });
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  // A creator's own page is where their worlds live now, and a guest has no
  // such page, so they get the same nudge the create button gives.
  const handleMyWorlds = () => {
    if (!isAuthenticatedUser) {
      showToast("You are not logged in", "warning", 6000, {
        label: "Login",
        onClick: () => navigate("/login"),
      });
      return;
    }

    setIsMobileMenuOpen(false);
    navigate(`/users/${user?.userId}`);
  };

  const handleCreateWorld = () => {
    if (!isAuthenticatedUser) {
      showToast("You are not logged in", "warning", 6000, {
        label: "Login",
        onClick: () => navigate("/login"),
      });
      return;
    }

    if (onCreateWorld) {
      onCreateWorld();
    } else {
      navigate("/worlds/new");
    }
  };

  // A null destination means the entry needs an account: it renders as a button
  // that asks the visitor to log in rather than a link into nowhere.
  const navItems: { label: string; to: string | null }[] = [
    { label: "Explore", to: "/home" },
    { label: "My Worlds", to: isAuthenticatedUser ? `/users/${user?.userId}` : null },
    { label: "Liked", to: "/worlds/liked" },
    { label: "Recent", to: "/worlds/recent" },
  ];

  const navLinkClass = (isActive: boolean) =>
    `rounded-lg px-4 py-2 transition duration-150 ${
      isActive ? "bg-white/[0.08] text-white" : "hover:bg-white/[0.06] hover:text-white"
    }`;

  const mobileNavLinkClass = (isActive: boolean) =>
    `rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
      isActive
        ? "bg-white/[0.08] text-white"
        : "text-[#8e93a0] hover:bg-white/[0.06] hover:text-white"
    }`;

  const userInitial = user?.username
    ? user.username.charAt(0).toUpperCase()
    : user?.userId
      ? String(user.userId)
      : "?";

  return (
    <div className="min-h-screen bg-[#090c12] text-[#ececf2]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#090c12]/90 backdrop-blur-xl transition-colors">
        <div className="mx-auto flex h-20 max-w-[1500px] items-center justify-between gap-4 px-6 lg:px-10">
          {/* Logo & Navigation */}
          <div className="flex items-center gap-8">
            <Link to="/home" aria-label="OpenWorld home" className="flex shrink-0 items-center gap-3 transition hover:opacity-90">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#865dff] to-[#36bdd0] text-lg font-black text-white shadow-[0_4px_16px_rgba(134,93,255,0.35)]">
                O
              </span>
              <span className="hidden text-xl font-bold tracking-tight text-[#f3f4f8] sm:inline">
                OpenWorld
              </span>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden items-center gap-1 text-sm font-semibold text-[#8e93a0] lg:flex">
              {navItems.map((item) =>
                item.to ? (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    end={item.to === "/home"}
                    className={({ isActive }) => navLinkClass(isActive)}
                  >
                    {item.label}
                  </NavLink>
                ) : (
                  <button
                    key={item.label}
                    type="button"
                    onClick={handleMyWorlds}
                    className={`cursor-pointer ${navLinkClass(false)}`}
                  >
                    {item.label}
                  </button>
                ),
              )}
            </nav>
          </div>

          {/* Center Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden flex-1 max-w-[480px] items-center lg:flex"
          >
            <div className="relative w-full">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#727783]">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
              </div>

              <input
                type="text"
                aria-label="Search worlds in header"
                value={searchTerm}
                onChange={(e) =>
                  setSearchDraft({ source: locationKey, value: e.target.value })
                }
                placeholder="Search world names and tags..."
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-2.5 pl-10 pr-10 text-sm text-[#ececf2] placeholder-[#727783] outline-none transition duration-200 focus:border-[#8d74ff]/50 focus:bg-white/[0.07] focus:ring-2 focus:ring-[#8d74ff]/20"
              />

              {searchTerm && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs text-[#8e93a0] hover:text-white"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </form>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <Link
              to="/search"
              aria-label="Open world search"
              onClick={() => setIsMobileMenuOpen(false)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-[#aaa9bb] transition hover:bg-white/[0.08] hover:text-white lg:hidden"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </Link>
            {isAuthenticatedUser ? (
              <>
                {/* Notification Bell */}
                <NotificationBell />

                {/* Create World Button */}
                <button
                  type="button"
                  onClick={handleCreateWorld}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] px-5 py-2.5 text-sm font-bold text-white shadow-[0_10px_30px_rgba(125,56,232,0.30)] transition duration-200 hover:from-[#8a4af0] hover:to-[#9e5bff] hover:shadow-[0_12px_35px_rgba(125,56,232,0.45)] active:scale-[0.98] cursor-pointer"
                >
                  <span>+</span>
                  <span>Create World</span>
                </button>

                {/* User Profile Avatar with Hover Dropdown */}
                <div className="relative group py-2">
                  <button
                    type="button"
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#4e89ff]/50 bg-gradient-to-tr from-[#254ea3] to-[#3b72de] text-sm font-bold text-white shadow-inner transition hover:border-[#7ca7ff] focus:outline-none focus:ring-2 focus:ring-[#4e89ff]/50"
                    title={user?.username ?? "User profile"}
                    aria-label="User profile menu"
                  >
                    {userInitial}
                  </button>

                  {/* User Dropdown Menu (reveals on hover/focus) */}
                  <div className="invisible absolute right-0 top-full z-50 w-56 pt-1.5 opacity-0 pointer-events-none transition-all duration-200 ease-out group-hover:visible group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
                    <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#12151e] p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl">
                      <div className="border-b border-white/[0.07] px-3.5 py-3">
                        <p className="text-xs font-semibold text-[#8e93a0]">Signed in as</p>
                        <p className="truncate text-sm font-bold text-[#f0eef5]">
                          {user?.username ?? `User #${user?.userId ?? "Guest"}`}
                        </p>
                      </div>

                      <div className="py-1">
                        <Link
                          to="/profile"
                          className="flex w-full items-center rounded-lg px-3.5 py-2 text-xs font-semibold text-[#d4d1e0] transition hover:bg-white/[0.07] hover:text-white"
                        >
                          My Profile
                        </Link>
                        <button
                          type="button"
                          onClick={handleMyWorlds}
                          className="flex w-full cursor-pointer items-center rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-[#d4d1e0] transition hover:bg-white/[0.07] hover:text-white"
                        >
                          My Worlds
                        </button>
                      </div>

                      <div className="border-t border-white/[0.07] pt-1">
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full cursor-pointer items-center rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-[#ff8080] transition hover:bg-red-500/10 hover:text-[#ff9999]"
                        >
                          Log out
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <nav className="hidden items-center gap-3 sm:flex">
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
            )}

            {/* Mobile Menu Toggle Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-[#aaa9bb] transition hover:bg-white/[0.08] hover:text-white lg:hidden"
              aria-label="Toggle navigation menu"
              aria-expanded={isMobileMenuOpen}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {isMobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {isMobileMenuOpen && (
          <div className="border-t border-white/[0.07] bg-[#0c0f17] px-6 py-4 lg:hidden">
            {/* Mobile Search */}
            <form onSubmit={handleSearchSubmit} className="mb-4">
              <div className="relative w-full">
                <input
                  type="text"
                  aria-label="Search worlds in mobile menu"
                  value={searchTerm}
                  onChange={(e) =>
                    setSearchDraft({ source: locationKey, value: e.target.value })
                  }
                  placeholder="Search worlds..."
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-2.5 pl-4 pr-10 text-sm text-[#ececf2] placeholder-[#727783] outline-none"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs text-[#8e93a0] hover:text-white"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>
            </form>

            {/* Mobile Navigation Links */}
            <div className="flex flex-col gap-1">
              {navItems.map((item) =>
                item.to ? (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    end={item.to === "/home"}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={({ isActive }) => mobileNavLinkClass(isActive)}
                  >
                    {item.label}
                  </NavLink>
                ) : (
                  <button
                    key={item.label}
                    type="button"
                    onClick={handleMyWorlds}
                    className={`cursor-pointer text-left ${mobileNavLinkClass(false)}`}
                  >
                    {item.label}
                  </button>
                ),
              )}
            </div>

            <div className="mt-4 border-t border-white/[0.07] pt-3 sm:hidden">
              {isAuthenticatedUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleCreateWorld();
                  }}
                  className="w-full rounded-xl bg-gradient-to-r from-[#7d38e8] to-[#9247ff] py-2.5 text-sm font-bold text-white shadow-md cursor-pointer"
                >
                  + Create World
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    to="/login"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="rounded-lg border border-white/[0.10] px-4 py-2.5 text-center text-sm font-semibold text-[#d8d5e6] transition hover:border-[#7f77ff]/50 hover:bg-white/[0.06] hover:text-white"
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="rounded-lg bg-gradient-to-r from-[#7d38e8] to-[#31b9c8] px-4 py-2.5 text-center text-sm font-bold text-white shadow-[0_10px_28px_rgba(49,185,200,0.20)] transition hover:brightness-110"
                  >
                    Register
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Page Content Body */}
      <main className="w-full">
        <ChatbotContext.Provider value={configureChatbot}>
          {children ?? <Outlet context={{ user, userId: user?.userId, username: user?.username }} />}
        </ChatbotContext.Provider>
      </main>
      <ChatbotButton key={location.key} {...chatbotProps} context={{ ...chatbotProps.context, page: location.pathname }} onApply={openAIChange} />
    </div>
  );
}
