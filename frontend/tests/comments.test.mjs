import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyComment, buildCommentTree, commentPermissions } from "../src/Components/World/commentTypes.ts";

// Exercise JSX with the existing Node runner and TypeScript dependency.
const hooks = registerTypeScript();
const { CommentItem } = await import("../src/Components/World/CommentItem.tsx");
const { CommentForm } = await import("../src/Components/World/CommentForm.tsx");
const { UserAvatar } = await import("../src/Components/UI/UserAvatar.tsx");
hooks.deregister();
const comment = {
  comment_id: 15, world_id: 10, reply_to: null, content: "A fascinating world!", author: { user_id: 7, username: "Jason" },
  like_count: 12, liked_by_current_user: false,
  created_version: 1, created_version_name: "v1", updated_version: 1, updated_version_name: "v1",
  created_at: "2026-10-03T00:00:00Z", updated_at: "2026-10-03T00:00:00Z",
};
const noop = async () => {};
const renderItem = (userId, overrides = {}) => renderToStaticMarkup(createElement(CommentItem, {
  node: { comment: { ...comment, ...overrides }, replies: [] },
  currentUser: userId == null ? null : { user_id: userId, username: "Jason" }, ownerId: 1,
  actions: { create: noop, edit: noop, remove: noop, toggleLike: noop },
}));

test("authors see Edit and delete; auth IDs may be strings", () => {
  assert.deepEqual(commentPermissions(comment, "7", 1), { canEdit: true, canDelete: true });
  assert.match(renderItem("7"), />Edit</);
  assert.match(renderItem("7"), /Delete comment by Jason/);
});
test("world owners see delete but cannot edit another author's comment", () => {
  assert.match(renderItem(1), /Delete comment by Jason/);
  assert.doesNotMatch(renderItem(1), />Edit</);
});
test("unrelated users and guests see neither mutation control", () => {
  for (const userId of [99, null, undefined]) assert.doesNotMatch(renderItem(userId), /Delete comment by Jason|>Edit</);
});
test("deleted authors have no edit rights; owner can still moderate", () => {
  const deleted = { ...comment, author: { user_id: null, username: "Deleted user" } };
  assert.deepEqual(commentPermissions(deleted, null, 1), { canEdit: false, canDelete: false });
  assert.deepEqual(commentPermissions(deleted, 1, 1), { canEdit: false, canDelete: true });
});
test("content and names are escaped, timestamps and edited indicator render", () => {
  const html = renderItem(99, {
    content: '<script>alert("xss")</script>', author: { user_id: 7, username: "<img src=x onerror=alert(1)>" },
    updated_at: "2026-10-03T01:00:00Z",
  });
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /dateTime="2026-10-03T00:00:00Z"/);
  assert.match(html, /Edited/);
});
test("empty and whitespace forms disable submission; editing provides Save and Cancel", () => {
  for (const initialContent of ["", " \n\t"]) assert.match(renderToStaticMarkup(createElement(CommentForm, {
    initialContent, onSubmit: noop,
  })), /disabled=""/);
  const html = renderToStaticMarkup(createElement(CommentForm, {
    mode: "edit", initialContent: "Edited content", onSubmit: noop, onCancel: () => {},
  }));
  assert.match(html, />Save</);
  assert.match(html, />Cancel</);
  assert.doesNotMatch(html, /disabled=""/);
});
test("creation inserts and editing replaces without duplicates, preserving chronological order", () => {
  const later = { ...comment, comment_id: 16, created_at: "2026-10-03T01:00:00Z" };
  const created = applyComment([later], comment);
  assert.deepEqual(created.map((item) => item.comment_id), [15, 16]);
  const edited = applyComment(created, { ...comment, content: "Updated" });
  assert.equal(edited.length, 2);
  assert.equal(edited[0].content, "Updated");
  assert.equal(created[0].content, comment.content);
  assert.deepEqual(applyComment([comment], { ...comment, comment_id: 14 }).map((item) => item.comment_id), [14, 15]);
});


