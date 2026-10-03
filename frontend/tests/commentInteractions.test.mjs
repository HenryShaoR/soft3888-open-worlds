import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createHooks, withHooks } from "./helpers/hooks.mjs";

// Mock only hooks in the two units under test; use real JSX elements/API client.
const hooksURL = new URL("./helpers/hooks.mjs", import.meta.url).href;
const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && context.parentURL) {
      const url = new URL(specifier, context.parentURL);
      for (const ext of [".tsx", ".ts"]) if (existsSync(fileURLToPath(url) + ext)) return next(url.href + ext, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!/\.(tsx|ts)$/.test(url)) return next(url, context);
    let source = readFileSync(fileURLToPath(url), "utf8");
    if (/\/(CommentItem.tsx|useComments.ts)$/.test(url)) source = source.replace('from "react"', `from "${hooksURL}"`);
    source = source.replace('import.meta.env.VITE_API_URL', '"http://localhost:8000"');
    return { format: "module", shortCircuit: true, source: ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
    }).outputText };
  },
});
const { CommentItem } = await import("../src/Components/World/CommentItem.tsx");
const { useComments } = await import("../src/Components/World/useComments.ts");
loader.deregister();
const initial = {
  comment_id: 15, world_id: 10, content: "Hello", author: { user_id: 7, username: "Jason" },
  created_at: "2026-10-03T00:00:00Z", updated_at: "2026-10-03T00:00:00Z",
  like_count: 12, liked_by_current_user: false,
};
function find(node, predicate) {
  if (!node || typeof node !== "object") return undefined;
  if (predicate(node)) return node;
  const children = [node.props?.children].flat(Infinity);
  for (const child of children) { const result = find(child, predicate); if (result) return result; }
}
const likeButton = (tree) => find(tree, (node) => node.props?.["aria-pressed"] !== undefined);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };

async function setup(t) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === undefined) return Response.json({ comments: [initial] });
    const pending = deferred();
    requests.push({ url, init, ...pending });
    return pending.promise;
  });
  const state = createHooks();
  const model = () => withHooks(state, () => useComments(10));
  model();
  const unmount = state.mount();
  await tick();
  const itemState = createHooks();
  const item = (userId = 7) => withHooks(itemState, () => CommentItem({
    comment: model().comments[0], userId, ownerId: 1,
    onLike: model().setLike, onEdit: model().edit, onDelete: model().remove,
  }));
  return { requests, model, item, unmount };
}

test("clicking Like updates count and pressed state, clicking again unlikes", async (t) => {
  const { requests, item } = await setup(t);
  const click = likeButton(item()).props.onClick();
  assert.equal(likeButton(item()).props.disabled, true);
  await likeButton(item()).props.onClick();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.credentials, "include");
  assert.equal(requests[0].init.method, "POST");
  requests[0].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await click;
  assert.equal(likeButton(item()).props.children, 13);
  assert.equal(likeButton(item()).props["aria-pressed"], true);
  const unlike = likeButton(item()).props.onClick();
  assert.equal(requests[1].init.method, "DELETE");
  requests[1].resolve(Response.json({ like_count: 12, liked_by_current_user: false }));
  await unlike;
  assert.equal(likeButton(item()).props.children, 12);
  assert.equal(likeButton(item()).props["aria-pressed"], false);
});

test("API failure preserves likes and exposes an error; retry succeeds", async (t) => {
  const { requests, item } = await setup(t);
  const click = likeButton(item()).props.onClick();
  requests[0].resolve(Response.json({ error: "Try again" }, { status: 500 }));
  await click;
  assert.equal(likeButton(item()).props.children, 12);
  assert.equal(likeButton(item()).props.disabled, false);
  assert.equal(find(item(), (node) => node.props?.role === "alert").props.children, "Try again");
  const retry = likeButton(item()).props.onClick();
  requests[1].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await retry;
  assert.equal(likeButton(item()).props.children, 13);
  assert.equal(find(item(), (node) => node.props?.role === "alert"), undefined);
});

test("guest cannot like and late response after unmount cannot update comments", async (t) => {
  const { requests, model, item, unmount } = await setup(t);
  await likeButton(item(null)).props.onClick();
  assert.equal(requests.length, 0);
  const pending = model().setLike(15, true);
  await model().setLike(15, true);
  assert.equal(requests.length, 1);
  unmount();
  requests[0].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await pending;
  assert.equal(model().comments[0].like_count, 12);
});

test("late edit cannot overwrite a newer like count", async (t) => {
  const { requests, model } = await setup(t);
  const edit = model().edit(15, "Updated");
  const like = model().setLike(15, true);
  requests[1].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await like;
  requests[0].resolve(Response.json({ comment: { ...initial, content: "Updated" } }));
  await edit;
  assert.equal(model().comments[0].content, "Updated");
  assert.equal(model().comments[0].like_count, 13);
});


test("late edit and like responses cannot restore a deleted comment", async (t) => {
  const { requests, model } = await setup(t);
  const edit = model().edit(15, "Updated");
  const like = model().setLike(15, true);
  const remove = model().remove(15);
  requests[2].resolve(Response.json({ success: true }));
  await remove;
  requests[1].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await like;
  requests[0].resolve(Response.json({ comment: { ...initial, content: "Updated" } }));
  await edit;
  assert.deepEqual(model().comments, []);
});


test("FastAPI and non-JSON failures expose HTTP status and preserve the like state", async (t) => {
  const { requests, item } = await setup(t);
  for (const [response, expected] of [
    [Response.json({ detail: "Not Found" }, { status: 404 }), "Could not update like (HTTP 404: Not Found)"],
    [new Response("Internal Server Error", { status: 500 }), "Could not update like (HTTP 500)"],
    [Response.json({}), "Server returned an invalid like response"],
  ]) {
    const click = likeButton(item()).props.onClick();
    requests.at(-1).resolve(response);
    await click;
    assert.equal(find(item(), (node) => node.props?.role === "alert").props.children, expected);
    assert.equal(likeButton(item()).props.children, 12);
    assert.equal(likeButton(item()).props["aria-pressed"], false);
    assert.equal(likeButton(item()).props.disabled, false);
  }
});
