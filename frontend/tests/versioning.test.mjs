import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";

const loader = registerTypeScript();
const { versionMutate, versionSuffix, VersionConflictError } = await import("../src/utils/versioning.ts");
const { loadEntityEditSnapshot } = await import("../src/utils/entityEditSnapshot.ts");
const { saveEntityEdit, VersionValidationError } = await import("../src/utils/entityEditSave.ts");
loader.deregister();

const release = { version: 10, revision: 2, is_approved: true, write_token: '"7:10:2"' };
const pending = { version: 12, revision: 1, is_approved: false, write_token: '"7:12:1"' };
const next = { ...pending, revision: 2, write_token: '"7:12:2"' };
const root = "http://test/worlds/7";
const json = (body, status = 200) => Response.json(body, { status });

for (const [path, method] of [["", "PATCH"], ["/entities", "POST"], ["/entities/3", "PATCH"], ["/entities/3", "DELETE"], ["/approve", "POST"], ["/discard", "POST"], ["/revert", "POST"]]) {
  test(`${method} ${path || "world"} submits exactly the displayed snapshot token`, async (t) => {
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, root + path);
      assert.equal(init.method, method);
      assert.equal(init.headers.get("If-Match"), pending.write_token);
      assert.equal(init.headers.get("Content-Type"), "application/json");
      assert.equal(init.credentials, "include");
      return json({ version_context: next });
    });
    const response = await versionMutate(root + path, pending, { method, headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.ok, true);
    assert.equal(globalThis.fetch.mock.callCount(), 1);
  });
}

for (const [status, code] of [[409, "VERSION_CHANGED"], [409, "PENDING_EXISTS"], [428, "VERSION_REQUIRED"]]) {
  test(`${code} never refreshes a token or retries the payload`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => json({ code, error: "Changed" }, status));
    await assert.rejects(versionMutate(root, release, { method: "PATCH", body: '{"name":"local edits"}' }), VersionConflictError);
    assert.equal(globalThis.fetch.mock.callCount(), 1);
  });
}

test("missing context prevents a mutation before any request", async (t) => {
  t.mock.method(globalThis, "fetch");
  await assert.rejects(versionMutate(root, undefined, { method: "PATCH" }), VersionConflictError);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test("name validation is distinct from a stale version and retains the response", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ code: "NAME_EXISTS", field: "version_name", error: "Name exists" }, 409));
  const response = await versionMutate(root, release, { method: "PATCH" });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).field, "version_name");
});

test("unexpected server failures block retrying a mutation with an uncertain outcome", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ error: "Database unavailable" }, 500));
  await assert.rejects(versionMutate(root, release, { method: "PATCH" }), VersionConflictError);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("unknown save outcome blocks a blind retry", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("connection closed"); });
  await assert.rejects(versionMutate(root, release, { method: "PATCH" }), VersionConflictError);
  globalThis.fetch.mock.mockImplementation(async () => new Response("truncated JSON"));
  await assert.rejects(versionMutate(root, release, { method: "PATCH" }), VersionConflictError);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

function editServer(t, context, options = {}) {
  let worldReads = 0;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(String(url));
    assert.equal(init.cache, "no-store");
    const request = new URL(url);
    if (request.pathname === "/worlds/7") {
      assert.equal(request.searchParams.get("for_edit"), "true");
      worldReads++;
      return json({ world: { world_id: 7, can_edit: options.canEdit ?? true, user_role: "collaborator", version_context: worldReads > 1 ? options.finalContext ?? context : context } });
    }
    assert.equal(request.searchParams.get("version"), String(context.version));
    if (request.pathname.endsWith("/relations")) return json({ relations: [{ relation_id: 5, relation_type: "knows" }] });
    if (request.pathname.endsWith("/entities/3")) {
      if (options.deleted) return json({ error: "Entity not found" }, 404);
      return json({ entity: { entity_id: 3, name: "Draft name" }, version_context: options.detailContext ?? context });
    }
    if (request.pathname.endsWith("/entities")) {
      const offset = Number(request.searchParams.get("offset"));
      return json({ entities: options.paginate && offset === 0 ? Array.from({ length: 200 }, (_, entity_id) => ({ entity_id })) : [] });
    }
    throw new Error(`Unexpected URL ${url}`);
  });
  return calls;
}

for (const context of [release, pending]) {
  test(`editor loads ${context.is_approved ? "release without creating a draft" : "existing draft"} through for_edit`, async (t) => {
    const calls = editServer(t, context);
    const loaded = await loadEntityEditSnapshot("http://test", "7", "3", new AbortController().signal);
    assert.deepEqual(loaded.world.version_context, context);
    assert.equal(loaded.entity.name, "Draft name");
    assert.equal(loaded.relations.length, 1);
    assert.equal(calls.length, 5);
    assert.ok(calls.every((url) => !url.includes("version=pending")));
  });
}