test("shared initial avatar, author, body and like state render", () => {
  const html = renderItem(7);
  assert.match(html, /aria-label="Jason avatar"/);
  assert.match(html, />J<\/span>/);
  assert.match(html, /A fascinating world!/);
  assert.match(html, /<time[^>]*>(?:within 1 minute|\d+ \w+ ago)<\/time>/);
  assert.match(html, />12<\/span>/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(renderItem(7, { liked_by_current_user: true }), /aria-pressed="true"/);
  assert.match(renderItem(null), /disabled=""[^>]*aria-label="Like comment by Jason"/);
});

const { formatRelativeTime } = await import("../src/utils/formatRelativeTime.ts");
test("relative time handles thresholds, singular/plural, invalid and future dates", () => {
  const now = Date.parse("2026-10-03T00:00:00Z");
  const cases = [[0, "within 1 minute"], [59, "within 1 minute"], [60, "1 minute ago"],
    [480, "8 minutes ago"], [3600, "1 hour ago"], [21600, "6 hours ago"], [86400, "1 day ago"],
    [345600, "4 days ago"], [2592000, "1 month ago"], [18144000, "7 months ago"],
    [31536000, "1 year ago"], [94608000, "3 years ago"]];
  for (const [seconds, expected] of cases) assert.equal(formatRelativeTime(new Date(now - seconds * 1000).toISOString(), now), expected);
  assert.equal(formatRelativeTime("invalid", now), "Unknown time");
  assert.equal(formatRelativeTime(new Date(now + 60000).toISOString(), now), "within 1 minute");
});


test("profile avatar retains the existing ID and unknown-user fallbacks", () => {
  assert.match(renderToStaticMarkup(createElement(UserAvatar, { userId: 7 })), />7<\/span>/);
  assert.match(renderToStaticMarkup(createElement(UserAvatar, {})), />\?<\/span>/);
});


test("tree builds nested replies in linear passes, preserving sibling order", () => {
  const rows = [comment, { ...comment, comment_id: 16, reply_to: 15 },
    { ...comment, comment_id: 17, reply_to: 16 }, { ...comment, comment_id: 18, reply_to: 15 }];
  const tree = buildCommentTree(rows);
  assert.equal(tree.length, 1);
  assert.deepEqual(tree[0].replies.map(node => node.comment.comment_id), [16, 18]);
  assert.equal(tree[0].replies[0].replies[0].comment.comment_id, 17);
  assert.equal(rows[0].replies, undefined);
  assert.equal(buildCommentTree([...rows].reverse())[0].replies[1].comment.comment_id, 16);
});
test("tree retains orphans, self references, cross-world parents and cyclic legacy data", () => {
  const rows = [
    { ...comment, comment_id: 1, reply_to: 2 }, { ...comment, comment_id: 2, reply_to: 1 },
    { ...comment, comment_id: 3, reply_to: 999 }, { ...comment, comment_id: 4, reply_to: 4 },
    { ...comment, comment_id: 5, world_id: 99, reply_to: 3 },
  ];
  const tree = buildCommentTree(rows);
  assert.deepEqual(tree.map(node => node.comment.comment_id), [1, 3, 4, 5]);
  assert.equal(tree[0].replies[0].comment.comment_id, 2);
  const seen = new Set();
  const walk = nodes => nodes.forEach(node => { assert.ok(!seen.has(node.comment.comment_id)); seen.add(node.comment.comment_id); walk(node.replies); });
  walk(tree);
  assert.equal(seen.size, rows.length);
});
test("collapsed direct reply count and top-level indentation render", () => {
  const tree = buildCommentTree([comment, { ...comment, comment_id: 16, reply_to: 15 },
    { ...comment, comment_id: 17, reply_to: 16 }]);
  const html = renderToStaticMarkup(createElement(CommentItem, { node: tree[0],
    currentUser: { user_id: 7, username: "Jason" }, ownerId: 1,
    actions: { create: noop, edit: noop, remove: noop, toggleLike: noop } }));
  assert.match(html, /data-depth="0"/);
  assert.match(html, /--comment-depth:0/);
  assert.match(html, /View 1 reply/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /data-comment-id="16"/);
});

test("comments display posting and last-edited world version names", () => {
  const original = renderItem(7);
  assert.match(original, /<strong[^>]*>v1<\/strong>/);
  assert.doesNotMatch(original, /Posted:/);
  assert.doesNotMatch(original, /Edited:/);
  const edited = renderItem(7, {
    updated_at: "2026-10-04T00:00:00Z", updated_version: 2, updated_version_name: "v2",
  });
  assert.match(edited, /<strong[^>]*>v1<\/strong>/);
  assert.match(edited, /Edited <strong[^>]*>v2<\/strong>/);
});

test("legacy comments show unknown versions and version names are escaped", () => {
  assert.match(renderItem(7, { created_version: null, created_version_name: null }), /<strong[^>]*>Version unavailable<\/strong>/);
  const html = renderItem(7, { created_version_name: "<script>bad</script>" });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
