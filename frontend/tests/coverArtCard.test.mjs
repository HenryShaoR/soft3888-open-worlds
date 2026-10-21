import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";
import { createHooks, withHooks } from "./helpers/hooks.mjs";

const hooksURL = new URL("./helpers/hooks.mjs", import.meta.url).href;
const loader = registerTypeScript((source, url) => {
  if (!url.endsWith("/CoverArtCard.tsx")) return source;
  return source.replace('from "react";', `from "${hooksURL}";`)
    .replace('import { useToast } from "../../Context";', 'const useToast = () => ({ showToast: (...args) => globalThis.coverToasts.push(args) });')
    .replace('import.meta.env.VITE_API_URL', '"http://localhost:8000"');
});
const { CoverArtCard } = await import("../src/Components/Form/CoverArtCard.tsx");
loader.deregister();

function nodes(tree, predicate) {
  if (!tree || typeof tree !== "object") return [];
  return [...(predicate(tree) ? [tree] : []), ...[tree.props?.children].flat(Infinity).flatMap((child) => nodes(child, predicate))];
}

for (const target of ["world", "entity"]) {
  test(`${target} artwork stays optional; only generation requires a prompt`, async (t) => {
    globalThis.coverToasts = [];
    t.after(() => delete globalThis.coverToasts);
    t.mock.method(globalThis, "fetch", async () => Response.json({ s3_key: "images/cover.webp", image_url: "https://example.com/cover.webp" }));
    const previousWindow = globalThis.window;
    globalThis.window = { setTimeout, clearTimeout };
    t.after(() => {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    });
    const state = createHooks();
    const accepted = [];
    const render = () => withHooks(state, () => CoverArtCard({
      id: "cover", title: "Cover", subtitle: "Optional", target, name: "Moonsea",
      description: "Twin moons above a sea", onAccept: (cover) => accepted.push(cover), children: null,
    }));
    const input = (tree) => nodes(tree, (node) => node.type === "textarea")[0];
    const generate = (tree) => nodes(tree, (node) => node.props?.children === "Generate Cover")[0];

    // Native required would prevent the enclosing world/entity form submitting.
    assert.ok(!input(render()).props.required);
    assert.equal(generate(render()).props.type, "button");
    for (const value of ["", " \n\t "]) {
      input(render()).props.onChange({ target: { value } });
      await generate(render()).props.onClick();
      assert.equal(globalThis.fetch.mock.calls.length, 0);
      assert.deepEqual(globalThis.coverToasts.at(-1), ["Add creative direction before generating an image.", "info"]);
      assert.equal(nodes(render(), (node) => node.props?.role === "alert").length, 0);
    }

    input(render()).props.onChange({ target: { value: "  Watercolor skyline  " } });
    globalThis.fetch.mock.mockImplementationOnce(async () => Response.json({ error: "Generation unavailable" }, { status: 503 }));
    await generate(render()).props.onClick();
    assert.deepEqual(globalThis.coverToasts.at(-1), ["Generation unavailable", "error"]);
    assert.equal(nodes(render(), (node) => node.props?.role === "alert").length, 0);

    await generate(render()).props.onClick();
    assert.equal(globalThis.fetch.mock.calls.length, 2);
    assert.deepEqual(JSON.parse(globalThis.fetch.mock.calls[0].arguments[1].body), {
      target, title: "Moonsea", additional_input: "Watercolor skyline", description: "Twin moons above a sea",
    });
    assert.deepEqual(accepted, []);
    nodes(render(), (node) => node.type === "img")[0].props.onError();
    assert.deepEqual(globalThis.coverToasts.at(-1), ["The preview could not load. Reject this image and try again.", "error"]);
    assert.equal(nodes(render(), (node) => node.props?.role === "alert").length, 0);
    assert.equal(nodes(render(), (node) => node.props?.children === "Accept this Cover Image")[0].props.disabled, true);
  });
}
