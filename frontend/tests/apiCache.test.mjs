import assert from "node:assert/strict";
import test from "node:test";
import { apiGet, apiMutate, invalidateApiCache } from "../src/utils/apiCache.ts";

function environment(t) {
  const values = new Map();
  const localStorage = {
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  t.mock.method(globalThis, "fetch");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
  });
  return values;
}

const response = (body) => new Response(JSON.stringify(body), {
  headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=60" },
});

test("editable-world reads bypass cached collaborator access after revocation", async (t) => {
  const values = environment(t);
  const url = "http://test/worlds?editable=true";
  const previous = { worlds: [{ world_id: 42 }, { world_id: 7 }] };
  values.set(`openworld:api:${url}`, JSON.stringify({ expiresAt: Date.now() + 60000, body: previous }));
  globalThis.fetch.mock.mockImplementation(async (_url, init) => {
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "include");
    return response({ worlds: [{ world_id: 7 }] });
  });
  assert.deepEqual(await apiGet(url, { cache: "no-store" }), { worlds: [{ world_id: 7 }] });
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("no-store reads always recheck permission and never populate local storage", async (t) => {
  const values = environment(t);
  const url = "http://test/worlds?editable=true&case=refresh";
  let editable = true;
  globalThis.fetch.mock.mockImplementation(async () => response({ worlds: editable ? [{ world_id: 42 }] : [] }));
  assert.deepEqual(await apiGet(url, { cache: "no-store" }), { worlds: [{ world_id: 42 }] });
  editable = false;
  assert.deepEqual(await apiGet(url, { cache: "no-store" }), { worlds: [] });
  assert.equal(values.size, 0);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("a fresh permission check does not reuse an older in-flight request", async (t) => {
  environment(t);
  const url = "http://test/worlds?editable=true&case=inflight";
  let finishOld;
  globalThis.fetch.mock.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
  const oldRequest = apiGet(url);
  globalThis.fetch.mock.mockImplementation(async () => response({ worlds: [] }));
  try {
    assert.deepEqual(await apiGet(url, { cache: "no-store" }), { worlds: [] });
    assert.equal(globalThis.fetch.mock.callCount(), 2);
  } finally {
    finishOld(response({ worlds: [{ world_id: 42 }] }));
    await oldRequest;
  }
});

test("ordinary reads retain cache reuse", async (t) => {
  environment(t);
  const url = "http://test/worlds?case=ordinary";
  globalThis.fetch.mock.mockImplementation(async () => response({ worlds: [{ world_id: 7 }] }));
  const first = await apiGet(url);
  assert.deepEqual(await apiGet(url), first);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("expired and malformed entries are ignored and replaced on a successful read", async (t) => {
  const values = environment(t);
  const expired = "http://test/worlds?case=expired";
  const malformed = "http://test/worlds?case=malformed";
  values.set(`openworld:api:${expired}`, JSON.stringify({ expiresAt: Date.now() - 1, body: "old" }));
  values.set(`openworld:api:${malformed}`, "not json");
  globalThis.fetch.mock.mockImplementation(async (url) => response({ url }));

  assert.deepEqual(await apiGet(expired), { url: expired });
  assert.deepEqual(await apiGet(malformed), { url: malformed });
  assert.deepEqual(JSON.parse(values.get(`openworld:api:${expired}`)).body, { url: expired });
  assert.deepEqual(JSON.parse(values.get(`openworld:api:${malformed}`)).body, { url: malformed });
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("cache-control without positive max-age never persists a response", async (t) => {
  const values = environment(t);
  const directives = ["no-store", "private, no-cache", "private, max-age=0", null, "private"];
  globalThis.fetch.mock.mockImplementation(async (_url, init) => new Response("{}", {
    headers: init.headers,
  }));
  for (const [index, directive] of directives.entries()) {
    const url = `http://test/cache-control/${index}`;
    globalThis.fetch.mock.mockImplementationOnce(async () => new Response("{}", {
      headers: directive ? { "Cache-Control": directive } : {},
    }));
    await apiGet(url);
    assert.equal(values.has(`openworld:api:${url}`), false);
  }
});

test("a cache write retries after purging expired and malformed app entries", async (t) => {
  const values = environment(t);
  const stale = "openworld:api:stale";
  const broken = "openworld:api:broken";
  values.set(stale, JSON.stringify({ expiresAt: Date.now() - 1000, body: 1 }));
  values.set(broken, "invalid");
  values.set("other-app:data", "keep");
  const localStorage = window.localStorage;
  const setItem = localStorage.setItem.bind(localStorage);
  let failFirstWrite = true;
  localStorage.setItem = (key, value) => {
    if (key.endsWith("/retry") && failFirstWrite) {
      failFirstWrite = false;
      throw new Error("storage full");
    }
    setItem(key, value);
  };
  globalThis.fetch.mock.mockImplementation(async () => response({ ok: true }));

  await apiGet("http://test/retry");
  assert.equal(values.has(stale), false);
  assert.equal(values.has(broken), false);
  assert.equal(values.get("other-app:data"), "keep");
  assert.deepEqual(JSON.parse(values.get("openworld:api:http://test/retry")).body, { ok: true });
});

test("oversized responses and unavailable local storage do not break reads", async (t) => {
  const values = environment(t);
  globalThis.fetch.mock.mockImplementation(async (url) => response({ payload: "x".repeat(262145), url }));
  const large = await apiGet("http://test/large");
  assert.equal(large.payload.length, 262145);
  assert.equal(values.has("openworld:api:http://test/large"), false);

  Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  const uncached = await apiGet("http://test/storage-blocked");
  assert.equal(uncached.url, "http://test/storage-blocked");
  assert.doesNotThrow(() => invalidateApiCache());
});

test("a cache write failure after cleanup does not fail the successful response", async (t) => {
  environment(t);
  window.localStorage.setItem = () => { throw new Error("storage remains full"); };
  globalThis.fetch.mock.mockImplementation(async () => response({ available: true }));

  assert.deepEqual(await apiGet("http://test/storage-stays-full"), { available: true });
});

test("concurrent ordinary reads share one request and failed requests can retry", async (t) => {
  environment(t);
  const url = "http://test/shared-request";
  let finish;
  globalThis.fetch.mock.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const first = apiGet(url);
  const second = apiGet(url);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  finish(response({ shared: true }));
  assert.deepEqual(await Promise.all([first, second]), [{ shared: true }, { shared: true }]);

  const retry = "http://test/retry-after-error";
  globalThis.fetch.mock.mockImplementationOnce(async () => { throw new Error("offline"); });
  await assert.rejects(apiGet(retry), /offline/);
  globalThis.fetch.mock.mockImplementationOnce(async () => response({ retried: true }));
  assert.deepEqual(await apiGet(retry), { retried: true });
  assert.equal(globalThis.fetch.mock.callCount(), 3);
});

test("signaled reads are not deduplicated and invalidation stays within its prefix", async (t) => {
  const values = environment(t);
  const url = "http://test/signaled";
  const signal = new AbortController().signal;
  const finish = [];
  globalThis.fetch.mock.mockImplementation(() => new Promise((resolve) => { finish.push(resolve); }));
  const first = apiGet(url, { signal });
  const second = apiGet(url, { signal });
  assert.equal(globalThis.fetch.mock.callCount(), 2);
  finish[0](response({ version: 1 }));
  finish[1](response({ version: 2 }));
  assert.deepEqual(await first, { version: 1 });
  assert.deepEqual(await second, { version: 2 });

  values.set("openworld:api:group/a", "a");
  values.set("openworld:api:group/b", "b");
  values.set("openworld:api:other", "other");
  invalidateApiCache("group/a");
  assert.equal(values.has("openworld:api:group/a"), false);
  assert.equal(values.has("openworld:api:group/b"), true);
  invalidateApiCache();
  assert.equal(values.has("openworld:api:group/b"), false);
  assert.equal(values.has("openworld:api:other"), false);
});

test("mutations invalidate cached reads only after success", async (t) => {
  const values = environment(t);
  values.set("openworld:api:cached", "value");
  globalThis.fetch.mock.mockImplementationOnce(async () => new Response("{}", { status: 400 }));
  const failure = await apiMutate("http://test/write", { method: "PATCH" });
  assert.equal(failure.ok, false);
  assert.equal(values.has("openworld:api:cached"), true);

  globalThis.fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 204 }));
  const success = await apiMutate("http://test/write", { method: "PATCH" });
  assert.equal(success.ok, true);
  assert.equal(values.size, 0);
});

test("reads preserve credentials and surface HTTP status on failure", async (t) => {
  environment(t);
  globalThis.fetch.mock.mockImplementation(async (_url, init) => {
    assert.equal(init.credentials, "include");
    return new Response("{}", { status: 503 });
  });
  await assert.rejects(apiGet("http://test/failure"), (error) => error.status === 503);
});

test("world permission reads reflect collaborator grants and revocations despite cached viewer data", async (t) => {
  const values = environment(t);
  const url = "http://test/worlds/42";
  const viewer = { world: { world_id: 42, can_edit: false, user_role: "viewer" } };
  values.set(`openworld:api:${url}`, JSON.stringify({ expiresAt: Date.now() + 60000, body: viewer }));
  let current = { world: { world_id: 42, can_edit: true, user_role: "collaborator" } };
  globalThis.fetch.mock.mockImplementation(async (_url, init) => {
    assert.equal(init.cache, "no-store");
    return response(current);
  });

  assert.deepEqual(await apiGet(url, { cache: "no-store" }), current);
  current = viewer;
  assert.deepEqual(await apiGet(url, { cache: "no-store" }), viewer);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

for (const path of ["/worlds/42?version=12", "/worlds/42/entities/3", "/worlds/42/diff", "/worlds/42/versions"]) {
  test(`mutable version read ${path} bypasses persisted cache without caller opt-in`, async (t) => {
    const values = environment(t);
    const url = `http://test${path}`;
    values.set(`openworld:api:${url}`, JSON.stringify({ expiresAt: Date.now() + 60000, body: { stale: true } }));
    let revision = 2;
    globalThis.fetch.mock.mockImplementation(async (_url, init) => {
      assert.equal(init.cache, "no-store");
      return response({ revision });
    });
    assert.deepEqual(await apiGet(url), { revision: 2 });
    revision++;
    assert.deepEqual(await apiGet(url), { revision: 3 });
    assert.equal(globalThis.fetch.mock.callCount(), 2);
  });
}
