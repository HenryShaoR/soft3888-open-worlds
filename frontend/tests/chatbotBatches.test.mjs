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
const { applyRelationProposals } = await import("../src/utils/aiChanges.ts");
loader.deregister();

function nodes(tree, predicate = () => true) {
  if (!tree || typeof tree !== "object") return [];
  return [...(predicate(tree) ? [tree] : []), ...[tree.props?.children].flat(Infinity).flatMap((child) => nodes(child, predicate))];
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const footer = (tree) => nodes(tree, (node) => node.props?.["data-batch-id"])[0];
const accepts = (tree) => nodes(tree, (node) => node.props?.["data-message-id"]);
const clickFooter = (tree) => footer(tree).props.onClick({ currentTarget: { dataset: { batchId: "relations-batch" } } });
const clickAccept = (node) => node.props.onClick({ currentTarget: { dataset: { messageId: node.props["data-message-id"] } } });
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

test("Accept All applies every local draft relationship in one atomic editor update", async (t) => {
  let draft = { world_id: "1", entity_id: "10", relations: [],
    entities: [20, 30, 40].map((id) => ({ id, name: `House ${id}`, entity_type: "faction" })) };
  let updates = 0;
  const render = await setup(t, { context: { ...context, relation: draft },
    handlers: { relation: () => { throw new Error("Must use one editor batch update"); } },
    onApplyRelationBatch: (batch) => {
      const relations = applyRelationProposals(draft, batch, "accept");
      draft = { ...draft, relations };
      updates++;
    },
  });
  clickFooter(render());
  await tick();
  assert.equal(updates, 1);
  assert.deepEqual(draft.relations.map((edge) => edge.other_entity_id), [20, 30, 40]);
  assert.equal(footer(render()).props.disabled, true);
  assert.match(globalThis.chatbotToasts.at(-1)[0], /Save the editor draft/);
});

test("a batch spanning saved entities and the open editor saves remote links then applies the local group once", async (t) => {
  let draft = { world_id: "1", entity_id: "10", relations: [],
    entities: [20, 30, 40].map((id) => ({ id, name: `House ${id}`, entity_type: "faction" })) };
  const mixed = structuredClone(proposals);
  mixed[1].base.entity_id = "20";
  const actions = [];
  const render = await setup(t, { context: { ...context, relation: draft },
    onApply: async (proposal) => actions.push(`saved:${proposal.base.entity_id}`),
    onApplyRelationBatch: (batch) => {
      draft = { ...draft, relations: applyRelationProposals(draft, batch, "accept") };
      actions.push(`draft:${batch.length}`);
    },
  }, mixed);
  clickFooter(render());
  await tick();
  assert.deepEqual(actions, ["saved:20", "draft:2"]);
  assert.deepEqual(draft.relations.map((row) => row.other_entity_id), [20, 40]);
  assert.equal(footer(render()).props.disabled, true);
});
