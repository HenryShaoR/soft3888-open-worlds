import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";

const loader = registerTypeScript();
const { createAIWriteSession } = await import("../src/utils/aiWriteSession.ts");
const { VersionConflictError } = await import("../src/utils/versioning.ts");
loader.deregister();

const release = { version: 10, revision: 2, is_approved: true, write_token: '"71:10:2"' };
const pending = { version: 12, revision: 1, is_approved: false, write_token: '"71:12:1"' };
const next = { ...pending, revision: 2, write_token: '"71:12:2"' };
const root = "http://test/worlds/71";
const request = { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"name":"New entity"}' };

for (const [path, method] of [["/entities", "POST"], ["/relations", "POST"], ["/relations/5", "PATCH"]]) {
  test(`AI ${method} ${path} sends the loaded snapshot token`, async (t) => {
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, root + path);
      assert.equal(init.method, method);
      assert.equal(init.headers.get("If-Match"), release.write_token);
      assert.equal(init.headers.get("Content-Type"), "application/json");
      assert.equal(init.credentials, "include");
      return Response.json({ version_context: pending });
    });
    await createAIWriteSession()(root + path, release, { ...request, method });
    assert.equal(fetch.mock.callCount(), 1);
  });
}

for (const path of ["/entities", "/relations"]) {
  test(`Accept All ${path} chains its own returned tokens even when the page and batch still hold the original snapshot`, async (t) => {
    const tokens = [];
    const contexts = [pending, next, { ...next, revision: 3, write_token: '"71:12:3"' }];
    t.mock.method(globalThis, "fetch", async (_url, init) => {
      tokens.push(init.headers.get("If-Match"));
      return Response.json({ version_context: contexts.shift() });
    });
    const save = createAIWriteSession();
    await save(root + path, release, request);
    await save(root + path, pending, request); // The page has refreshed after the first save.
    await save(root + path, release, request); // The batch callback still closes over the original page.
    assert.deepEqual(tokens, [release.write_token, pending.write_token, next.write_token]);
  });
}

test("missing snapshot blocks the AI request before it reaches the backend", async (t) => {
  t.mock.method(globalThis, "fetch");
  await assert.rejects(createAIWriteSession()(root + "/entities", undefined, request), VersionConflictError);
  assert.equal(fetch.mock.callCount(), 0);
});

test("another editor's intervening save stops the batch without fetching a fresh token or retrying", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (++calls === 1) return Response.json({ version_context: pending });
    assert.equal(init.headers.get("If-Match"), pending.write_token);
    return Response.json({ code: "VERSION_CHANGED" }, { status: 409 });
  });
  const save = createAIWriteSession();
  await save(root + "/entities", release, request);
  await assert.rejects(save(root + "/entities", release, request), VersionConflictError);
  await assert.rejects(save(root + "/entities", next, request), VersionConflictError);
  assert.equal(fetch.mock.callCount(), 2);
});

for (const outcome of ["network", "malformed success", "server error"]) {
  test(`${outcome} prevents a blind repeat of a possibly committed AI save`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      if (outcome === "network") throw new TypeError("connection closed");
      if (outcome === "server error") return Response.json({}, { status: 500 });
      return new Response("truncated JSON");
    });
    const save = createAIWriteSession();
    await assert.rejects(save(root + "/entities", release, request), VersionConflictError);
    await assert.rejects(save(root + "/entities", release, request), VersionConflictError);
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test("validation errors allow correction while preserving the snapshot token", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(init.headers.get("If-Match"), release.write_token);
    return ++calls === 1
      ? Response.json({ error: "Name required" }, { status: 400 })
      : Response.json({ version_context: pending });
  });
  const save = createAIWriteSession();
  assert.equal((await save(root + "/entities", release, request)).status, 400);
  assert.equal((await save(root + "/entities", release, request)).status, 200);
});

test("simultaneous accepts cannot race with a save already in flight", async (t) => {
  let resolve;
  t.mock.method(globalThis, "fetch", () => new Promise((done) => { resolve = done; }));
  const save = createAIWriteSession();
  const first = save(root + "/entities", release, request);
  await assert.rejects(save(root + "/entities", release, request), /Wait for/);
  assert.equal(fetch.mock.callCount(), 1);
  resolve(Response.json({ version_context: pending }));
  await first;
});
