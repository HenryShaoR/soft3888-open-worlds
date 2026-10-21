import assert from "node:assert/strict";
import test from "node:test";
import { applyProposal, applyEditorProposal, applyRelationProposal, getAIPromptError, isEntityUpdate, parseProposal, relationDraftFromApi } from "../src/utils/aiChanges.ts";
import { fetchWorldEntities } from "../src/Components/World/entityConstants.ts";

const world = { title: "Moonsea", genre: "Fantasy", tags: ["Magic"], description: "# Moonsea\n\n## History\nOld story.\n\n## Culture\nMemory bells." };
const entity = { name: "Keeper", entity_type: "character", tags: ["Guide"], description: "## History\nOld story.\n\n## Role\nProtects books." };

test("home entity creation gets an immediate world prerequisite error", () => {
  for (const prompt of ["Create an entity", "Can you create a new character?", "Generate 3 NPCs", "I want a new faction",
    "Please make me an item", "CREATE A LOCATION", "Add a historical event", "Design another concept"]) {
    assert.equal(getAIPromptError(prompt, { page: "/home" }), "You need to create a world first.");
  }
  assert.equal(getAIPromptError("Create an entity", { page: "/home/" }), "You need to create a world first.");
});

test("home prerequisite check permits questions and world creation", () => {
  for (const prompt of ["What is an entity?", "How do I create an entity?", "Create a world with characters",
    "Don't create an entity; explain the concept", "Make a list of entity types"]) {
    assert.equal(getAIPromptError(prompt, { page: "/home" }), null);
  }
});

test("entity creation remains available within a world", () => {
  assert.equal(getAIPromptError("Create an entity", { page: "/worlds/1/entities/new", world }), null);
  assert.equal(getAIPromptError("Create an entity", { page: "/worlds/1", world }), null);
});
const proposed = (target, operation, args, base = target === "world" ? world : entity) => ({
  function: `${operation}_${target}`, target, operation, arguments: args, base, content: "Updated Markdown",
});

for (const [target, document] of [["world", world], ["entity", entity]]) {
  test(`${target}: accept a complete creation draft without mutating the original`, () => {
    const args = { ...document, description: "## New lore\nA new age.", tags: ["New"] };
    assert.deepEqual(applyProposal(document, proposed(target, "create", args), "accept"), args);
    assert.ok(document.description.includes("Old story."));
  });
  test(`${target}: edit applies a complete creation draft just like accept`, () => {
    const args = { ...document, description: "Additional lore.", tags: [document.tags[0], "New"] };
    if (target === "world") args.title = "Another realm";
    else args.name = "Another keeper";
    const result = applyProposal(document, proposed(target, "create", args), "edit");
    assert.deepEqual(result, args);
  });
  test(`${target}: patch only the requested section, preserving all other bytes`, () => {
    const change = proposed(target, "patch", { section: "## History\nOld story.", replacement_section: "## History\nA new age." });
    assert.equal(applyProposal(document, change, "accept").description, document.description.replace("Old story.", "A new age."));
    assert.equal(applyProposal(document, change, "edit").description, document.description.replace("Old story.", "A new age."));
  });
  test(`${target}: update only explicitly provided fields`, () => {
    assert.deepEqual(applyProposal(document, proposed(target, "update", { tags: ["Revised"] }), "accept"), { ...document, tags: ["Revised"] });
  });
}

test("stale accept and edit both protect user edits", () => {
  const current = { ...world, description: "User's new lore." };
  const change = proposed("world", "update", { description: "AI lore." });
  assert.throws(() => applyProposal(current, change, "accept"), /draft has changed/);
  assert.throws(() => applyProposal(current, change, "edit"), /draft has changed/);
});

test("patch rejects changed or repeated sections but allows unrelated edits", () => {
  const change = proposed("world", "patch", { section: "## History\nOld story.", replacement_section: "## History\nNew story." });
  assert.throws(() => applyProposal({ ...world, description: "Changed." }, change, "accept"), /changed or is ambiguous/);
  assert.throws(() => applyProposal({ ...world, description: world.description.repeat(2) }, change, "edit"), /ambiguous/);
  const current = { ...world, description: world.description + "\n## Geography\nAn ocean." };
  assert.ok(applyProposal(current, change, "accept").description.endsWith("\n## Geography\nAn ocean."));
});

