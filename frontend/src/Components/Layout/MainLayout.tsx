import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth, useToast } from "../../Context";
import NotificationBell from "./NotificationBell";
import { ChatbotButton, type ChatbotButtonProps } from "../UI/ChatbotButton";
import { ChatbotContext } from "../../Context/Chatbot";
import type { AIProposal, ApplyMode } from "../../utils/aiChanges";
import { WorldSearchAutocomplete } from "../World/WorldSearchAutocomplete";
import { parseSearchParams } from "../../utils/worldSearch";
import { UserAvatar } from "../UI/UserAvatar";
import Logo from "../../assets/react.svg";
import { apiMutate } from "../../utils/apiCache";
import { createAIWriteSession } from "../../utils/aiWriteSession";
import { applyAIProposalAction } from "../../utils/aiProposalActions";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const SEARCHABLE_PATHS = new Set([
  "/home",
  "/search",
  "/worlds/liked",
  "/worlds/recent",
]);

function notifyWorldContentChanged(worldId: string) {
  window.dispatchEvent(new CustomEvent("openworld:world-content-changed", { detail: { worldId } }));
}

function isSearchablePath(pathname: string): boolean {
  return SEARCHABLE_PATHS.has(pathname) || /^\/users\/[^/]+$/.test(pathname);
}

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
  const aiWrites = useMemo(() => ({ routeKey: location.key, save: createAIWriteSession() }), [location.key]);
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
  const searchesCurrentPage = isSearchablePath(location.pathname);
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
  const { user: authUser, logout, isLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const searchCriteria = useMemo(
    () => parseSearchParams(new URLSearchParams(location.search)),
    [location.search],
  );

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

  const openAIChange = async (proposal: AIProposal, mode: ApplyMode) => {
    if (!isAuthenticatedUser) throw new Error("Log in to apply AI changes.");
    await applyAIProposalAction(proposal, mode, {
      apiUrl: API_URL, context: chatbotProps.context ?? {}, versionContext: chatbotProps.versionContext,
      saveWorld: apiMutate, saveVersioned: aiWrites.save, navigate,
      notifyWorldChanged: notifyWorldContentChanged, showToast,
    });
  };

  const executeSearch = (queryText: string) => {
    const query = queryText.trim();

    if (onSearch) {
      onSearch(query);
      return;
    }

    setIsMobileMenuOpen(false);
    // Let the destination URL become the source of truth, including when the
    // user later returns here with the browser back/forward buttons.
    setSearchDraft({ source: "", value: "" });
    const isCurrentPage =
      location.pathname === "/worlds/liked" ||
      location.pathname === "/worlds/recent" ||
      /^\/users\/[^/]+$/.test(location.pathname);
    const targetPath = isCurrentPage ? location.pathname : "/search";
    const nextParams = new URLSearchParams(
      location.pathname === targetPath ? location.search : "",
    );
    if (query) nextParams.set("search", query);
    else nextParams.delete("search");
    nextParams.delete("page");
    const nextQuery = nextParams.toString();
    navigate(`${targetPath}${nextQuery ? `?${nextQuery}` : ""}`);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    executeSearch(searchTerm);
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
  const handleNavRequiresAuth = (label: string) => {
    if (!isAuthenticatedUser) {
      showToast("You are not logged in", "warning", 6000, {
        label: "Login",
        onClick: () => navigate("/login"),
      });
      return;
    }

    setIsMobileMenuOpen(false);
    if (label === "AI History") {
      navigate("/conversations");
    } else {
      navigate(`/users/${user?.userId}`);
    }
  };

  const handleMyWorlds = () => handleNavRequiresAuth("My Worlds");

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
      const isEditWorldPage = /^\/worlds\/[^/]+\/edit\/?$/.test(location.pathname);
      if (isEditWorldPage) {
        window.location.href = "/worlds/new";
      } else {
        navigate("/worlds/new");
      }
    }
  };

  // A null destination means the entry needs an account: it renders as a button
  // that asks the visitor to log in rather than a link into nowhere.
  const navItems: { label: string; to: string | null }[] = [
    { label: "Explore", to: "/home" },
    { label: "My Worlds", to: isAuthenticatedUser ? `/users/${user?.userId}` : null },
    { label: "Liked", to: "/worlds/liked" },
    { label: "Recent", to: "/worlds/recent" },
    { label: "AI History", to: isAuthenticatedUser ? "/conversations" : null },
  ];

  const navLinkClass = (isActive: boolean) =>
    `rounded-lg px-4 py-2 transition duration-150 ${isActive ? "bg-white/[0.08] text-white" : "hover:bg-white/[0.06] hover:text-white"
    }`;

  const mobileNavLinkClass = (isActive: boolean) =>
    `rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${isActive
      ? "bg-white/[0.08] text-white"
      : "text-text-muted hover:bg-white/[0.06] hover:text-white"
    }`;

  return (
    <div className="min-h-screen bg-surface-base text-text-primary">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-border-subtle bg-surface-base/90 backdrop-blur-xl transition-colors">
        <div className="mx-auto flex h-20 max-w-7xl 2xl:max-w-screen-2xl items-center justify-between gap-4 px-6 lg:px-10">
          {/* Logo & Navigation */}
          <div className="flex items-center gap-8">
            <Link to="/home" aria-label="OpenWorld home" className="flex shrink-0 items-center gap-3 transition hover:opacity-90">
              <img src={Logo} alt="Logo" className="w-10 h-10" />
              <span className="hidden text-xl font-bold tracking-tight text-text-primary sm:inline">
                OpenWorld
              </span>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden items-center gap-1 text-sm font-semibold text-text-muted lg:flex">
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
                    onClick={() => handleNavRequiresAuth(item.label)}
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
            className="hidden flex-1 max-w-lg items-center lg:flex"
          >
            <WorldSearchAutocomplete
              value={searchTerm}
              criteria={searchCriteria}
              apiUrl={API_URL}
              enabled={!isLoading}
              ariaLabel="Search worlds in header"
              inputClassName="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder-text-subtle outline-none transition duration-200 focus:border-brand-primary/50 focus:bg-white/[0.07] focus:ring-2 focus:ring-brand-primary/20 [&::-webkit-search-cancel-button]:appearance-none"
              placeholder="Search world names and tags..."
              onChange={(value) =>
                setSearchDraft({ source: locationKey, value })
              }
              onSelect={executeSearch}
              onClear={handleClearSearch}
            />
          </form>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <Link
              to="/search"
              aria-label="Open world search"
              onClick={() => setIsMobileMenuOpen(false)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-text-muted transition hover:bg-white/[0.08] hover:text-white lg:hidden"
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
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-brand-400 px-5 py-2.5 text-sm font-bold text-white shadow-brand-glow transition duration-200 hover:from-brand-500 hover:to-brand-300 hover:shadow-brand-glow-lg active:scale-[0.98] cursor-pointer"
                >
                  <span>+</span>
                  <span>Create World</span>
                </button>

                {/* User Profile Avatar with Hover Dropdown */}
                <div className="relative group py-2">
                  <button
                    type="button"
                    className="h-10 w-10 cursor-pointer rounded-full transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-avatar-400/50"
                    title={user?.username ?? "User profile"}
                    aria-label="User profile menu"
                  >
                    <UserAvatar username={user?.username} userId={user?.userId} />
                  </button>

                  {/* User Dropdown Menu (reveals on hover/focus) */}
                  <div className="invisible absolute right-0 top-full z-50 w-56 pt-1.5 opacity-0 pointer-events-none transition-all duration-200 ease-out group-hover:visible group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
                    <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface-card p-1.5 shadow-2xl backdrop-blur-2xl">
                      <div className="border-b border-border-subtle px-3.5 py-3">
                        <p className="text-xs font-semibold text-text-muted">Signed in as</p>
                        <p className="truncate text-sm font-bold text-text-primary">
                          {user?.username ?? `User #${user?.userId ?? "Guest"}`}
                        </p>
                      </div>

                      <div className="py-1">
                        <Link
                          to="/profile"
                          className="flex w-full items-center rounded-lg px-3.5 py-2 text-xs font-semibold text-text-secondary transition hover:bg-white/[0.07] hover:text-white"
                        >
                          My Profile
                        </Link>
                        <button
                          type="button"
                          onClick={handleMyWorlds}
                          className="flex w-full cursor-pointer items-center rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-text-secondary transition hover:bg-white/[0.07] hover:text-white"
                        >
                          My Worlds
                        </button>
                      </div>

                      <div className="border-t border-border-subtle pt-1">
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full cursor-pointer items-center rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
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
                  className="rounded-lg border border-white/[0.10] px-4 py-2 text-sm font-semibold text-text-secondary transition hover:border-brand-primary/50 hover:bg-white/[0.06] hover:text-white"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-gradient-to-r from-brand-600 to-cyan-500 px-4 py-2 text-sm font-bold text-white shadow-cyan-glow transition hover:brightness-110"
                >
                  Register
                </Link>
              </nav>
            )}

            {/* Mobile Menu Toggle Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-text-muted transition hover:bg-white/[0.08] hover:text-white lg:hidden"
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
          <div className="border-t border-border-subtle bg-surface-card px-6 py-4 lg:hidden">
            {/* Mobile Search */}
            <form onSubmit={handleSearchSubmit} className="mb-4">
              <WorldSearchAutocomplete
                value={searchTerm}
                criteria={searchCriteria}
                apiUrl={API_URL}
                enabled={!isLoading}
                ariaLabel="Search worlds in mobile menu"
                inputClassName="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder-text-subtle outline-none [&::-webkit-search-cancel-button]:appearance-none"
                placeholder="Search worlds..."
                onChange={(value) =>
                  setSearchDraft({ source: locationKey, value })
                }
                onSelect={executeSearch}
                onClear={handleClearSearch}
              />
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
                    onClick={() => handleNavRequiresAuth(item.label)}
                    className={`cursor-pointer text-left ${mobileNavLinkClass(false)}`}
                  >
                    {item.label}
                  </button>
                ),
              )}
            </div>

            <div className="mt-4 border-t border-border-subtle pt-3 sm:hidden">
              {isAuthenticatedUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleCreateWorld();
                  }}
                  className="w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-400 py-2.5 text-sm font-bold text-white shadow-md cursor-pointer"
                >
                  + Create World
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    to="/login"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="rounded-lg border border-white/[0.10] px-4 py-2.5 text-center text-sm font-semibold text-text-secondary transition hover:border-brand-primary/50 hover:bg-white/[0.06] hover:text-white"
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="rounded-lg bg-gradient-to-r from-brand-600 to-cyan-500 px-4 py-2.5 text-center text-sm font-bold text-white shadow-cyan-glow transition hover:brightness-110"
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
