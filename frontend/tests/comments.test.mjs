import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyComment, commentPermissions } from "../src/Components/World/commentTypes.ts";

// Exercise JSX with the existing Node runner and TypeScript dependency.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && context.parentURL) {
      const url = new URL(specifier, context.parentURL);
      for (const extension of [".tsx", ".ts"]) {
        if (existsSync(fileURLToPath(url) + extension)) return nextResolve(url.href + extension, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".tsx")) return {
      format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      }).outputText,
    };
    return nextLoad(url, context);
  },
});
const { CommentItem } = await import("../src/Components/World/CommentItem.tsx");
const { CommentForm } = await import("../src/Components/World/CommentForm.tsx");
hooks.deregister();
const comment = {
  comment_id: 15, world_id: 10, content: "A fascinating world!", author: { user_id: 7, username: "Jason" },
  created_at: "2026-10-03T00:00:00Z", updated_at: "2026-10-03T00:00:00Z",
};
const noop = async () => {};
const renderItem = (userId, overrides = {}) => renderToStaticMarkup(createElement(CommentItem, {
  comment: { ...comment, ...overrides }, userId, ownerId: 1, onEdit: noop, onDelete: noop,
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
    initialContent: "Edited content", onSubmit: noop, onCancel: () => {},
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
