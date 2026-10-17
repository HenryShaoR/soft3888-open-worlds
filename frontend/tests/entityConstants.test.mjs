import assert from "node:assert/strict";
import test from "node:test";
import {
  CUSTOM_ENTITY_TYPE_VISUAL, ENTITY_GLYPH_SHAPES, ENTITY_TYPE_BADGE_VARIANTS, ENTITY_TYPE_LABELS,
  ENTITY_TYPES, ENTITY_TYPE_VISUALS, entityTypeBadgeVariant, entityTypeLabel, entityTypeVisual,
  entityVisual, fetchWorldEntities, hexFromRgbInt, isEntityGlyphShape, normaliseEntityType, rgbIntFromHex,
} from "../src/Components/World/entityConstants.ts";

test("entity type labels and visual defaults cover presets and custom values", () => {
  assert.deepEqual(ENTITY_TYPES, ["character", "location", "faction", "item", "event", "concept"]);
  assert.equal(ENTITY_TYPE_LABELS.character, "Character");
  assert.equal(entityTypeLabel("character"), "Character");
  assert.equal(entityTypeLabel("storm-beast"), "Storm-Beast");
  assert.equal(normaliseEntityType("  Storm\t Beast  "), "storm beast");
  assert.equal(entityTypeBadgeVariant(" LOCATION "), ENTITY_TYPE_BADGE_VARIANTS.location);
  assert.equal(entityTypeBadgeVariant("custom type"), "purple");
  assert.deepEqual(entityTypeVisual("Faction"), ENTITY_TYPE_VISUALS.faction);
  assert.deepEqual(entityTypeVisual("custom type"), CUSTOM_ENTITY_TYPE_VISUAL);
});

test("glyph and color helpers reject invalid values and clamp valid numeric boundaries", () => {
  assert.deepEqual(ENTITY_GLYPH_SHAPES.slice(0, 3), ["circle", "square", "diamond"]);
  assert.equal(isEntityGlyphShape("star"), true);
  assert.equal(isEntityGlyphShape("hexagram"), false);
  assert.equal(hexFromRgbInt(null), null);
  assert.equal(hexFromRgbInt(Number.NaN), null);
  assert.equal(hexFromRgbInt(-2), "#000000");
  assert.equal(hexFromRgbInt(0xffffff + 2), "#ffffff");
  assert.equal(hexFromRgbInt(0xabc), "#000abc");
  assert.equal(rgbIntFromHex("#be63df"), 0xbe63df);
  assert.equal(rgbIntFromHex("not-hex"), null);
  assert.equal(rgbIntFromHex("-1"), 0);
  assert.equal(rgbIntFromHex("ffffff00"), 0xffffff);
});

test("entity visuals honor valid glyph overrides and fall back on invalid ones", () => {
  assert.deepEqual(entityVisual({ entity_type: "location" }), ENTITY_TYPE_VISUALS.location);
  assert.deepEqual(entityVisual({ entity_type: "location", glyph_shape: "star", glyph_color: 0x123456 }), {
    shape: "star", color: "#123456",
  });
  assert.deepEqual(entityVisual({ entity_type: "location", glyph_shape: "invalid", glyph_color: Number.NaN }), {
    shape: ENTITY_TYPE_VISUALS.location.shape, color: ENTITY_TYPE_VISUALS.location.color,
  });
});

test("entity choices pin later pages to the version returned by the first page", async (t) => {
  const calls = [];
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(url), init });
    return Response.json({ entities: calls.length === 1
      ? Array.from({ length: 200 }, (_, entity_id) => ({ entity_id, name: "First" }))
      : [{ entity_id: 200, name: "Last" }], version: 12 });
  });

  const entities = await fetchWorldEntities("https://api.test", "world/42", signal);
  assert.equal(entities.length, 201);
  assert.equal(entities[0].entity_id, 0);
  assert.equal(entities[200].entity_id, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, "/worlds/world%2F42/entities");
  assert.equal(calls[0].url.searchParams.get("limit"), "200");
  assert.equal(calls[0].url.searchParams.get("offset"), "0");
  assert.equal(calls[0].url.searchParams.has("version"), false);
  assert.equal(calls[1].url.searchParams.get("offset"), "200");
  assert.equal(calls[1].url.searchParams.get("version"), "12");
  assert.equal(calls[0].init.credentials, "include");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.signal, signal);
});

test("entity choice pagination stops after a short page and pins later pages to its version", async (t) => {
  let call = 0;
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const request = new URL(url);
    urls.push(request);
    call += 1;
    return Response.json({ entities: call === 1
      ? Array.from({ length: 200 }, (_, entity_id) => ({ entity_id }))
      : [{ entity_id: 200 }], version: 7 });
  });

  const result = await fetchWorldEntities("https://api.test", "7", new AbortController().signal, "3");
  assert.equal(result.length, 201);
  assert.equal(urls[0].searchParams.get("version"), "3");
  assert.equal(urls[1].searchParams.get("offset"), "200");
  assert.equal(urls[1].searchParams.get("version"), "3");
});

test("invalid entity-choice responses and the 10,000-item guard fail safely", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 403 }));
  await assert.rejects(fetchWorldEntities("https://api.test", "1", new AbortController().signal), /Could not load/);
  fetch.mock.mockImplementation(async () => Response.json({ entities: null }));
  await assert.rejects(fetchWorldEntities("https://api.test", "1", new AbortController().signal), /Invalid entity/);
  fetch.mock.mockImplementation(async () => Response.json({ entities: Array.from({ length: 200 }, () => ({ entity_id: 1 })) }));
  await assert.rejects(fetchWorldEntities("https://api.test", "1", new AbortController().signal), /too many entities/);
  assert.equal(fetch.mock.callCount(), 53); // Two malformed requests plus 51 guarded pages.
});
