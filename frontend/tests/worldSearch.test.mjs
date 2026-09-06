import assert from "node:assert/strict";
import test from "node:test";
import {
  SEARCH_PAGE_SIZE,
  SearchRequestError,
  buildWorldSearchQuery,
  createSearchParams,
  explainWorldSearchMatch,
  fetchWorldSearch,
  parseSearchParams,
} from "../src/utils/worldSearch.ts";

const defaults = { search: "", genre: "", tag: "", sort: "relevance", page: 1 };
const criteria = (overrides = {}) => ({ ...defaults, ...overrides });
const row = (id, overrides = {}) => ({ world_id: id, name: `World ${id}`, ...overrides });
const jsonFetch = (payload) => async () => new Response(JSON.stringify(payload));

test("search explanations distinguish name, tag-only, and combined literal matches", () => {
  assert.equal(explainWorldSearchMatch({ name: "Hidden Valley", tags: ["Fantasy"] }, "h"), "Matched world name");
  assert.equal(explainWorldSearchMatch({ name: "123", tags: ["Fantasy", "High Magic"] }, "h"), "Matched tag: High Magic");
  assert.equal(explainWorldSearchMatch({ name: "Hidden Valley", tags: ["High Magic"] }, "h"), "Matched name and tag: High Magic");
});

test("search explanations inspect tags beyond the three-tag card preview and preserve spelling", () => {
  const world = { name: "123", tags: ["Fantasy", "Open World", "Cozy", "High Magic"] };
  assert.equal(explainWorldSearchMatch(world, " H "), "Matched tag: High Magic");
  assert.deepEqual(world.tags, ["Fantasy", "Open World", "Cozy", "High Magic"]);
});

test("blank or locally unexplained searches do not invent match reasons", () => {
  const world = { name: "123", tags: ["Fantasy"] };
  for (const keyword of ["", " \t", "h", "%", "_"]) {
    assert.equal(explainWorldSearchMatch(world, keyword), undefined);
  }
  // SQL wildcard/escape searches are not literal substring searches, even
  // when a result happens to contain the raw query characters.
  for (const keyword of ["%", "_", "\\", "abc\\"]) {
    assert.equal(explainWorldSearchMatch({ name: keyword, tags: [keyword] }, keyword), undefined);
  }
});

test("match explanations treat Unicode and regex characters as literal text", () => {
  assert.equal(explainWorldSearchMatch({ name: "世界 & stars", tags: [] }, "世界 &"), "Matched world name");
  assert.equal(explainWorldSearchMatch({ name: "123", tags: ["[magic]+"] }, "[magic]+"), "Matched tag: [magic]+");
  assert.equal(explainWorldSearchMatch({ name: "Magic", tags: [] }, ".*"), undefined);
});

test("preset and custom tags remain exact JSON filters without altering the keyword", () => {
  for (const tag of ["High Magic", "custom theme", "stars & sea", "世界", 'magic", "space']) {
    const query = buildWorldSearchQuery(criteria({ search: "h", tag, page: 1 }));
    assert.equal(query.get("name"), "h");
    assert.deepEqual(JSON.parse(query.get("tags")), [tag]);
    assert.equal(query.get("offset"), "0");
  }
});

test("match explanations never remove API rows or change server ordering and pagination", async () => {
  const worlds = Array.from({ length: 13 }, (_, index) => row(index + 1, { name: String(index + 1), tags: ["Fantasy"] }));
  const result = await fetchWorldSearch("/api", criteria({ search: "h" }), undefined, jsonFetch({ worlds }));
  assert.equal(result.worlds.length, SEARCH_PAGE_SIZE);
  assert.equal(result.hasMore, true);
  assert.deepEqual(result.worlds.map((world) => world.id), Array.from({ length: 12 }, (_, index) => String(index + 1)));
  for (const world of result.worlds) assert.equal(explainWorldSearchMatch(world, "h"), undefined);
});

test("empty URLs use the default criteria and serialize without default parameters", () => {
  assert.deepEqual(parseSearchParams(new URLSearchParams()), defaults);
  assert.equal(createSearchParams(defaults).toString(), "");
  assert.equal(createSearchParams(criteria({ search: "  ", genre: " ", tag: "\t" })).toString(), "");
});

test("URL state round-trips trimmed Unicode and reserved characters without introducing parameters", () => {
  const expected = criteria({
    search: "世界 & stars? #1 + moon",
    genre: "Science fiction",
    tag: '"magic", desert & sea',
    sort: "views",
    page: 4,
  });
  const params = createSearchParams({ ...expected, search: ` ${expected.search} `, tag: ` ${expected.tag} ` });
  assert.equal(params.get("search"), expected.search);
  assert.equal(params.has("q"), false);
  assert.deepEqual(parseSearchParams(new URLSearchParams(params.toString())), expected);
  assert.deepEqual([...params.keys()], ["search", "genre", "tag", "sort", "page"]);
});

