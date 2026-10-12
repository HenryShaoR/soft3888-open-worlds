import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";
import { createHooks, withHooks } from "./helpers/hooks.mjs";

// Mock only hooks in the units under test; use real JSX elements/API client.
const hooksURL = new URL("./helpers/hooks.mjs", import.meta.url).href;
const loader = registerTypeScript((source, url) => {
  if (/\/(CommentItem.tsx|CommentForm.tsx|useComments.ts)$/.test(url)) {
    source = source.replace('from "react"', `from "${hooksURL}"`);
  }
  return source.replace('import.meta.env.VITE_API_URL', '"http://localhost:8000"');
});
const { CommentItem } = await import("../src/Components/World/CommentItem.tsx");
const { CommentForm } = await import("../src/Components/World/CommentForm.tsx");
const { buildCommentTree } = await import("../src/Components/World/commentTypes.ts");
const { useComments } = await import("../src/Components/World/useComments.ts");
loader.deregister();
const initial = {
  comment_id: 15, world_id: 10, reply_to: null, content: "Hello", author: { user_id: 7, username: "Jason" },
  created_version: 1, created_version_name: "v1", updated_version: 1, updated_version_name: "v1",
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

async function setup(t, rows = [initial]) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === undefined) return Response.json({ comments: rows });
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
    node: buildCommentTree(model().comments)[0],
    currentUser: userId == null ? null : { user_id: userId, username: "Jason" }, ownerId: 1,
    actions: model().actions,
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
  assert.equal(requests[1].init.method, "POST");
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
  const pending = likeButton(item()).props.onClick();
  await likeButton(item()).props.onClick();
  assert.equal(requests.length, 1);
  unmount();
  requests[0].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await pending;
  assert.equal(model().comments[0].like_count, 12);
});

test("late edit cannot overwrite a newer like count", async (t) => {
  const { requests, model } = await setup(t);
  const edit = model().actions.edit(15, "Updated");
  const like = model().actions.toggleLike(15);
  requests[1].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await like;
  requests[0].resolve(Response.json({ comment: { ...initial, content: "Updated" } }));
  await edit;
  assert.equal(model().comments[0].content, "Updated");
  assert.equal(model().comments[0].like_count, 13);
});


