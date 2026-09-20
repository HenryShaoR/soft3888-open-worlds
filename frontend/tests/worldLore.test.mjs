import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LORE, isDefaultLore } from "../src/Components/World/worldConstants.ts";

test("recognizes the untouched template despite editor-added blank lines", () => {
  assert.equal(isDefaultLore(DEFAULT_LORE), true);
  assert.equal(isDefaultLore(DEFAULT_LORE.replaceAll("\n", "\n\n")), true);
  assert.equal(isDefaultLore(DEFAULT_LORE.replaceAll("\n", "\r\n")), true);
});

test("protects edited template content and Markdown structure", () => {
  for (const edited of [
    DEFAULT_LORE.replace("twin moons", "three suns"),
    DEFAULT_LORE.replace("## Overview & Concept", "## History"),
    DEFAULT_LORE.replace("* **The Core Lands**", "  * **The Core Lands**"),
    DEFAULT_LORE.replace("## Overview & Concept", "## Overview & Concept "),
    DEFAULT_LORE + "\nMy new lore.",
    DEFAULT_LORE.replace("## Overview & Concept\n", ""),
  ]) {
    assert.equal(isDefaultLore(edited), false);
  }
});

test("cleared and generated descriptions are not replacement targets", () => {
  for (const description of ["", " \n", "# My Realm\n\n## Overview\nAn ocean world."]) {
    assert.equal(isDefaultLore(description), false);
  }
});