test("invalid sort and page values fall back safely", () => {
  for (const sort of ["popular", "name;DROP TABLE worlds", "toString", "__proto__", "", " name "]) {
    assert.equal(parseSearchParams(new URLSearchParams({ sort })).sort, "relevance");
  }
  for (const page of ["-1", "0", "1.5", "1e2", "Infinity", "NaN", "10001", "99999999999999999", "", " 2 "]) {
    assert.equal(parseSearchParams(new URLSearchParams({ page })).page, 1, page);
  }
  for (const page of ["1", "2", "10000"]) {
    assert.equal(parseSearchParams(new URLSearchParams({ page })).page, Number(page));
  }
  assert.equal(createSearchParams(criteria({ sort: "invalid", page: -3 })).toString(), "");
});

test("API query translates search, exact genre, and one JSON tag safely", () => {
  const query = buildWorldSearchQuery(criteria({ search: "  elf & mage  ", genre: " Fantasy ", tag: '  ocean", "fire  ' }));
  const decoded = new URLSearchParams(query.toString());
  assert.equal(decoded.get("name"), "elf & mage");
  assert.equal(decoded.get("genre"), "Fantasy");
  assert.deepEqual(JSON.parse(decoded.get("tags")), ['ocean", "fire']);
  assert.equal(decoded.has("search"), false);
  assert.equal(decoded.has("tag"), false);
  assert.equal(decoded.get("max_results"), String(SEARCH_PAGE_SIZE + 1));
});

test("blank filters are omitted and resetting to page one resets the offset", () => {
  const later = buildWorldSearchQuery(criteria({ search: "elf", page: 3 }));
  assert.equal(later.get("offset"), "24");
  const reset = buildWorldSearchQuery(criteria());
  assert.equal(reset.get("offset"), "0");
  for (const filter of ["name", "genre", "tags"]) assert.equal(reset.has(filter), false);
  assert.equal(buildWorldSearchQuery(criteria({ page: 10000 })).get("offset"), "119988");
  assert.equal(buildWorldSearchQuery(criteria({ page: Number.NaN })).get("offset"), "0");
});

test("every supported sort matches the backend column/direction contract", () => {
  const columns = { relevance: "relevance", updated: "updated_at", likes: "likes", views: "views", name: "name" };
  for (const [sort, column] of Object.entries(columns)) {
    const query = buildWorldSearchQuery(criteria({ sort }));
    assert.deepEqual(JSON.parse(query.get("order_by")), [column, "created_at"]);
    assert.equal(query.get("order"), sort === "name" ? "asc" : "desc");
  }
});

test("fetch uses the authenticated API endpoint, no-store, signal and one-row lookahead", async () => {
  const controller = new AbortController();
  let requestedUrl;
  let requestedOptions;
  const result = await fetchWorldSearch("https://example.test/api/", criteria({ page: 2 }), controller.signal, async (url, options) => {
    requestedUrl = new URL(url);
    requestedOptions = options;
    return new Response(JSON.stringify({ worlds: Array.from({ length: 13 }, (_, index) => row(index + 1)) }));
  });
  assert.equal(requestedUrl.pathname, "/api/worlds");
  assert.equal(requestedUrl.searchParams.get("offset"), "12");
  assert.equal(requestedUrl.searchParams.get("max_results"), "13");
  assert.equal(requestedOptions.method, "GET");
  assert.equal(requestedOptions.credentials, "include");
  assert.equal(requestedOptions.cache, "no-store");
  assert.equal(requestedOptions.signal, controller.signal);
  assert.equal(result.worlds.length, 12);
  assert.equal(result.worlds.at(-1).id, "12");
  assert.equal(result.hasMore, true);
});

test("zero, partial and full pages do not claim an extra page without lookahead", async () => {
  for (const count of [0, 4, SEARCH_PAGE_SIZE]) {
    const result = await fetchWorldSearch("/api", defaults, undefined, jsonFetch({ worlds: Array.from({ length: count }, (_, index) => row(index + 1)) }));
    assert.equal(result.worlds.length, count);
    assert.equal(result.hasMore, false);
  }
});

