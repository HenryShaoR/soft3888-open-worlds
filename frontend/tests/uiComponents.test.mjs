import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { registerTypeScript } from "./helpers/typescript.mjs";

const loader = registerTypeScript((source, url) => url.endsWith("/Modal.tsx")
  ? source.replace('import { createPortal } from "react-dom";', "const createPortal = (children) => children;")
  : source);
const { Modal } = await import("../src/Components/UI/Modal.tsx");
const { Button } = await import("../src/Components/UI/Button.tsx");
loader.deregister();

globalThis.document = { body: {} };

test("closed modal renders nothing", () => {
  const html = renderToStaticMarkup(React.createElement(Modal, { isOpen: false, onClose() {}, children: "Hidden" }));
  assert.equal(html, "");
});

test("open modal renders its accessible content, custom width and close button", () => {
  const html = renderToStaticMarkup(React.createElement(Modal, {
    isOpen: true, onClose() {}, title: "Edit world", description: "Review changes", maxWidth: "5xl",
    zIndex: "z-[70]", children: React.createElement("p", null, "Modal body"),
  }));
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /Edit world/);
  assert.match(html, /Review changes/);
  assert.match(html, /Modal body/);
  assert.match(html, /max-w-5xl/);
  assert.match(html, /z-\[70\]/);
  assert.match(html, /aria-label="Close dialog"/);
});

test("modal header and close button can both be omitted", () => {
  const html = renderToStaticMarkup(React.createElement(Modal, {
    isOpen: true, onClose() {}, showCloseButton: false, children: "Body only",
  }));
  assert.match(html, /Body only/);
  assert.doesNotMatch(html, /Close dialog|<h3|<p class=/);
});

test("button variants render their children and loading state disables interaction", () => {
  const regular = renderToStaticMarkup(React.createElement(Button, { variant: "danger", size: "lg" }, "Delete"));
  assert.match(regular, /Delete/);
  assert.match(regular, /bg-red-500/);
  assert.match(regular, /px-6 py-3\.5/);

  const loading = renderToStaticMarkup(React.createElement(Button, {
    isLoading: true, leftIcon: React.createElement("i", null, "icon"), children: "Saving",
  }));
  assert.match(loading, /disabled=""/);
  assert.match(loading, /animate-spin/);
  assert.match(loading, /Saving/);
  assert.doesNotMatch(loading, /<i>icon<\/i>/);
});