test("a proposal cannot be applied to another document", () => {
  const change = proposed("world", "update", { title: "New name" }, { ...world, id: "1" });
  assert.throws(() => applyProposal({ ...world, id: "2" }, change, "accept"), /another document/);
});

test("edit can apply a creation draft to a blank document", () => {
  const empty = { title: "", genre: "", tags: [], description: "" };
  assert.deepEqual(applyProposal(empty, proposed("world", "create", world, null), "edit"), world);
});

test("unknown tools and malformed changes are rejected", () => {
  for (const value of [null, {}, { ...proposed("world", "update", {}), function: "delete_world" },
    proposed("world", "update", { is_private: "false" }), proposed("world", "patch", { section: "", replacement_section: "oops" }),
    proposed("world", "create", { title: "Missing fields" }), proposed("world", "update", { tags: "bad" })]) {
    assert.throws(() => parseProposal(value), /Invalid AI/);
  }
});

test("oversized edits are rejected without changing the entity", () => {
  const current = { ...entity, description: "x".repeat(3999) };
  assert.throws(() => applyProposal(current, proposed("entity", "update", { description: "x".repeat(4001) }, current), "edit"), /field limits/);
  assert.equal(current.description.length, 3999);
});

test("entity updates offer append for full descriptions and section rewrites", () => {
  for (const operation of ["update", "patch"]) {
    assert.equal(isEntityUpdate(proposed("entity", operation, {})), true);
    assert.equal(isEntityUpdate(proposed("world", operation, {})), false);
  }
  assert.equal(isEntityUpdate(proposed("entity", "create", entity)), false);
});

test("append preserves entity lore and applies the other requested fields", () => {
  const change = proposed("entity", "update", { description: "Additional lore.", tags: ["Revised"] });
  const before = structuredClone(entity);
  assert.deepEqual(applyEditorProposal(entity, change, "append").document, {
    ...entity, tags: ["Revised"], description: entity.description + "\n\nAdditional lore.",
  });
  assert.equal(applyProposal(entity, change, "accept").description, "Additional lore.");
  assert.deepEqual(entity, before);
});

test("append a rewritten section once at the end while retaining the original section", () => {
  const section = "## History\nOld story.";
  const replacement_section = "## History\nNew story.";
  const change = proposed("entity", "patch", { section, replacement_section });
  assert.equal(applyEditorProposal(entity, change, "append").document.description,
    entity.description + "\n\n" + replacement_section);
  assert.equal(applyProposal(entity, change, "accept").description,
    entity.description.replace(section, replacement_section));
  const unrelated = { ...entity, description: entity.description + "\n\n## Appearance\nA cloak." };
  assert.equal(applyProposal(unrelated, change, "append").description,
    unrelated.description + "\n\n" + replacement_section);
});

test("append protects changed descriptions, ambiguous sections, and document identity", () => {
  const update = proposed("entity", "update", { description: "New story." });
  assert.throws(() => applyProposal({ ...entity, description: "User edit." }, update, "append"), /draft has changed/);
  const patch = proposed("entity", "patch", { section: "Old story.", replacement_section: "New story." });
  assert.throws(() => applyProposal({ ...entity, description: "User edit." }, patch, "append"), /changed or is ambiguous/);
  assert.throws(() => applyProposal({ ...entity, description: entity.description.repeat(2) }, patch, "append"), /ambiguous/);
  assert.throws(() => applyProposal({ ...entity, id: "2" }, { ...update, base: { ...entity, id: "1" } }, "append"), /another document/);
});

test("append enforces the combined entity description limit and handles empty text", () => {
  const current = { ...entity, description: "x".repeat(3990) };
  for (const change of [
    proposed("entity", "update", { description: "y".repeat(9) }, current),
    proposed("entity", "patch", { section: current.description, replacement_section: "y".repeat(9) }, current),
  ]) {
    assert.throws(() => applyProposal(current, change, "append"), /field limits/);
  }
  const empty = { ...entity, description: "" };
  assert.equal(applyProposal(empty, proposed("entity", "update", { description: "New lore." }, empty), "append").description, "New lore.");
  assert.equal(applyProposal(entity, proposed("entity", "update", { description: "" }), "append").description, entity.description);
  assert.deepEqual(applyProposal(entity, proposed("entity", "update", { tags: ["New"] }), "append"), { ...entity, tags: ["New"] });
});

