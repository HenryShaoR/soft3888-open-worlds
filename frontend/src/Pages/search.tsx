import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../Context";
import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { CATEGORIES, DEFAULT_PRESET_TAGS } from "../Components/World/worldConstants";
import {
  createSearchParams,
  explainWorldSearchMatch,
  fetchWorldSearch,
  MAX_SEARCH_PAGE,
  parseSearchParams,
  SearchRequestError,
  type SearchCriteria,
  type SearchSort,
  type SearchWorld,
} from "../utils/worldSearch";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
const fieldClass = "rounded-xl border border-white/[0.12] bg-surface-card px-3.5 py-3 text-sm text-text-primary outline-none placeholder:text-text-subtle focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20";
const actionClass = "inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.15] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary";

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const criteria = parseSearchParams(searchParams);
  const source = createSearchParams(criteria).toString();
  const [draft, setDraft] = useState({ source, criteria });
  const fields = draft.source === source ? draft.criteria : criteria;
  const { user, isLoading } = useAuth();
  const [subtitle, setSubtitle] = useState("Loading worlds...");

  function updateField(field: "search" | "genre" | "tag", value: string) {
    setDraft({ source, criteria: { ...fields, [field]: value } });
  }

  function applySearch(next: SearchCriteria) {
    const nextParams = createSearchParams({ ...next, page: 1 });
    const normalised = parseSearchParams(nextParams);
    setDraft({ source: nextParams.toString(), criteria: normalised });
    setSearchParams(nextParams);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    applySearch(fields);
  }
  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 pb-9 pt-6 lg:px-10">
      <form role="search" aria-label="World search" onSubmit={handleSubmit} className="pb-6 border-b border-white/[0.15]">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto]">
          <label className="block text-xs font-medium text-text-secondary">
            Genre
            <input
              name="genre"
              list="search-genres"
              value={fields.genre}
              onChange={(event) => updateField("genre", event.target.value)}
              placeholder="All genres"
              className={`${fieldClass} mt-2 w-full`}
            />
            <datalist id="search-genres">
              {CATEGORIES.filter((genre) => genre !== "Custom").map((genre) => <option key={genre} value={genre} />)}
            </datalist>
          </label>
          <label className="block text-xs font-medium text-text-secondary">
            Tag or theme
            <input
              name="tag"
              list="search-tags"
              value={fields.tag}
              onChange={(event) => updateField("tag", event.target.value)}
              placeholder="Choose or type a tag"
              className={`${fieldClass} mt-2 w-full`}
            />
            <datalist id="search-tags">
              {DEFAULT_PRESET_TAGS.map((tag) => <option key={tag} value={tag} />)}
            </datalist>
          </label>
          <button type="submit" className={`${actionClass} py-3 cursor-pointer`}>Apply filters</button>
          <button type="button" onClick={() => applySearch({ ...criteria, genre: "", tag: "" })} className={`${actionClass} py-3 cursor-pointer`}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Clear filters
          </button>
        </div>
      </form>

      <section aria-labelledby="search-results-title" className="mt-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between ">
          <div className="flex flex-col">
            <h2 id="search-results-title" className="break-words text-xl font-bold text-white">
              {criteria.search ? `Results for “${criteria.search}”` : "Explore worlds"}
            </h2>
            <p role="status" className="mb-4 text-sm text-text-muted">
              {subtitle}
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-3 whitespace-nowrap text-sm text-text-muted mb-4">
            Sort by
            <select
              value={criteria.sort}
              onChange={(event) => applySearch({ ...criteria, sort: event.target.value as SearchSort })}
              className={`${fieldClass} w-auto`}
            >
              <option value="relevance">Relevance</option>
              <option value="updated">Recently updated</option>
              <option value="likes">Most liked</option>
              <option value="views">Most viewed</option>
              <option value="name">Name: A–Z</option>
            </select>
          </label>
        </div>

        {isLoading ? <SearchLoading /> : !user ? (
          <SearchMessage title="Start exploring" body="Sign in or continue as a guest to search the worlds available to you.">
            <Link to="/login" className={actionClass}>Sign in or continue as guest</Link>
          </SearchMessage>
        ) : (
          <SearchResults
            key={`${String(user.user_id)}:${Boolean(user.is_guest)}:${source}`}
            criteria={criteria}
            setSubtitle={setSubtitle}
          />
        )}
      </section>
    </div>
  );
}

type ResultsState =
  | { status: "loading" }
  | { status: "error"; message: string; needsSession: boolean }
  | { status: "ready"; worlds: SearchWorld[]; hasMore: boolean };