test("late edit and like responses cannot restore a deleted comment", async (t) => {
  const { requests, model } = await setup(t);
  const edit = model().actions.edit(15, "Updated");
  const like = model().actions.toggleLike(15);
  const remove = model().actions.remove(15);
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
    [Response.json({ detail: "Not Found" }, { status: 404 }), "Could not update comment (HTTP 404: Not Found)"],
    [new Response("Internal Server Error", { status: 500 }), "Could not update comment (HTTP 500)"],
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


const replyButton = tree => find(tree, node => node.props?.children === "Reply");
const repliesToggle = tree => find(tree, node => node.props?.["aria-expanded"] !== undefined);
const replyForm = tree => find(tree, node => node.type === CommentForm);
const article = tree => find(tree, node => node.type === "article");

test("Reply opens the parent's inline form; Cancel closes it; guests cannot reply", async (t) => {
  const { item, requests } = await setup(t);
  assert.equal(replyForm(item()), undefined);
  replyButton(item()).props.onClick();
  assert.equal(replyForm(item()).props.mode, "reply");
  replyForm(item()).props.onCancel();
  assert.equal(replyForm(item()), undefined);
  assert.equal(replyButton(item(null)), undefined);
  assert.equal(requests.length, 0);
});

test("posting a reply sends its parent, updates direct count, expands and renders immediately", async (t) => {
  const { item, requests, model } = await setup(t);
  replyButton(item()).props.onClick();
  const submit = replyForm(item()).props.onSubmit("A reply");
  assert.deepEqual(JSON.parse(requests[0].init.body), { content: "A reply", reply_to: 15 });
  assert.equal(requests[0].url, "http://localhost:8000/worlds/10/comments");
  requests[0].resolve(Response.json({ comment: { ...initial, comment_id: 16, reply_to: 15, content: "A reply" } }));
  await submit;
  assert.equal(replyForm(item()), undefined);
  assert.equal(model().comments.length, 2);
  assert.equal(repliesToggle(item()).props["aria-expanded"], true);
  const child = find(item(), node => node.type === CommentItem);
  assert.equal(child.props.node.comment.content, "A reply");
  assert.equal(child.props.depth, 1);
  assert.deepEqual(repliesToggle(item()).props.children, ["Hide", " ", 1, " ", "reply"]);
  repliesToggle(item()).props.onClick();
  assert.equal(repliesToggle(item()).props["aria-expanded"], false);
  assert.equal(find(item(), node => node.type === CommentItem), undefined);
  repliesToggle(item()).props.onClick();
  assert.ok(find(item(), node => node.type === CommentItem));
  assert.equal(requests.length, 1);
});

test("recursive children increment depth, keep controls and cap indentation without limiting nesting", async (t) => {
  const rows = [initial, { ...initial, comment_id: 16, reply_to: 15 }, { ...initial, comment_id: 17, reply_to: 16 }];
  const { item, requests, model } = await setup(t, rows);
  assert.equal(article(item()).props.style["--comment-depth"], 0);
  repliesToggle(item()).props.onClick();
  const child = find(item(), node => node.type === CommentItem);
  const childState = createHooks();
  const renderChild = () => withHooks(childState, () => CommentItem({ ...child.props,
    node: buildCommentTree(model().comments)[0].replies[0] }));
  assert.equal(article(renderChild()).props["data-depth"], 1);
  assert.equal(article(renderChild()).props.style["--comment-depth"], 1);
  assert.ok(find(renderChild(), node => node.props?.children === "Edit"));
  assert.ok(find(renderChild(), node => node.props?.["aria-label"] === "Delete comment by Jason"));
  assert.ok(replyButton(renderChild()));
  const like = likeButton(renderChild()).props.onClick();
  requests[0].resolve(Response.json({ like_count: 13, liked_by_current_user: true }));
  await like;
  assert.equal(likeButton(renderChild()).props.children, 13);
  repliesToggle(renderChild()).props.onClick();
  const grandchild = find(renderChild(), node => node.type === CommentItem);
  const grandchildState = createHooks();
  const grandchildTree = withHooks(grandchildState, () => CommentItem(grandchild.props));
  assert.equal(article(grandchildTree).props["data-depth"], 2);
  assert.equal(article(grandchildTree).props.style["--comment-depth"], 2);
  const deepTree = withHooks(createHooks(), () => CommentItem({ ...grandchild.props, depth: 100 }));
  assert.equal(article(deepTree).props["data-depth"], 100);
  assert.equal(article(deepTree).props.style["--comment-depth"], 6);
});

test("reply form prevents empty/repeated submissions and retains errors and drafts for retry", async (t) => {
  const { item, requests } = await setup(t);
  replyButton(item()).props.onClick();
  const formState = createHooks();
  const renderForm = () => withHooks(formState, () => CommentForm(replyForm(item()).props));
  const event = { preventDefault() {} };
  assert.equal(find(renderForm(), node => node.type === "textarea").props.autoFocus, true);
  await renderForm().props.onSubmit(event);
  assert.equal(requests.length, 0);
  find(renderForm(), node => node.type === "textarea").props.onChange({ target: { value: "  Reply draft  " } });
  const failed = renderForm().props.onSubmit(event);
  await renderForm().props.onSubmit(event);
  assert.equal(requests.length, 1);
  assert.equal(JSON.parse(requests[0].init.body).content, "Reply draft");
  assert.equal(find(renderForm(), node => node.type === "textarea").props.disabled, true);
  requests[0].resolve(Response.json({ error: "Cannot save reply" }, { status: 500 }));
  await failed;
  assert.equal(find(renderForm(), node => node.props?.role === "alert").props.children, "Cannot save reply");
  assert.equal(find(renderForm(), node => node.type === "textarea").props.value, "  Reply draft  ");
  const retry = renderForm().props.onSubmit(event);
  requests[1].resolve(Response.json({ comment: { ...initial, comment_id: 16, reply_to: 15 } }));
  await retry;
  assert.equal(replyForm(item()), undefined);
  assert.equal(repliesToggle(item()).props["aria-expanded"], true);
});

test("deleting a parent promotes its direct replies and keeps deeper relationships", async (t) => {
  const rows = [initial, { ...initial, comment_id: 16, reply_to: 15 }, { ...initial, comment_id: 17, reply_to: 16 }];
  const { requests, model } = await setup(t, rows);
  const edit = model().actions.edit(16, "Changed");
  const remove = model().actions.remove(15);
  requests[1].resolve(Response.json({ success: true }));
  await remove;
  requests[0].resolve(Response.json({ comment: { ...rows[1], content: "Changed" } }));
  await edit;
  assert.equal(model().comments.find(row => row.comment_id === 16).reply_to, null);
  assert.equal(model().comments.find(row => row.comment_id === 17).reply_to, 16);
  const tree = buildCommentTree(model().comments);
  assert.equal(tree[0].comment.comment_id, 16);
  assert.equal(tree[0].replies[0].comment.comment_id, 17);
});


test("delete confirmation blocks repeated clicks, shows failures and permits retry", async (t) => {
  const { item, requests, model } = await setup(t);
  find(item(), node => node.props?.["aria-label"] === "Delete comment by Jason").props.onClick();
  const modal = () => find(item(), node => node.props?.title === "Delete comment");
  const confirm = () => find(modal(), node => node.props?.variant === "danger");
  const failed = confirm().props.onClick();
  await confirm().props.onClick();
  modal().props.onClose();
  assert.ok(modal());
  assert.equal(requests.length, 1);
  assert.equal(confirm().props.isLoading, true);
  requests[0].resolve(Response.json({ error: "Cannot delete" }, { status: 403 }));
  await failed;
  assert.equal(find(modal(), node => node.props?.role === "alert").props.children, "Cannot delete");
  assert.equal(model().comments.length, 1);
  const retry = confirm().props.onClick();
  requests[1].resolve(Response.json({ success: true }));
  await retry;
  assert.deepEqual(model().comments, []);
});

test("create and edit share status-aware error handling without changing comment state", async (t) => {
  const { model, requests } = await setup(t);
  const create = model().actions.create("New comment");
  requests[0].resolve(Response.json({ detail: "Not Found" }, { status: 404 }));
  await assert.rejects(create, /Could not update comment \(HTTP 404: Not Found\)/);
  const edit = model().actions.edit(15, "Changed");
  requests[1].resolve(new Response("Internal Server Error", { status: 500 }));
  await assert.rejects(edit, /Could not update comment \(HTTP 500\)/);
  const malformed = model().actions.create("New comment");
  requests[2].resolve(new Response("Not JSON", { status: 200 }));
  await assert.rejects(malformed, /Server returned an invalid comment response/);
  assert.deepEqual(model().comments, [initial]);
});

test("toggle trusts server state when the displayed like state is stale", async (t) => {
  const { requests, model, item } = await setup(t);
  const click = likeButton(item()).props.onClick();
  assert.equal(requests[0].init.method, "POST");
  assert.equal(requests[0].init.body, undefined);
  assert.equal(requests[0].url, "http://localhost:8000/comments/15/like");
  // Another tab already liked this comment, so this toggle removes that like.
  requests[0].resolve(Response.json({ like_count: 11, liked_by_current_user: false }));
  await click;
  assert.equal(likeButton(item()).props["aria-pressed"], false);
  assert.equal(likeButton(item()).props.children, 11);
  assert.equal(model().comments[0].content, initial.content);
});

test("malformed successful toggle responses leave comment state intact", async (t) => {
  const { requests, model, item } = await setup(t);
  for (const invalid of [
    { like_count: -1, liked_by_current_user: true },
    { like_count: 1.5, liked_by_current_user: true },
    { like_count: "13", liked_by_current_user: true },
    { like_count: Number.MAX_SAFE_INTEGER + 1, liked_by_current_user: true },
    { like_count: 13, liked_by_current_user: "true" },
    { like_count: 13 },
    null,
  ]) {
    const click = likeButton(item()).props.onClick();
    requests.at(-1).resolve(Response.json(invalid));
    await click;
    assert.deepEqual(model().comments, [initial]);
    assert.match(find(item(), node => node.props?.role === "alert").props.children, /invalid .*response/);
    assert.equal(likeButton(item()).props.disabled, false);
  }
});

test("toggle response updates only its target comment and like fields", async (t) => {
  const other = { ...initial, comment_id: 16, content: "Another comment" };
  const { requests, model } = await setup(t, [initial, other]);
  const pending = model().actions.toggleLike(15);
  requests[0].resolve(Response.json({
    like_count: 13, liked_by_current_user: true,
    content: "Unexpected content", reply_to: 16, author: { user_id: 999, username: "Wrong author" },
  }));
  await pending;
  assert.deepEqual(model().comments, [
    { ...initial, like_count: 13, liked_by_current_user: true }, other,
  ]);
});

test("network failure does not automatically replay a toggle", async (t) => {
  const { model, item } = await setup(t);
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async () => {
    attempts += 1;
    throw new TypeError("Connection lost");
  });
  await likeButton(item()).props.onClick();
  await tick();
  assert.equal(attempts, 1);
  assert.deepEqual(model().comments, [initial]);
  assert.equal(find(item(), node => node.props?.role === "alert").props.children, "Connection lost");
  assert.equal(likeButton(item()).props.disabled, false);
});

test("editing updates the displayed edit version and preserves posting version and likes", async (t) => {
  const { requests, model, item } = await setup(t);
  const edit = model().actions.edit(15, "Updated");
  assert.deepEqual(JSON.parse(requests[0].init.body), { content: "Updated" });
  requests[0].resolve(Response.json({ comment: {
    ...initial, content: "Updated", updated_at: "2026-10-04T00:00:00Z",
    updated_version: 2, updated_version_name: "v2", created_version: 999,
    created_version_name: "Wrong version", like_count: 999,
  } }));
  await edit;
  assert.equal(model().comments[0].created_version, 1);
  assert.equal(model().comments[0].created_version_name, "v1");
  assert.equal(model().comments[0].updated_version, 2);
  assert.equal(model().comments[0].updated_version_name, "v2");
  assert.equal(model().comments[0].like_count, 12);
  assert.ok(find(item(), node => node.type === "strong" && node.props.children === "v2"));
});