test("append cannot be used for world changes or entity creation", () => {
  assert.throws(() => applyProposal(world, proposed("world", "update", { description: "New lore." }), "append"), /only available for entity updates/);
  assert.throws(() => applyProposal(entity, proposed("entity", "create", entity), "append"), /only available for entity updates/);
});

const relationContext = () => ({
  world_id: "1", entity_id: "10",
  entities: [{ id: 20, name: "Archive", entity_type: "location" }, { id: 30, name: "Rival", entity_type: "character" }],
  relations: [{ key: "existing-5", relation_id: 5, other_entity_id: 20, relation_type: "guards",
    directed: true, direction: "incoming", color: "#123abc" }],
});
const relationProposal = (operation, args, context = relationContext()) => ({
  function: operation === "create" ? "relation_creation" : "relation_update", target: "relation", operation,
  arguments: args, content: "**Relationship:** Updated connection",
  base: { world_id: context.world_id, ...(context.entity_id ? { entity_id: context.entity_id } : {}),
    relation: operation === "create" ? null : structuredClone(context.relations[0]) },
});
const creation = () => relationProposal("create", { other_entity_id: 30, relation_type: "ally", directed: false,
  direction: "outgoing", color: "#8d74ff" });

test("relation_creation adds a complete draft through either review action", () => {
  const current = relationContext();
  const before = structuredClone(current);
  for (const mode of ["accept", "edit"]) {
    const result = applyRelationProposal(current, creation(), mode);
    assert.equal(result.length, 2);
    assert.deepEqual(result[0], current.relations[0]);
    assert.equal(result[1].other_entity_id, 30);
    assert.equal(result[1].relation_type, "ally");
    assert.ok(result[1].key);
    assert.equal(result[1].relation_id, undefined);
  }
  assert.deepEqual(current, before);
});

test("relation_update accept preserves edge identity, endpoints and unrequested fields", () => {
  const current = relationContext();
  const change = relationProposal("update", { relation_key: "existing-5", relation_type: "hosts", directed: false });
  assert.deepEqual(applyRelationProposal(current, change, "accept"), [{ ...current.relations[0], relation_type: "hosts", directed: false }]);
  assert.equal(current.relations[0].relation_type, "guards");
});

test("multiple relationship proposals from one response can be reviewed independently", () => {
  for (const mode of ["accept", "edit"]) {
    const current = relationContext();
    const before = structuredClone(current);
    const proposals = [creation(), relationProposal("create", {
      other_entity_id: 20, relation_type: "home", directed: false,
      direction: "outgoing", color: "#8d74ff",
    })].map(parseProposal);
    let rows = current.relations;
    for (const proposal of proposals) {
      rows = applyRelationProposal({ ...current, relations: rows }, proposal, mode);
    }
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[0], before.relations[0]);
    assert.deepEqual(rows.slice(1).map(({ other_entity_id, relation_type }) => [other_entity_id, relation_type]),
      [[30, "ally"], [20, "home"]]);
    assert.equal(new Set(rows.map((row) => row.key)).size, 3);
    assert.deepEqual(current, before);
  }
});

test("relation_update edit updates the existing edge in place", () => {
  const current = relationContext();
  const change = relationProposal("update", { relation_key: "existing-5", relation_type: "hosts" });
  const result = applyRelationProposal(current, change, "edit");
  assert.equal(result.length, 1);
  assert.equal(result[0].relation_id, current.relations[0].relation_id);
  assert.equal(result[0].key, current.relations[0].key);
  assert.equal(result[0].direction, "incoming");
  assert.equal(result[0].color, "#123abc");
  assert.equal(result[0].relation_type, "hosts");
});

test("relationship proposals reject cross-world, cross-entity, self, and unavailable targets", () => {
  const current = relationContext();
  for (const modification of [{ world_id: "2" }, { entity_id: "11" }, { entities: [] }]) {
    assert.throws(() => applyRelationProposal({ ...current, ...modification }, creation(), "accept"));
  }
  const change = creation();
  change.arguments.other_entity_id = 10;
  assert.throws(() => applyRelationProposal({ ...current, entities: [...current.entities, { id: 10 }] }, change, "accept"), /another existing entity/);
});