function SearchResults({ criteria, setSubtitle }: { criteria: SearchCriteria, setSubtitle: (subtitle: string) => void }) {
  const [state, setState] = useState<ResultsState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  // A primitive key avoids refetching when only the search form draft changes.
  const query = createSearchParams(criteria).toString();

  useEffect(() => {
    const controller = new AbortController();
    fetchWorldSearch(API_URL, parseSearchParams(new URLSearchParams(query)), controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setState({ status: "ready", ...result });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Your search could not be loaded. Please try again.",
          needsSession: error instanceof SearchRequestError && error.status === 401,
        });
      });
    return () => controller.abort();
  }, [query, attempt]);

  useEffect(() => {
    if (state.status === "ready") {
      if (state.worlds.length > 0) {
        setSubtitle(
          `${state.worlds.length} ${state.worlds.length === 1 ? "world" : "worlds"} on this page${state.hasMore ? " · More results available" : ""
          }`,
        );
      } else {
        setSubtitle(criteria.page > 1 ? "No more results on this page" : "No matching worlds");
      }
    } else if (state.status === "loading") {
      setSubtitle("Loading worlds...");
    } else if (state.status === "error") {
      setSubtitle(state.message);
    }
  }, [state, criteria.page, setSubtitle]);

  const pageLink = (page: number) => `/search?${createSearchParams({ ...criteria, page })}`;

  if (state.status === "loading") return <SearchLoading />;
  if (state.status === "error") return (
    <SearchMessage title={state.needsSession ? "Your session has expired" : "We couldn’t load your search"} body={state.message} isError>
      {state.needsSession ? <Link to="/login" className={actionClass}>Sign in or continue as guest</Link> : (
        <button type="button" onClick={() => { setState({ status: "loading" }); setAttempt((value) => value + 1); }} className={actionClass}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Try again
        </button>
      )}
    </SearchMessage>
  );
  if (!state.worlds.length) return (
    <SearchMessage
      title={criteria.page > 1 ? "No more results on this page" : "No matching worlds"}
      body={criteria.page > 1 ? "Results may have changed. Return to the first page to see the latest matches." : "Try another keyword or remove a filter. Search matches world names and tags."}
    >
      <Link to={criteria.page > 1 ? pageLink(1) : "/search"} className={actionClass}>
        {criteria.page > 1 ? "Back to first page" : "Clear search and filters"}
      </Link>
    </SearchMessage>
  );

  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {state.worlds.map((world) => {
          const matchReason = explainWorldSearchMatch(world, criteria.search);
          return (
            <div key={world.id} className="min-w-0">
              <WorldCard
                {...world}
                views={new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(world.views)}
                onClick={() => navigate(`/worlds/${world.id}`)}
              />
              {matchReason && (
                <p className="mt-3 break-words px-1 text-xs leading-5 text-brand-300">{matchReason}</p>
              )}
            </div>
          );
        })}
      </div>
      <nav aria-label="Search result pages" className="mt-8 flex flex-wrap items-center justify-center gap-4">
        {criteria.page > 1 && <Link to={pageLink(criteria.page - 1)} className={actionClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Previous page</Link>}
        <span className="text-sm text-text-muted">Page {criteria.page}</span>
        {state.hasMore && criteria.page < MAX_SEARCH_PAGE && <Link to={pageLink(criteria.page + 1)} className={actionClass}>Next page <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
      </nav>
      {state.hasMore && criteria.page === MAX_SEARCH_PAGE && <p className="mt-4 text-center text-sm text-text-muted">Refine your search to explore more specific results.</p>}
    </>
  );
}

function SearchLoading() {
  return (
    <div role="status" aria-label="Loading search results">
      <p className="mb-4 text-sm text-text-muted">Loading worlds…</p>
      <div aria-hidden="true" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => <WorldCardSkeleton key={index} />)}
      </div>
    </div>
  );
}

function SearchMessage({ title, body, children, isError = false }: {
  title: string;
  body: string;
  children: React.ReactNode;
  isError?: boolean;
}) {
  return (
    <div role={isError ? "alert" : "status"} className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.13] bg-surface-card/70 p-8 text-center">
      <Search className="h-8 w-8 text-brand-primary" aria-hidden="true" />
      <h3 className="text-lg font-bold text-white">{title}</h3>
      <p className="mb-5 mt-2 max-w-lg text-sm leading-6 text-text-muted">{body}</p>
      {children}
    </div>
  );
}
