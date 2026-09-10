import assert from "node:assert/strict";
import test from "node:test";
import { SearchRequestError } from "../src/utils/worldSearch.ts";
import {
  MAX_SEARCH_SUGGESTIONS,
  buildWorldSearchSuggestions,
  fetchWorldSearchSuggestions,
} from "../src/utils/worldSearchSuggestions.ts";

const criteria = (overrides = {}) => ({ search: "h", genre: "", tag: "", sort: "relevance", page: 1, ...overrides });
const world = (name, tags = []) => ({ name, tags });
const row = (id, name, tags = []) => ({ world_id: id, name, tags });
const jsonFetch = (worlds) => async () => new Response(JSON.stringify({ worlds }));

test("blank input produces no suggestions and never invents candidates", () => {
  for (const keyword of ["", " ", "\t\n"]) {
    assert.deepEqual(buildWorldSearchSuggestions([world("Haven", ["High Magic"])], keyword), []);
  }
  assert.deepEqual(buildWorldSearchSuggestions([], "h"), []);
  assert.deepEqual(buildWorldSearchSuggestions([world("123", ["Magic"])], "h"), []);
});

test("a tag-only match suggests the actual tag, not an unrelated world name", () => {
  assert.deepEqual(buildWorldSearchSuggestions([
    world("123", ["Fantasy", "High Magic"]),
    world("OpenWorld", ["High Magic"]),
    world("Random World", ["High Magic"]),
  ], "h"), [{ value: "High Magic", kind: "tag" }]);
});

test("complete tag lists include matches beyond the three-tag card preview", () => {
  assert.deepEqual(buildWorldSearchSuggestions([
    world("123", ["Fantasy", "Open World", "Cozy", "Hidden Realms"]),
  ], "hidden"), [{ value: "Hidden Realms", kind: "tag" }]);
});

test("exact matches rank before prefixes and substrings regardless of API order", () => {
  const result = buildWorldSearchSuggestions([
    world("Earth", ["Myth"]),
    world("Hidden Valley", ["High Magic"]),
    world("H", ["h"]),
  ], " h ");
  assert.deepEqual(result, [
    { value: "H", kind: "world" },
    { value: "h", kind: "tag" },
    { value: "Hidden Valley", kind: "world" },
    { value: "High Magic", kind: "tag" },
    { value: "Earth", kind: "world" },
    { value: "Myth", kind: "tag" },
  ]);
});

test("case-insensitive deduplication retains spelling and distinct candidate kinds", () => {
  const input = [world(" High Magic ", ["High Magic", "HIGH MAGIC"]), world("high magic", [" high magic "])];
  const before = structuredClone(input);
  assert.deepEqual(buildWorldSearchSuggestions(input, "HIGH"), [
    { value: "High Magic", kind: "world" },
    { value: "High Magic", kind: "tag" },
  ]);
  assert.deepEqual(input, before);
});

test("the eight-item cap is applied after ranking and deduplication", () => {
  const input = Array.from({ length: 12 }, (_, index) => world(`Haven ${index}`, ["High Magic"]));
  input.push(world("h"));
  const result = buildWorldSearchSuggestions(input, "h");
  assert.equal(MAX_SEARCH_SUGGESTIONS, 8);
  assert.equal(result.length, MAX_SEARCH_SUGGESTIONS);
  assert.deepEqual(result[0], { value: "h", kind: "world" });
  assert.equal(result.filter((item) => item.value === "High Magic").length, 1);
});

test("Unicode, regex and SQL pattern characters are literal suggestion text", () => {
  assert.deepEqual(buildWorldSearchSuggestions([world("世界 & stars")], "世界 &"), [{ value: "世界 & stars", kind: "world" }]);
  for (const keyword of ["%", "_", "\\", "[magic]+", ".*"]) {
    assert.deepEqual(buildWorldSearchSuggestions([world("Haven", [`theme ${keyword}`])], keyword), [
      { value: `theme ${keyword}`, kind: "tag" },
    ]);
  }
});

test("fetch forces the first relevance page but retains active genre and tag filters", async () => {
  const controller = new AbortController();
  const input = criteria({ search: " H ", genre: "Sci-Fi", tag: "stars & sea", sort: "views", page: 9 });
  const before = structuredClone(input);
  let calls = 0;
  const result = await fetchWorldSearchSuggestions("https://example.test/api/", input, controller.signal, async (url, options) => {
    calls += 1;
    const request = new URL(url);
    assert.equal(request.pathname, "/api/worlds");
    assert.equal(request.searchParams.get("name"), "H");
    assert.equal(request.searchParams.get("genre"), "Sci-Fi");
    assert.deepEqual(JSON.parse(request.searchParams.get("tags")), ["stars & sea"]);
    assert.deepEqual(JSON.parse(request.searchParams.get("order_by")), ["relevance", "created_at"]);
    assert.equal(request.searchParams.get("order"), "desc");
    assert.equal(request.searchParams.get("offset"), "0");
    assert.equal(request.searchParams.get("max_results"), "13");
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "include");
    assert.equal(options.cache, "no-store");
    assert.equal(options.signal, controller.signal);
    return new Response(JSON.stringify({ worlds: [row(1, "123", ["High Magic"])] }));
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, [{ value: "High Magic", kind: "tag" }]);
  assert.deepEqual(input, before);
});

test("fetch samples at most twelve worlds and excludes the thirteenth lookahead row", async () => {
  const rows = Array.from({ length: 12 }, (_, index) => row(index + 1, "123", ["High Magic"]));
  rows.push(row(13, "Hidden Lookahead", ["History"]));
  assert.deepEqual(await fetchWorldSearchSuggestions("/api", criteria(), undefined, jsonFetch(rows)), [
    { value: "High Magic", kind: "tag" },
  ]);
});

test("fetch skips empty searches and never provides preset or keyword fallback suggestions", async () => {
  for (const search of ["", " \t"]) {
    assert.deepEqual(await fetchWorldSearchSuggestions("/api", criteria({ search }), undefined, async () => {
      assert.fail("empty input must not request worlds");
    }), []);
  }
  assert.deepEqual(await fetchWorldSearchSuggestions("/api", criteria(), undefined, jsonFetch([])), []);
  assert.deepEqual(await fetchWorldSearchSuggestions("/api", criteria(), undefined, jsonFetch([row(1, "123", ["Fantasy"])])), []);
});

test("authentication, network, and malformed response failures remain failures", async () => {
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), undefined, async () => new Response("", { status: 401 })),
    (error) => error instanceof SearchRequestError && error.status === 401,
  );
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), undefined, async () => { throw new TypeError("offline"); }),
    (error) => error instanceof SearchRequestError && error.message.includes("connect"),
  );
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), undefined, jsonFetch([{}])),
    (error) => error instanceof SearchRequestError,
  );
});

test("already aborted searches do not request data", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), controller.signal, async () => assert.fail("aborted search must not fetch")),
    (error) => error.name === "AbortError",
  );
});

test("an in-flight abort propagates without becoming fallback suggestions", async () => {
  const controller = new AbortController();
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), controller.signal, async (_url, options) => {
      controller.abort();
      throw options.signal.reason;
    }),
    (error) => error.name === "AbortError",
  );
});

test("a response arriving after cancellation is not returned as suggestions", async () => {
  const controller = new AbortController();
  await assert.rejects(
    fetchWorldSearchSuggestions("/api", criteria(), controller.signal, async () => {
      controller.abort();
      return new Response(JSON.stringify({ worlds: [row(1, "Haven")] }));
    }),
    (error) => error.name === "AbortError",
  );
});