test("relationship update rejects stale edits and removed edges without changing other drafts", () => {
  const current = relationContext();
  const change = relationProposal("update", { relation_key: "existing-5", color: "#ffffff" });
  for (const mode of ["accept", "edit"]) {
    assert.throws(() => applyRelationProposal({ ...current, relations: [] }, change, mode), /changed or was removed/);
    assert.throws(() => applyRelationProposal({ ...current, relations: [{ ...current.relations[0], relation_type: "edited manually" }] }, change, mode), /changed or was removed/);
  }
  const extra = { ...current.relations[0], key: "new-draft", relation_id: undefined, other_entity_id: 30 };
  const result = applyRelationProposal({ ...current, relations: [...current.relations, extra] }, change, "accept");
  assert.deepEqual(result[1], extra);
});

test("relationship creation and updates work for unsaved entities and relationships", () => {
  const current = relationContext();
  delete current.entity_id;
  delete current.relations[0].relation_id;
  current.relations[0].key = "draft-uuid";
  const change = relationProposal("update", { relation_key: "draft-uuid", relation_type: "hosts" }, current);
  assert.equal(applyRelationProposal(current, change, "accept")[0].relation_type, "hosts");
  const create = creation();
  delete create.base.entity_id;
  assert.equal(applyRelationProposal(current, create, "accept").length, 2);
});

test("relationship parser rejects unknown functions and malformed or immutable arguments", () => {
  for (const fields of [{ directed: "true" }, { color: "red" }, { relation_type: "" }, { relation_type: "x".repeat(81) },
    { relation_type: "two\nlines" }, { other_entity_id: 0 }, { other_entity_id: true }, { other_entity_id: "30" },
    { direction: "sideways" }, { world_id: "9" }]) {
    const change = creation();
    Object.assign(change.arguments, fields);
    assert.throws(() => parseProposal(change), /Invalid AI/);
  }
  for (const args of [{ relation_key: "existing-5" }, { relation_key: "wrong", directed: false },
    { relation_key: "existing-5", other_entity_id: 30 }, { relation_key: "existing-5", direction: "outgoing" }]) {
    assert.throws(() => parseProposal(relationProposal("update", args)), /Invalid AI/);
  }
  assert.throws(() => parseProposal({ ...creation(), function: "delete_relation" }), /Invalid AI/);
  assert.throws(() => applyProposal(entity, creation(), "accept"), /relationship editor/);
});

test("relationship limit and duplicate checks protect the draft", () => {
  const current = relationContext();
  const full = { ...current, relations: Array.from({ length: 50 }, (_, i) => ({ ...current.relations[0], key: `edge-${i}` })) };
  assert.throws(() => applyRelationProposal(full, creation(), "accept"), /at most 50/);
  const result = applyRelationProposal(current, creation(), "accept");
  assert.throws(() => applyRelationProposal({ ...current, relations: result }, creation(), "edit"), /already exists/);
});

test("edit applies a proposed color to the existing edge", () => {
  const result = applyRelationProposal(relationContext(), relationProposal("update", { relation_key: "existing-5", color: "#ffffff" }), "edit");
  assert.equal(result[0].color, "#ffffff");
  assert.equal(result.length, 1);
  assert.equal(result[0].relation_id, 5);
});

test("saved API edges retain direction and identity when opened in the relationship editor", () => {
  const edge = { relation_id: 5, entity_1: 20, entity_2: 10, relation_type: "guards", directed: true, color: 0x123abc };
  assert.deepEqual(relationDraftFromApi(edge, "10"), relationContext().relations[0]);
  const outgoing = relationDraftFromApi(edge, "20");
  assert.equal(outgoing.direction, "outgoing");
  assert.equal(outgoing.other_entity_id, 10);
});

test("relationship choices include later entity pages from the same world snapshot", async (t) => {
  const first = Array.from({ length: 200 }, (_, i) => ({ entity_id: i + 1, name: `Entity ${i + 1}` }));
  const second = [{ entity_id: 201, name: "Last entity" }];
  const calls = [];
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: new URL(url), options });
    return { ok: true, json: async () => ({ entities: calls.length === 1 ? first : second, version: 7 }) };
  });
  const result = await fetchWorldEntities("https://api.example.test", "42", signal);
  assert.equal(result.length, 201);
  assert.equal(result[200].name, "Last entity");
  assert.equal(calls[0].url.pathname, "/worlds/42/entities");
  assert.equal(calls[1].url.searchParams.get("offset"), "200");
  assert.equal(calls[1].url.searchParams.get("version"), "7");
  assert.equal(calls[1].options.credentials, "include");
  assert.equal(calls[1].options.signal, signal);
});

