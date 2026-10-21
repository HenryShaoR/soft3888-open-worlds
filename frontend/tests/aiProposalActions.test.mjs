import assert from "node:assert/strict";
import test from "node:test";
import { registerTypeScript } from "./helpers/typescript.mjs";

const loader = registerTypeScript();
const { applyAIProposalAction } = await import("../src/utils/aiProposalActions.ts");
const { applyEditorProposal, applyRelationProposal } = await import("../src/utils/aiChanges.ts");
loader.deregister();

const world = { id: "1", title: "Old world", genre: "Fantasy", tags: [], description: "Old lore" };
const entity = { id: "99", name: "Old entity", entity_type: "character", tags: [], description: "Old lore" };
const worldArgs = { title: "Moonsea", genre: "Fantasy", tags: ["Magic"], description: "New world lore" };
const entityArgs = { name: "Keeper", entity_type: "character", tags: ["Guide"], description: "New entity lore" };
const snapshot = { version: 7, revision: 1, is_approved: true, write_token: '"1:7:1"' };
const documentProposal = (target, operation = "create", args = target === "world" ? worldArgs : entityArgs) => ({
  function: `${operation}_${target}`, target, operation, arguments: args, content: "AI proposal", base: target === "world" ? world : entity,
});
const relation = (owner = "10", other = 20) => ({
  function: "relation_creation", target: "relation", operation: "create", content: "AI relationship",
  base: { world_id: "1", entity_id: owner, relation: null },
  arguments: { other_entity_id: other, relation_type: "ally", directed: false, direction: "outgoing", color: "#8d74ff" },
});

function setup() {
  const writes = [], navigations = [], changed = [], toasts = [];
  const options = {
    apiUrl: "https://api.example.test", context: { world, entity }, versionContext: snapshot,
    saveWorld: async (url, request) => { writes.push({ url, request, kind: "world" }); return Response.json({ world: { world_id: 80 } }); },
    saveVersioned: async (url, version, request) => { writes.push({ url, request, version, kind: "versioned" }); return Response.json({ entity: { entity_id: 100 }, version_context: snapshot }); },
    navigate: (...args) => navigations.push(args), notifyWorldChanged: (id) => changed.push(id),
    showToast: (...args) => toasts.push(args),
  };
  return { options, writes, navigations, changed, toasts };
}

test("Accept world creation immediately posts the world and opens its viewing page", async () => {
  const { options, writes, navigations } = setup();
  await applyAIProposalAction(documentProposal("world"), "accept", options);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].url, "https://api.example.test/worlds/new");
  assert.equal(writes[0].request.method, "POST");
  assert.equal(JSON.parse(writes[0].request.body).name, "Moonsea");
  assert.deepEqual(navigations, [["/worlds/80"]]);
});

for (const target of ["world", "entity"]) {
  test(`Edit ${target} creation opens a prefilled creation form without making a write`, async () => {
    const { options, writes, navigations } = setup();
    const proposal = documentProposal(target);
    await applyAIProposalAction(proposal, "edit", options);
    assert.equal(writes.length, 0);
    assert.equal(navigations[0][0], target === "world" ? "/worlds/new" : "/worlds/1/entities/new");
    const pending = navigations[0][1].state.aiChange;
    assert.equal(pending.mode, "edit");
    assert.equal(pending.proposal.base, null);
    const empty = { tags: [], description: "" };
    const result = applyEditorProposal(empty, pending.proposal, pending.mode).document;
    assert.equal(result.description, proposal.arguments.description);
    assert.deepEqual(result.tags, proposal.arguments.tags);
    assert.equal(target === "world" ? result.title : result.name, target === "world" ? "Moonsea" : "Keeper");
  });
}

test("Accept entity and batch entity proposals immediately creates entities in the current world", async () => {
  const { options, writes, navigations, changed } = setup();
  const proposals = [documentProposal("entity"), { ...documentProposal("entity"), arguments: { ...entityArgs, name: "Rival" }, batch_id: "entity-batch" }];
  for (const proposal of proposals) await applyAIProposalAction(proposal, "accept", options);
  assert.equal(writes.length, 2);
  assert.ok(writes.every((write) => write.url === "https://api.example.test/worlds/1/entities" && write.request.method === "POST" && write.version === snapshot));
  assert.deepEqual(writes.map((write) => JSON.parse(write.request.body).name), ["Keeper", "Rival"]);
  assert.deepEqual(changed, ["1", "1"]);
  assert.deepEqual(navigations, []);
});

