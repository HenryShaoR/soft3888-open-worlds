import { fetchWorldSearch, type SearchCriteria, type SearchWorld } from "./worldSearch.ts";

export type WorldSearchSuggestion = {
  value: string;
  kind: "world" | "tag";
};

export const MAX_SEARCH_SUGGESTIONS = 8;

export function buildWorldSearchSuggestions(
  worlds: readonly Pick<SearchWorld, "name" | "tags">[],
  keyword: string,
): WorldSearchSuggestion[] {
  const query = keyword.trim().toLowerCase();
  if (!query) return [];

  const seen = new Set<string>();
  const candidates: (WorldSearchSuggestion & { rank: number })[] = [];
  function addCandidate(text: string, kind: WorldSearchSuggestion["kind"]) {
    const value = text.trim();
    const normalized = value.toLowerCase();
    const key = `${kind}:${normalized}`;
    // Suggestions are literal completions, not a second implementation of
    // PostgreSQL ILIKE. A tag match must not suggest an unrelated world name.
    if (!normalized.includes(query) || seen.has(key)) return;
    seen.add(key);
    candidates.push({
      value,
      kind,
      rank: normalized === query ? 0 : normalized.startsWith(query) ? 1 : 2,
    });
  }

  for (const world of worlds) {
    addCandidate(world.name, "world");
    for (const tag of world.tags) addCandidate(tag, "tag");
  }

  // Stable sort preserves the API's order within each match quality group.
  return candidates
    .sort((left, right) => left.rank - right.rank)
    .slice(0, MAX_SEARCH_SUGGESTIONS)
    .map(({ value, kind }) => ({ value, kind }));
}

export async function fetchWorldSearchSuggestions(
  apiUrl: string,
  criteria: SearchCriteria,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<WorldSearchSuggestion[]> {
  const keyword = criteria.search.trim();
  if (!keyword) return [];
  signal?.throwIfAborted();

  // Sample the first result page only (up to 12 worlds), retaining the active
  // genre/tag filters. This is not a complete catalogue or a separate API.
  const { worlds } = await fetchWorldSearch(
    apiUrl,
    { ...criteria, search: keyword, page: 1, sort: "relevance" },
    signal,
    fetchImpl,
  );
  signal?.throwIfAborted();
  return buildWorldSearchSuggestions(worlds, keyword);
}