test("relationship choices preserve requested historical versions and propagate errors", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).searchParams.get("version"), "3");
    return { ok: true, json: async () => ({ entities: [], version: 3 }) };
  });
  assert.deepEqual(await fetchWorldEntities("https://api.example.test", "42", new AbortController().signal, "3"), []);
  fetch.mock.mockImplementation(async () => ({ ok: false }));
  await assert.rejects(fetchWorldEntities("https://api.example.test", "42", new AbortController().signal), /Could not load/);
  fetch.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ entities: null }) }));
  await assert.rejects(fetchWorldEntities("https://api.example.test", "42", new AbortController().signal), /Invalid entity/);
  fetch.mock.mockImplementation(async () => { throw new DOMException("Timed out", "TimeoutError"); });
  await assert.rejects(fetchWorldEntities("https://api.example.test", "42", new AbortController().signal), { name: "TimeoutError" });
});

const entityBundle = () => {
  const child = creation();
  delete child.base.entity_id;
  return { ...proposed("entity", "create", { ...entity, name: "Newcomer" }, null), relationships: [child] };
};

test("accept and edit apply the entity and its bundled relationships together", () => {
  const current = { ...entity, name: "", tags: [], description: "" };
  const relation = { ...relationContext(), entity_id: undefined, relations: [] };
  const before = structuredClone({ current, relation });
  for (const mode of ["accept", "edit"]) {
    const result = applyEditorProposal(current, entityBundle(), mode, relation);
    assert.equal(result.document.name, "Newcomer");
    assert.equal(result.relations.length, 1);
    assert.equal(result.relations[0].other_entity_id, 30);
    assert.equal(result.relations[0].relation_id, undefined);
  }
  assert.deepEqual({ current, relation }, before);
});

test("entity bundles survive navigation and never attach to the previous saved entity", () => {
  const transported = JSON.parse(JSON.stringify(entityBundle()));
  const newForm = { ...relationContext(), entity_id: undefined, relations: [] };
  const result = applyEditorProposal(entity, transported, "accept", newForm);
  assert.equal(result.relations[0].other_entity_id, 30);
  assert.throws(() => applyEditorProposal(entity, transported, "accept", relationContext()), /another entity/);
});

test("invalid later bundled relationship prevents all document and relationship changes", () => {
  const relation = { ...relationContext(), entity_id: undefined, relations: [] };
  const change = entityBundle();
  const invalid = structuredClone(change.relationships[0]);
  invalid.arguments.other_entity_id = 999;
  change.relationships.push(invalid);
  const before = structuredClone({ entity, relation });
  assert.throws(() => applyEditorProposal(entity, change, "accept", relation), /another existing entity/);
  assert.deepEqual({ entity, relation }, before);
  assert.throws(() => applyEditorProposal(entity, entityBundle(), "accept"), /choices to load/);
  assert.throws(() => applyEditorProposal(entity, entityBundle(), "accept", { ...relation, world_id: "2" }), /another entity or world/);
});

test("bundles reject unrelated update tools and allow relationship-free first entities", () => {
  const invalid = entityBundle();
  invalid.relationships[0] = relationProposal("update", { relation_key: "existing-5", color: "#ffffff" });
  assert.throws(() => parseProposal(invalid), /Invalid AI entity relationships/);
  assert.throws(() => parseProposal({ ...entityBundle(), function: "update_entity", operation: "update" }), /Invalid AI entity relationships/);
  assert.equal(applyEditorProposal(entity, proposed("entity", "create", entity), "accept").relations, undefined);
});

test("AI labels allow at most five letters while unchanged legacy labels remain usable", () => {
  for (const relation_type of ["allies", "a b", "a-b", "123", "ally "]) {
    const change = creation();
    change.arguments.relation_type = relation_type;
    assert.throws(() => parseProposal(change), /Invalid AI/);
  }
  for (const relation_type of ["rival", "owns", "同盟"]) {
    const change = creation();
    change.arguments.relation_type = relation_type;
    parseProposal(change);
  }
  const current = relationContext();
  current.relations[0].relation_type = "long legacy label";
  const change = relationProposal("update", { relation_key: "existing-5", color: "#ffffff" }, current);
  assert.equal(applyRelationProposal(current, change, "accept")[0].relation_type, "long legacy label");
});
