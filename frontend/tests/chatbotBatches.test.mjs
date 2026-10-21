import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";
import { createHooks, withHooks } from "./helpers/hooks.mjs";

const hooksURL = new URL("./helpers/hooks.mjs", import.meta.url).href;
const loader = registerTypeScript((source, url) => {
  if (url.endsWith("/ChatbotButton.tsx")) {
    source = source.replace('from "react";', `from "${hooksURL}";`)
      .replace('import { useNavigate, useLocation } from "react-router-dom";', 'const useNavigate = () => () => {}; const useLocation = () => ({ state: null });')
      .replace('import { MarkdownEditor } from "../Markdown/MarkdownEditor.tsx";', 'const MarkdownEditor = () => null;')
      .replace('import { useToast } from "../../Context/Toast";', 'const useToast = () => ({ showToast: (...args) => globalThis.chatbotToasts.push(args) });');
  }
  return source.replace('import.meta.env.VITE_API_URL', '"http://localhost:8000"');
});
const { ChatbotButton } = await import("../src/Components/UI/ChatbotButton.tsx");
loader.deregister();

function nodes(tree, predicate = () => true) {
  if (!tree || typeof tree !== "object") return [];
  return [...(predicate(tree) ? [tree] : []), ...[tree.props?.children].flat(Infinity).flatMap((child) => nodes(child, predicate))];
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const footer = (tree) => nodes(tree, (node) => node.props?.["data-batch-id"])[0];
const accepts = (tree) => nodes(tree, (node) => node.props?.["data-mode"] === "accept");
const edits = (tree) => nodes(tree, (node) => node.props?.["data-mode"] === "edit");
const clickFooter = (tree) => footer(tree).props.onClick({ currentTarget: { dataset: { batchId: "relations-batch" } } });
const clickAccept = (node) => node.props.onClick({ currentTarget: { dataset: { messageId: node.props["data-message-id"], mode: node.props["data-mode"] } } });
const context = { world: { id: "1", title: "Hogwarts", description: "", tags: [] } };
const proposals = [20, 30, 40].map((other_entity_id, batch_index) => ({
  function: "relation_creation", target: "relation", operation: "create",
  batch_id: "relations-batch", batch_index, batch_count: 3,
  arguments: { other_entity_id, relation_type: "ally", directed: false, direction: "outgoing", color: "#8d74ff" },
  content: `**Relationship:**\nHouse 10 ↔ House ${other_entity_id}\n\n**Type:**\nally`,
  base: { world_id: "1", entity_id: "10", relation: null },
}));

async function setup(t, props = {}, replyProposals = proposals) {
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.chatbotToasts = [];
  t.mock.method(globalThis, "fetch", async () => Response.json({ response: "", proposals: replyProposals }));
  const state = createHooks();
  const render = () => {
    const tree = withHooks(state, () => ChatbotButton({ context, ...props }));
    state.mount();
    return tree;
  };
  nodes(render(), (node) => node.props?.["aria-label"] === "Open AI assistant")[0].props.onClick();
  const textarea = nodes(render(), (node) => node.props?.["aria-label"] === "Prompt for AI assistant")[0];
  textarea.props.onChange({ target: { value: "Create house relationships" } });
  await nodes(render(), (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  render();
  return render;
}

// These tests drive the real widget handlers with mocked hooks and HTTP, not a DOM.
test("relationship cards are collapsible and have one Accept All footer after the last card", async (t) => {
  const applied = [];
  const render = await setup(t, { onApply: async (proposal) => applied.push(proposal.arguments.other_entity_id) });
  let tree = render();
  assert.equal(accepts(tree).length, 3);
  assert.equal(nodes(tree, (node) => node.props?.["data-batch-id"]).length, 1);
  assert.equal(footer(tree).props.children, "Accept All");
  const order = nodes(tree);
  assert.ok(order.indexOf(footer(tree)) > order.indexOf(accepts(tree).at(-1)));
  const previews = nodes(tree, (node) => node.type === "button" && node.props["aria-expanded"] === false);
  assert.equal(previews.length, 3);
  previews[0].props.onClick();
  assert.equal(nodes(render(), (node) => node.type === "button" && node.props["aria-expanded"] === true).length, 1);
  clickFooter(render());
  await tick();
  tree = render();
  assert.deepEqual(applied, [20, 30, 40]);
  assert.equal(footer(tree).props.disabled, true);
  assert.ok(accepts(tree).every((node) => node.props.disabled));
  assert.equal(globalThis.chatbotToasts.at(-1)[0], "3 relationships created successfully.");
});

test("Accept All skips individually accepted relationships and stops on failure before retrying the remainder", async (t) => {
  const applied = [];
  let fail = true;
  const render = await setup(t, { onApply: async (proposal) => {
    applied.push(proposal.arguments.other_entity_id);
    if (fail && proposal.arguments.other_entity_id === 30) throw new Error("Relationship save failed");
  } });
  clickAccept(accepts(render())[0]);
  await tick();
  clickFooter(render());
  await tick();
  assert.deepEqual(applied, [20, 30]);
  assert.equal(nodes(render(), (node) => node.props?.role === "alert")[0].props.children, "Relationship save failed");
  fail = false;
  clickFooter(render());
  await tick();
  assert.deepEqual(applied, [20, 30, 30, 40]);
  assert.equal(footer(render()).props.disabled, true);
});

test("pending batches block duplicate bulk and individual clicks", async (t) => {
  const applied = [];
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const render = await setup(t, { onApply: async (proposal) => {
    applied.push(proposal.arguments.other_entity_id);
    if (applied.length === 1) await pending;
  } });
  const tree = render();
  clickFooter(tree);
  clickFooter(tree);
  clickAccept(accepts(tree)[1]);
  assert.deepEqual(applied, [20]);
  assert.equal(footer(render()).props.children, "Accepting relationships…");
  release();
  await tick();
  assert.deepEqual(applied, [20, 30, 40]);
});

test("Accept All immediately saves relationships even when an entity editor is open", async (t) => {
  const saved = [];
  const relation = { world_id: "1", entity_id: "10", relations: [], entities: [] };
  const render = await setup(t, {
    context: { ...context, relation },
    handlers: { relation: () => { throw new Error("Accept must save immediately"); } },
    onApply: async (proposal, mode) => { assert.equal(mode, "accept"); saved.push(proposal.arguments.other_entity_id); },
  });
  clickFooter(render());
  await tick();
  assert.deepEqual(saved, [20, 30, 40]);
  assert.equal(footer(render()).props.disabled, true);
  assert.equal(globalThis.chatbotToasts.at(-1)[0], "3 relationships created successfully.");
});

test("Edit delegates to the global navigation handler and Accept All skips the edited proposal", async (t) => {
  const applied = [];
  const render = await setup(t, { context: { ...context, relation: { world_id: "1", entity_id: "10", relations: [], entities: [] } },
    handlers: { relation: () => { throw new Error("Edit must open the related entity page"); } },
    onApply: async (proposal, mode) => applied.push([proposal.arguments.other_entity_id, mode]),
  });
  assert.equal(edits(render()).length, 3);
  clickAccept(edits(render())[0]);
  await tick();
  assert.equal(edits(render())[0].props.disabled, true);
  clickFooter(render());
  await tick();
  assert.deepEqual(applied, [[20, "edit"], [30, "accept"], [40, "accept"]]);
});

for (const target of ["world", "entity"]) {
  const args = target === "world" ? { title: "Moonsea", genre: "Fantasy", tags: [], description: "World lore." }
    : { name: "Keeper", entity_type: "character", tags: [], description: "Entity lore." };
  test(`${target} creation routes both Accept and Edit through the creation action handler`, async (t) => {
    for (const mode of ["accept", "edit"]) {
      const applied = [];
      const proposal = { function: `create_${target}`, target, operation: "create", arguments: args, content: "New lore", base: null };
      const render = await setup(t, { handlers: { [target]: () => { throw new Error("Must not apply a creation to the current draft"); } },
        onApply: async (change, action) => applied.push([change.function, action]),
      }, [proposal]);
      assert.equal(edits(render()).length, 1);
      clickAccept((mode === "edit" ? edits : accepts)(render())[0]);
      await tick();
      assert.deepEqual(applied, [[`create_${target}`, mode]]);
    }
  });
  for (const operation of ["patch", "update"]) {
    test(`${operation}_${target} shows only Accept and applies to the current editor`, async (t) => {
      const applied = [];
      const proposal = { function: `${operation}_${target}`, target, operation,
        arguments: operation === "patch" ? { section: "Lore", replacement_section: "New lore" } : { description: "New lore" },
        base: { description: "Lore", tags: [] }, content: "New lore",
      };
      const render = await setup(t, { handlers: { [target]: (_proposal, mode) => applied.push(mode) },
        onApply: () => { throw new Error("Should use the open document editor"); },
      }, [proposal]);
      assert.equal(edits(render()).length, 0);
      clickAccept(accepts(render())[0]);
      await tick();
      assert.deepEqual(applied, ["accept"]);
    });
  }
}
