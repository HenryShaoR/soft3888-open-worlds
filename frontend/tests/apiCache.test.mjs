import assert from "node:assert/strict";
import test from "node:test";
import { apiGet } from "../src/utils/apiCache.ts";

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
