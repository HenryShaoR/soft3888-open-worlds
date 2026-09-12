import assert from "node:assert/strict";
import test from "node:test";
import { applyProposal, parseProposal } from "../src/utils/aiChanges.ts";

const world = { title: "Moonsea", genre: "Fantasy", tags: ["Magic"], description: "# Moonsea\n\n## History\nOld story.\n\n## Culture\nMemory bells." };
const entity = { name: "Keeper", entity_type: "character", tags: ["Guide"], description: "## History\nOld story.\n\n## Role\nProtects books." };
const proposed = (target, operation, args, base = target === "world" ? world : entity) => ({
  function: `${operation}_${target}`, target, operation, arguments: args, base, content: "Updated Markdown",
});

for (const [target, document] of [["world", world], ["entity", entity]]) {
  test(`${target}: accept a complete creation draft without mutating the original`, () => {
    const args = { ...document, description: "## New lore\nA new age.", tags: ["New"] };
    assert.deepEqual(applyProposal(document, proposed(target, "create", args), "accept"), args);
    assert.ok(document.description.includes("Old story."));
  });
  test(`${target}: append preserves metadata, merges tags, and adds description`, () => {
    const args = { ...document, description: "Additional lore.", tags: [document.tags[0], "New"] };
    if (target === "world") args.title = "Another realm";
    else args.name = "Another keeper";
    const result = applyProposal(document, proposed(target, "create", args), "append");
    assert.equal(result.title ?? result.name, document.title ?? document.name);
    assert.deepEqual(result.tags, [document.tags[0], "New"]);
    assert.equal(result.description, document.description + "\n\nAdditional lore.");
  });
  test(`${target}: patch only the requested section, preserving all other bytes`, () => {
    const change = proposed(target, "patch", { section: "## History\nOld story.", replacement_section: "## History\nA new age." });
    assert.equal(applyProposal(document, change, "accept").description, document.description.replace("Old story.", "A new age."));
    assert.equal(applyProposal(document, change, "append").description, document.description.replace("Old story.", "Old story.\n\n## History\nA new age."));
  });
  test(`${target}: update only explicitly provided fields`, () => {
    assert.deepEqual(applyProposal(document, proposed(target, "update", { tags: ["Revised"] }), "accept"), { ...document, tags: ["Revised"] });
  });
}

test("stale accept protects user edits while append remains available", () => {
  const current = { ...world, description: "User's new lore." };
  const change = proposed("world", "update", { description: "AI lore." });
  assert.throws(() => applyProposal(current, change, "accept"), /draft has changed/);
  assert.equal(applyProposal(current, change, "append").description, "User's new lore.\n\nAI lore.");
});

test("patch rejects changed or repeated sections but allows unrelated edits", () => {
  const change = proposed("world", "patch", { section: "## History\nOld story.", replacement_section: "## History\nNew story." });
  assert.throws(() => applyProposal({ ...world, description: "Changed." }, change, "accept"), /changed or is ambiguous/);
  assert.throws(() => applyProposal({ ...world, description: world.description.repeat(2) }, change, "append"), /ambiguous/);
  const current = { ...world, description: world.description + "\n## Geography\nAn ocean." };
  assert.ok(applyProposal(current, change, "accept").description.endsWith("\n## Geography\nAn ocean."));
});

test("a proposal cannot be applied to another document", () => {
  const change = proposed("world", "update", { title: "New name" }, { ...world, id: "1" });
  assert.throws(() => applyProposal({ ...world, id: "2" }, change, "accept"), /another document/);
});

test("append fills blank scalar fields and retains existing ones", () => {
  const empty = { title: "", genre: "", tags: [], description: "" };
  assert.deepEqual(applyProposal(empty, proposed("world", "create", world, null), "append"), world);
});

test("unknown tools and malformed changes are rejected", () => {
  for (const value of [null, {}, { ...proposed("world", "update", {}), function: "delete_world" },
    proposed("world", "update", { is_private: "false" }), proposed("world", "patch", { section: "", replacement_section: "oops" }),
    proposed("world", "create", { title: "Missing fields" }), proposed("world", "update", { tags: "bad" })]) {
    assert.throws(() => parseProposal(value), /Invalid AI/);
  }
});

test("oversized appends are rejected without changing the entity", () => {
  const current = { ...entity, description: "x".repeat(3999) };
  assert.throws(() => applyProposal(current, proposed("entity", "update", { description: "More" }, current), "append"), /field limits/);
  assert.equal(current.description.length, 3999);
});