test("new entity editor works without a pending version or an entity detail request", async (t) => {
  const calls = editServer(t, release);
  const loaded = await loadEntityEditSnapshot("http://test", "7", undefined, new AbortController().signal);
  assert.equal(loaded.entity, undefined);
  assert.deepEqual(loaded.relations, []);
  assert.equal(calls.length, 3);
});

for (const options of [{ finalContext: next }, { detailContext: next }, { finalContext: release }]) {
  test(`mixed snapshots are refused (${JSON.stringify(options)})`, async (t) => {
    editServer(t, pending, options);
    await assert.rejects(loadEntityEditSnapshot("http://test", "7", "3", new AbortController().signal), VersionConflictError);
  });
}

test("revision change during pagination refuses the assembled edit", async (t) => {
  const calls = editServer(t, pending, { paginate: true, finalContext: next });
  await assert.rejects(loadEntityEditSnapshot("http://test", "7", "3", new AbortController().signal), VersionConflictError);
  assert.ok(calls.some((url) => url.includes("offset=200")));
});

test("rejected draft-only entity cannot silently fall back to the release", async (t) => {
  const calls = editServer(t, release, { deleted: true });
  await assert.rejects(loadEntityEditSnapshot("http://test", "7", "3", new AbortController().signal), { status: 404 });
  assert.equal(calls.filter((url) => url === `${root}?for_edit=true`).length, 1);
});

test("revoked edit permission blocks hydration", async (t) => {
  const calls = editServer(t, release, { canEdit: false });
  await assert.rejects(loadEntityEditSnapshot("http://test", "7", undefined, new AbortController().signal), /permission/);
  assert.equal(calls.length, 1);
});

test("an edit snapshot without a write token stops before loading dependent data", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({
    world: { world_id: 7, can_edit: true, user_role: "collaborator" },
  }));
  await assert.rejects(loadEntityEditSnapshot("http://test", "7", "3", new AbortController().signal), VersionConflictError);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

const saveOptions = { worldUrl: root, entityUrl: `${root}/entities`, context: release, worldPatch: { version_name: "v2", notes: "Notes" }, entityRequest: { method: "POST", body: '{"name":"new entity"}' } };

test("checkpoint success chains its token and records the committed release before entry failure", async (t) => {
  const checkpoint = { ...release, version: 13, revision: 1, write_token: '"7:13:1"' };
  const events = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === root) {
      assert.equal(init.headers.get("If-Match"), release.write_token);
      events.push("release");
      return json({ world: { version_context: checkpoint, notes: "Notes" } });
    }
    assert.equal(init.headers.get("If-Match"), checkpoint.write_token);
    assert.deepEqual(events, ["release", "recorded"]);
    events.push("entry");
    return json({ code: "ENTITY_NAME_EXISTS", error: "Duplicate entity" }, 409);
  });
  let committed;
  const result = await saveEntityEdit({ ...saveOptions, onWorldSaved: (world) => { committed = world; events.push("recorded"); } });
  assert.equal(result.status, 409);
  assert.deepEqual(committed.version_context, checkpoint);
  assert.deepEqual(events, ["release", "recorded", "entry"]);
});

test("failed checkpoint never attempts the entity mutation", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ code: "NAME_EXISTS", error: "Version exists" }, 409));
  await assert.rejects(saveEntityEdit({ ...saveOptions, onWorldSaved: () => assert.fail("No commit") }), (error) => error instanceof VersionValidationError && error.field === "version_name");
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("version-detail validation errors keep safe fallback messages and optional field names", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ code: "OTHER_ERROR" }, 409));
  await assert.rejects(
    saveEntityEdit({ ...saveOptions, onWorldSaved: () => assert.fail("No commit") }),
    (error) => error instanceof VersionValidationError &&
      error.message === "Could not save version details." && error.field === undefined,
  );

  globalThis.fetch.mock.mockImplementation(async () => json({ code: "NAME_EXISTS", error: "Already used" }, 409));
  await assert.rejects(
    saveEntityEdit({ ...saveOptions, onWorldSaved: () => assert.fail("No commit") }),
    (error) => error instanceof VersionValidationError && error.field === "version_name",
  );
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("a concurrent draft change after notes commit stops the entry save without retry", async (t) => {
  let recorded = false;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === root) return json({ world: { version_context: next } });
    assert.equal(recorded, true);
    assert.equal(init.headers.get("If-Match"), next.write_token);
    return json({ code: "VERSION_CHANGED" }, 409);
  });
  await assert.rejects(saveEntityEdit({ ...saveOptions, context: pending, worldPatch: { notes: "changed notes" }, onWorldSaved: () => { recorded = true; } }), VersionConflictError);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("collaborator first save uses the release token, then navigates to the returned draft", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, `${root}/entities`);
    assert.equal(init.headers.get("If-Match"), release.write_token);
    return json({ entity: { entity_id: 3 }, version_context: pending });
  });
  const response = await saveEntityEdit({ ...saveOptions, worldPatch: undefined, onWorldSaved: () => assert.fail("No separate version creation") });
  assert.equal(versionSuffix((await response.json()).version_context), "?version=pending");
  assert.equal(versionSuffix(release), "");
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});
