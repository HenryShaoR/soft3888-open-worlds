export type SearchSort = "relevance" | "updated" | "likes" | "views" | "name";

export interface SearchCriteria {
  search: string;
  genre: string;
  tag: string;
  sort: SearchSort;
  page: number;
}

export interface SearchWorld {
  id: string;
  name: string;
  creatorName: string;
  category: string;
  description: string;
  tags: string[];
  imageUrl?: string;
  isPrivate: boolean;
  likes: number;
  views: number;
  version: string;
  isLiked: boolean;
}

export const SEARCH_PAGE_SIZE = 12;
export const MAX_SEARCH_PAGE = 10_000;

// Explain literal matches using the complete tag list, not the card's first
// three preview tags. This is display-only: the API remains responsible for
// matching, permissions, ordering, and pagination. In particular, do not drop
// rows for which we cannot explain a match locally (e.g. SQL ILIKE patterns or
// database-specific case folding).
export function explainWorldSearchMatch(
  world: Pick<SearchWorld, "name" | "tags">,
  keyword: string,
): string | undefined {
  const query = keyword.trim().toLowerCase();
  if (!query || /[%_\\]/.test(query)) return undefined;

  const nameMatches = world.name.toLowerCase().includes(query);
  const matchingTag = world.tags.find((tag) => tag.toLowerCase().includes(query));
  if (matchingTag) return `${nameMatches ? "Matched name and tag" : "Matched tag"}: ${matchingTag}`;
  if (nameMatches) return "Matched world name";
  return undefined;
}

const SORT_COLUMNS: Record<SearchSort, string> = {
  relevance: "relevance",
  updated: "updated_at",
  likes: "likes",
  views: "views",
  name: "name",
};

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeSort(value: unknown): SearchSort {
  return typeof value === "string" && Object.hasOwn(SORT_COLUMNS, value)
    ? (value as SearchSort)
    : "relevance";
}

function normalizePage(value: number): number {
  return Number.isInteger(value) && value >= 1 && value <= MAX_SEARCH_PAGE ? value : 1;
}

function normalizeCriteria(criteria: SearchCriteria): SearchCriteria {
  return {
    search: trimmedString(criteria.search),
    genre: trimmedString(criteria.genre),
    tag: trimmedString(criteria.tag),
    sort: normalizeSort(criteria.sort),
    page: normalizePage(criteria.page),
  };
}

export function parseSearchParams(params: URLSearchParams): SearchCriteria {
  const page = params.get("page") ?? "";
  return {
    search: trimmedString(params.get("search")),
    genre: trimmedString(params.get("genre")),
    tag: trimmedString(params.get("tag")),
    sort: normalizeSort(params.get("sort")),
    page: /^\d+$/.test(page) ? normalizePage(Number(page)) : 1,
  };
}

export function createSearchParams(criteria: SearchCriteria): URLSearchParams {
  const normalized = normalizeCriteria(criteria);
  const params = new URLSearchParams();
  if (normalized.search) params.set("search", normalized.search);
  if (normalized.genre) params.set("genre", normalized.genre);
  if (normalized.tag) params.set("tag", normalized.tag);
  if (normalized.sort !== "relevance") params.set("sort", normalized.sort);
  if (normalized.page !== 1) params.set("page", String(normalized.page));
  return params;
}

export function buildWorldSearchQuery(criteria: SearchCriteria): URLSearchParams {
  const normalized = normalizeCriteria(criteria);
  const params = new URLSearchParams();
  if (normalized.search) params.set("name", normalized.search);
  if (normalized.genre) params.set("genre", normalized.genre);
  if (normalized.tag) params.set("tags", JSON.stringify([normalized.tag]));
  // The endpoint applies one direction to every sort column. Creation time
  // reduces ties without requesting unsupported world_id ordering.
  params.set("order_by", JSON.stringify([SORT_COLUMNS[normalized.sort], "created_at"]));
  params.set("order", normalized.sort === "name" ? "asc" : "desc");
  params.set("offset", String((normalized.page - 1) * SEARCH_PAGE_SIZE));
  // One extra row tells the UI whether another page exists, without a total.
  params.set("max_results", String(SEARCH_PAGE_SIZE + 1));
  return params;
}

export class SearchRequestError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "SearchRequestError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeId(value: unknown): string | undefined {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
  }
  const id = trimmedString(value);
  return /^\d+$/.test(id) && /[1-9]/.test(id) ? id : undefined;
}

function normalizeCount(value: unknown): number {
  const number = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() ? Number(value) : 0;
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function normalizeBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === "true" || value === "1";
}

function normalizeImageUrl(value: unknown): string | undefined {
  const url = trimmedString(value);
  if (url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) return url;
  if (!/^https?:\/\//i.test(url)) return undefined;
  try {
    new URL(url);
    return url;
  } catch {
    return undefined;
  }
}

function normalizeWorld(value: unknown): SearchWorld {
  const id = isRecord(value) ? normalizeId(value.world_id) : undefined;
  if (!isRecord(value) || !id) {
    throw new SearchRequestError("The search response was invalid. Please try again.");
  }

  const tags = Array.isArray(value.tags)
    ? [...new Set(value.tags.map(trimmedString).filter(Boolean))]
    : [];
  const version = normalizeId(value.version);
  return {
    id,
    name: trimmedString(value.name) || "Untitled world",
    creatorName: trimmedString(value.username) || "Creator",
    category: trimmedString(value.genre) || "Uncategorized",
    description: trimmedString(value.description),
    tags,
    imageUrl: normalizeImageUrl(value.image_url),
    isPrivate: normalizeBoolean(value.is_private),
    likes: normalizeCount(value.likes),
    views: normalizeCount(value.views),
    version: trimmedString(value.version_name) || version || "",
    isLiked: normalizeBoolean(value.is_liked),
  };
}

function isAbort(error: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted === true || (error instanceof Error && error.name === "AbortError");
}

export async function fetchWorldSearch(
  apiUrl: string,
  criteria: SearchCriteria,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ worlds: SearchWorld[]; hasMore: boolean }> {
  let response: Response;
  try {
    response = await fetchImpl(`${apiUrl.replace(/\/+$/, "")}/worlds?${buildWorldSearchQuery(criteria)}`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    throw new SearchRequestError("Unable to connect to world search. Check your connection and try again.");
  }

  if (!response.ok) {
    const message = response.status === 401
      ? "Your session has expired. Sign in or continue as a guest to search worlds."
      : response.status === 403
        ? "You do not have permission to search worlds with this session."
        : "World search is unavailable right now. Please try again.";
    throw new SearchRequestError(message, response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    throw new SearchRequestError("The search response could not be read. Please try again.");
  }
  if (!isRecord(payload) || !Array.isArray(payload.worlds)) {
    throw new SearchRequestError("The search response was invalid. Please try again.");
  }

  // Validate every returned row, including lookahead, so malformed data cannot
  // silently turn a failed response into an empty or misleading page.
  const worlds = payload.worlds.map(normalizeWorld);
  return {
    worlds: worlds.slice(0, SEARCH_PAGE_SIZE),
    hasMore: payload.worlds.length > SEARCH_PAGE_SIZE,
  };
}
