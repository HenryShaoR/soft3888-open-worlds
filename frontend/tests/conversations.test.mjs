import assert from "node:assert/strict";
import test from "node:test";

/**
 * Filter conversations based on selected tab and search term,
 * mirroring the behavior in frontend/src/Pages/conversations.tsx.
 */
function filterConversations(conversations, activeTab, searchTerm) {
  return conversations.filter((c) => {
    if (activeTab === "general" && c.world_id !== null) return false;
    if (activeTab === "worlds" && c.world_id === null) return false;
    if (searchTerm.trim()) {
      const query = searchTerm.toLowerCase();
      const matchTitle = c.title.toLowerCase().includes(query);
      const matchWorld = (c.world_title || "").toLowerCase().includes(query);
      if (!matchTitle && !matchWorld) return false;
    }
    return true;
  });
}

/**
 * Filter conversations for in-widget contextual drawer,
 * mirroring the behavior in frontend/src/Components/UI/ChatbotButton.tsx.
 */
function filterWidgetConversations(conversations, activeWorldId) {
  if (activeWorldId !== null) {
    return conversations.filter((c) => c.world_id === activeWorldId);
  }
  return conversations.filter((c) => c.world_id === null);
}

/**
 * Group conversations by world_id or General.
 */
function groupConversations(conversations) {
  const groups = new Map();
  for (const c of conversations) {
    const key = c.world_id === null ? "general" : `world_${c.world_id}`;
    if (!groups.has(key)) {
      groups.set(key, {
        label: c.world_title || "General & Workspace",
        world_id: c.world_id,
        items: [],
      });
    }
    groups.get(key).items.push(c);
  }
  return Array.from(groups.values());
}

const mockConversations = [
  {
    conversation_id: 1,
    world_id: null,
    world_title: null,
    title: "General exploration and questions",
    message_count: 4,
    created_at: "2026-10-18T10:00:00Z",
    updated_at: "2026-10-18T10:15:00Z",
  },
  {
    conversation_id: 2,
    world_id: 101,
    world_title: "Aethelgard High Fantasy",
    title: "Design the Northern Citadel factions",
    message_count: 8,
    created_at: "2026-10-18T11:00:00Z",
    updated_at: "2026-10-18T11:30:00Z",
  },
  {
    conversation_id: 3,
    world_id: 101,
    world_title: "Aethelgard High Fantasy",
    title: "Create character Keeper of Bells",
    message_count: 6,
    created_at: "2026-10-18T12:00:00Z",
    updated_at: "2026-10-18T12:20:00Z",
  },
  {
    conversation_id: 4,
    world_id: 202,
    world_title: "Cyberpunk Neo-Shinjuku",
    title: "Create cyber-deck vendor entity",
    message_count: 2,
    created_at: "2026-10-18T13:00:00Z",
    updated_at: "2026-10-18T13:05:00Z",
  },
];

test("tab filter 'all' returns all conversations", () => {
  const result = filterConversations(mockConversations, "all", "");
  assert.equal(result.length, 4);
});

test("tab filter 'general' returns only general conversations", () => {
  const result = filterConversations(mockConversations, "general", "");
  assert.equal(result.length, 1);
  assert.equal(result[0].conversation_id, 1);
  assert.equal(result[0].world_id, null);
});

test("tab filter 'worlds' returns only world-scoped conversations", () => {
  const result = filterConversations(mockConversations, "worlds", "");
  assert.equal(result.length, 3);
  assert.ok(result.every((c) => c.world_id !== null));
});

test("search query filters by conversation title case-insensitively", () => {
  const result = filterConversations(mockConversations, "all", "citadel");
  assert.equal(result.length, 1);
  assert.equal(result[0].conversation_id, 2);
});

test("search query filters by world title case-insensitively", () => {
  const result = filterConversations(mockConversations, "all", "Neo-Shinjuku");
  assert.equal(result.length, 1);
  assert.equal(result[0].conversation_id, 4);
});

test("search query combined with 'worlds' tab limits to world matches", () => {
  const result = filterConversations(mockConversations, "worlds", "exploration");
  assert.equal(result.length, 0); // "exploration" is only in general conversation
});

test("widget contextual filtering isolates conversations to active world", () => {
  const world101Chats = filterWidgetConversations(mockConversations, 101);
  assert.equal(world101Chats.length, 2);
  assert.ok(world101Chats.every((c) => c.world_id === 101));

  const world202Chats = filterWidgetConversations(mockConversations, 202);
  assert.equal(world202Chats.length, 1);
  assert.equal(world202Chats[0].conversation_id, 4);

  const generalChats = filterWidgetConversations(mockConversations, null);
  assert.equal(generalChats.length, 1);
  assert.equal(generalChats[0].conversation_id, 1);
});

test("groupConversations aggregates items under world and general keys", () => {
  const groups = groupConversations(mockConversations);
  assert.equal(groups.length, 3);

  const generalGroup = groups.find((g) => g.world_id === null);
  assert.ok(generalGroup);
  assert.equal(generalGroup.items.length, 1);

  const aethelgardGroup = groups.find((g) => g.world_id === 101);
  assert.ok(aethelgardGroup);
  assert.equal(aethelgardGroup.items.length, 2);
  assert.equal(aethelgardGroup.label, "Aethelgard High Fantasy");
});

test("proposal status identification correctly marks applied vs pending", () => {
  const proposals = [
    {
      function: "create_entity",
      applied: true,
      arguments: { name: "Keeper" },
    },
    {
      function: "patch_entity",
      applied: false,
      arguments: { section: "History" },
    },
  ];

  assert.equal(proposals.filter((p) => p.applied).length, 1);
  assert.equal(proposals.filter((p) => !p.applied).length, 1);
  assert.equal(proposals[0].function, "create_entity");
});