test("Edit a batch entity preserves its proposed relationships in the creation form", async () => {
  const { options, writes, navigations } = setup();
  const child = relation(undefined);
  delete child.base.entity_id;
  const proposal = { ...documentProposal("entity"), relationships: [child], batch_id: "entity-batch", batch_index: 1, batch_count: 2 };
  await applyAIProposalAction(proposal, "edit", options);
  const pending = navigations[0][1].state.aiChange;
  const result = applyEditorProposal({ tags: [], description: "" }, pending.proposal, "edit", {
    world_id: "1", relations: [], entities: [{ id: 20, name: "Archive", entity_type: "location" }],
  });
  assert.equal(writes.length, 0);
  assert.equal(result.document.name, "Keeper");
  assert.equal(result.relations[0].other_entity_id, 20);
});

test("Accept relationship and batch relationship proposals immediately saves the correct endpoints", async () => {
  const { options, writes, navigations } = setup();
  const proposals = [relation(), { ...relation("20", 30), arguments: { ...relation().arguments, other_entity_id: 30, directed: true, direction: "incoming" }, batch_id: "relation-batch" }];
  for (const proposal of proposals) await applyAIProposalAction(proposal, "accept", options);
  assert.equal(writes.length, 2);
  assert.ok(writes.every((write) => write.url === "https://api.example.test/worlds/1/relations" && write.version === snapshot));
  assert.deepEqual(writes.map((write) => {
    const body = JSON.parse(write.request.body);
    return [body.entity_1, body.entity_2];
  }), [[10, 20], [30, 20]]);
  assert.equal(navigations.length, 0);
});

test("Edit a relationship opens its owner entity editor rather than the currently viewed entity", async () => {
  const { options, writes, navigations } = setup();
  await applyAIProposalAction(relation(), "edit", options);
  assert.equal(writes.length, 0);
  assert.equal(navigations[0][0], "/worlds/1/entities/10/edit");
  const pending = navigations[0][1].state.aiChange;
  const rows = applyRelationProposal({ world_id: "1", entity_id: "10", relations: [],
    entities: [{ id: 20, name: "Archive", entity_type: "location" }],
  }, pending.proposal, pending.mode);
  assert.equal(rows[0].other_entity_id, 20);
  assert.equal(rows[0].relation_type, "ally");
});

for (const target of ["world", "entity"]) {
  for (const operation of ["patch", "update"]) {
    test(`${operation}_${target} accepts into the editor and rejects the Edit action`, async () => {
      const { options, writes, navigations } = setup();
      const proposal = documentProposal(target, operation, operation === "patch"
        ? { section: "Old lore", replacement_section: "New lore" } : { description: "New lore" });
      await assert.rejects(applyAIProposalAction(proposal, "edit", options), /Invalid change action/);
      assert.equal(writes.length, 0);
      assert.equal(navigations.length, 0);
      await applyAIProposalAction(proposal, "accept", options);
      assert.equal(writes.length, 0);
      const pending = navigations[0][1].state.aiChange;
      const result = applyEditorProposal(target === "world" ? world : entity, pending.proposal, pending.mode);
      assert.equal(result.document.description, "New lore");
    });
  }
}

test("relationship updates retain Accept and Edit, and failed creates do not navigate", async () => {
  const { options, writes, navigations } = setup();
  const proposal = { ...relation(), function: "relation_update", operation: "update",
    arguments: { relation_key: "existing-5", color: "#ffffff" },
    base: { ...relation().base, relation: { key: "existing-5", relation_id: 5, other_entity_id: 20,
      relation_type: "ally", directed: false, direction: "outgoing", color: "#8d74ff" } },
  };
  await applyAIProposalAction(proposal, "accept", options);
  assert.equal(writes[0].request.method, "PATCH");
  assert.equal(writes[0].url, "https://api.example.test/worlds/1/relations/5");
  await applyAIProposalAction(proposal, "edit", options);
  assert.equal(navigations[0][0], "/worlds/1/entities/10/edit");
  options.saveWorld = async () => Response.json({ error: "Creation failed" }, { status: 400 });
  await assert.rejects(applyAIProposalAction(documentProposal("world"), "accept", options), /Creation failed/);
  assert.equal(navigations.length, 1);
});
