import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { registerTypeScript } from "./helpers/typescript.mjs";
import { createHooks, withHooks } from "./helpers/hooks.mjs";

const hooksURL = new URL("./helpers/hooks.mjs", import.meta.url).href;
// Exercise the real wrapper's error handling; the editor reports its documented
// onError callback here. These unit tests do not simulate the editor's parser.
const loader = registerTypeScript((source, url) => {
  if (!url.endsWith("/MarkdownEditor.tsx")) return source;
  return source
    .replace(/import \{ useState, useEffect, useRef, useMemo \} from "react";/,
      `import { useState, useEffect, useRef } from "${hooksURL}"; const useMemo = (factory) => factory();`)
    .replace(/import \{([^}]+)\} from "@mdxeditor\/editor";/, (_match, names) =>
      names.split(",").map((name) => name.trim()).filter((name) => name && !name.startsWith("type "))
        .map((name) => `const ${name} = () => null;`).join("\n"));
});
const { MarkdownEditor } = await import("../src/Components/Markdown/MarkdownEditor.tsx");
loader.deregister();

test("a Markdown parse error falls back to escaped text with line breaks preserved", () => {
  const text = "## History\n\nA malformed <tag and {expression}\n<script>alert(1)</script>";
  const view = MarkdownEditor({ content: text, readOnly: true, className: "chat-bubble" });
  const hooks = createHooks();
  const render = () => withHooks(hooks, () => view.type(view.props));
  let tree = render();
  const editor = tree.props.children;
  assert.equal(editor.props.markdown, text);
  editor.props.onError({ error: "Could not parse Markdown", source: text });
  tree = render();
  const fallback = tree.props.children;
  assert.equal(fallback.props.children, text);
  assert.match(fallback.props.className, /whitespace-pre-wrap/);
  assert.match(tree.props.className, /chat-bubble/);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /&lt;script&gt;alert/);
  assert.doesNotMatch(html, /<script>/);
});

test("new read-only text mounts a fresh renderer after a previous parse failure", () => {
  const first = MarkdownEditor({ content: "Malformed {", readOnly: true });
  const changed = MarkdownEditor({ content: "## Valid\n\nRepaired text.", readOnly: true });
  assert.notEqual(first.key, changed.key);
  const hooks = createHooks();
  const tree = withHooks(hooks, () => changed.type(changed.props));
  assert.equal(tree.props.children.props.markdown, changed.props.text);
});

test("blank previews stay empty and editable content is passed through unchanged", () => {
  assert.equal(MarkdownEditor({ content: " \n ", readOnly: true }), null);
  const source = String.raw`User text with literal \n and C:\notes\new.txt`;
  assert.equal(MarkdownEditor({ value: source }).props.text, source);
});