test("optional fields are normalized without stringifying arbitrary backend values", async () => {
  const result = await fetchWorldSearch("", defaults, undefined, jsonFetch({ worlds: [row("9223372036854775807", {
    name: "  My world ", username: " Alice ", genre: " Fantasy ", description: " A world. ",
    tags: [" elves ", 123, null, { label: "bad" }, "", "elves", "magic"],
    image_url: " https://images.example.test/world.png ", likes: "12", views: "45.9", version_name: " v2 ",
    is_private: "false", is_liked: "true",
  }), row(2, {
    name: null, username: {}, genre: 9, description: {}, tags: "not an array",
    image_url: "javascript:alert(1)", likes: -8, views: "Infinity", version: 3,
    is_private: true, is_liked: "false",
  })] }));
  assert.deepEqual(result.worlds[0], {
    id: "9223372036854775807", name: "My world", creatorName: "Alice", category: "Fantasy", description: "A world.",
    tags: ["elves", "magic"], imageUrl: "https://images.example.test/world.png", likes: 12, views: 45,
    version: "v2", isPrivate: false, isLiked: true,
  });
  assert.deepEqual(result.worlds[1], {
    id: "2", name: "Untitled world", creatorName: "Creator", category: "Uncategorized", description: "",
    tags: [], imageUrl: undefined, likes: 0, views: 0, version: "3", isPrivate: true, isLiked: false,
  });
});

test("unsafe or invalid image URLs are omitted while root-relative images are supported", async () => {
  for (const image_url of ["javascript:alert(1)", "data:text/html,bad", "https://", "//other.test/a.png", {}, 12]) {
    const result = await fetchWorldSearch("", defaults, undefined, jsonFetch({ worlds: [row(1, { image_url })] }));
    assert.equal(result.worlds[0].imageUrl, undefined);
  }
  const result = await fetchWorldSearch("", defaults, undefined, jsonFetch({ worlds: [row(1, { image_url: "/images/world.png" })] }));
  assert.equal(result.worlds[0].imageUrl, "/images/world.png");
});

test("HTTP failures preserve status for login/retry UI but do not reveal backend details", async () => {
  for (const status of [401, 403, 400, 500]) {
    await assert.rejects(fetchWorldSearch("/api", defaults, undefined, async () => new Response('{"error":"private database details"}', { status })), (error) => {
      assert.ok(error instanceof SearchRequestError);
      assert.equal(error.status, status);
      assert.doesNotMatch(error.message, /private database details/);
      if (status === 401) assert.match(error.message, /session|sign in/i);
      return true;
    });
  }
});

test("invalid JSON and malformed response shapes produce a useful typed error", async () => {
  await assert.rejects(fetchWorldSearch("", defaults, undefined, async () => new Response("<html>not JSON</html>")), SearchRequestError);
  for (const payload of [null, [], {}, { worlds: null }, { worlds: {} }, { worlds: "wrong" }]) {
    await assert.rejects(fetchWorldSearch("", defaults, undefined, jsonFetch(payload)), (error) => {
      assert.ok(error instanceof SearchRequestError);
      assert.match(error.message, /response.*invalid/i);
      return true;
    });
  }
});

test("malformed rows and invalid IDs fail the response, including the lookahead row", async () => {
  for (const world of [null, [], {}, row(""), row("../private"), row(0), row(-1), row(1.5), row(Number.MAX_SAFE_INTEGER + 1), row("0"), row("1e3")]) {
    await assert.rejects(fetchWorldSearch("", defaults, undefined, jsonFetch({ worlds: [world] })), SearchRequestError);
  }
  const worlds = [...Array.from({ length: 12 }, (_, index) => row(index + 1)), {}];
  await assert.rejects(fetchWorldSearch("", defaults, undefined, jsonFetch({ worlds })), SearchRequestError);
});

test("network errors are generic and aborts are preserved for stale-request cancellation", async () => {
  await assert.rejects(fetchWorldSearch("", defaults, undefined, async () => { throw new Error("private network detail"); }), (error) => {
    assert.ok(error instanceof SearchRequestError);
    assert.equal(error.status, 0);
    assert.match(error.message, /connection/i);
    assert.doesNotMatch(error.message, /private network detail/);
    return true;
  });
  const aborted = new DOMException("Request cancelled", "AbortError");
  await assert.rejects(fetchWorldSearch("", defaults, undefined, async () => { throw aborted; }), (error) => error === aborted);
  const controller = new AbortController();
  const customReason = new Error("Cancelled by navigation");
  controller.abort(customReason);
  await assert.rejects(fetchWorldSearch("", defaults, controller.signal, async () => { throw customReason; }), (error) => error === customReason);
  await assert.rejects(fetchWorldSearch("", defaults, undefined, async () => ({ ok: true, json: async () => { throw aborted; } })), (error) => error === aborted);
});
