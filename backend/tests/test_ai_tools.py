import copy
import sys
import unittest
from pathlib import Path

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.exceptions import AIError
from ai.schemas import FunctionCall
from ai.tools.world import CreateWorldTool, PatchWorldTool, UpdateWorldTool
from ai.tools.entity import CreateEntitiesTool, CreateEntityTool, PatchEntityTool, UpdateEntityTool
from ai.tools.relation import BatchRelationCreationTool, RelationCreationTool, RelationUpdateTool


class AIToolsTest(unittest.TestCase):
    def setUp(self):
        self.world = {"title": "Moonsea", "genre": "Fantasy", "tags": ["Magic"],
                      "description": "# Moonsea\n\n## History\nOld story.\n\n## Culture\nMemory bells."}
        self.entity = {"name": "Keeper", "entity_type": "character", "tags": ["Guide"],
                       "description": "## History\nOld keeper.\n\n## Role\nProtects books."}
        self.context = {"world": self.world, "entity": self.entity}

        self.tools = {
            "create_world": CreateWorldTool(),
            "patch_world": PatchWorldTool(),
            "update_world": UpdateWorldTool(),
            "create_entity": CreateEntityTool(),
            "create_entities": CreateEntitiesTool(),
            "patch_entity": PatchEntityTool(),
            "update_entity": UpdateEntityTool(),
            "relation_creation": RelationCreationTool(),
            "batch_relation_creation": BatchRelationCreationTool(),
            "relation_update": RelationUpdateTool()
        }

    def relation_context(self):
        return {"world": {**self.world, "id": "1"}, "entity": {**self.entity, "id": "10"}, "relation": {
            "world_id": "1", "entity_id": "10",
            "entities": [{"id": 20, "name": "Moon Archive", "entity_type": "location"},
                         {"id": 30, "name": "Rival", "entity_type": "character"}],
            "relations": [{"key": "existing-5", "relation_id": 5, "other_entity_id": 20,
                           "relation_type": "guards", "directed": True, "direction": "incoming", "color": "#123abc"}],
        }}

    def assert_ai_error(self, operation, status=502):
        with self.assertRaises(AIError) as caught:
            operation()
        self.assertEqual(caught.exception.status_code, status)
        self.assertTrue(str(caught.exception))

    def test_relation_creation_uses_current_entity_and_defaults_without_mutating_context(self):
        context = self.relation_context()
        before = copy.deepcopy(context)
        proposal = self.tools["relation_creation"].build_proposal({
            "other_entity_id": 30, "relation_type": "ally",
        }, context)
        self.assertEqual(proposal["target"], "relation")
        self.assertEqual(proposal["operation"], "create")
        self.assertEqual(proposal["arguments"], {"other_entity_id": 30, "relation_type": "ally", "directed": False,
                                                   "direction": "outgoing", "color": "#8d74ff"})
        self.assertEqual(proposal["base"], {"world_id": "1", "entity_id": "10", "relation": None})
        self.assertIn("Keeper ↔ Rival", proposal["content"])
        self.assertEqual(context, before)

    def test_relation_creation_supports_unsaved_entities_and_incoming_direction(self):
        context = self.relation_context()
        del context["entity"]["id"]
        del context["relation"]["entity_id"]
        context["relation"]["relations"] = []
        result = self.tools["relation_creation"].build_proposal({
            "other_entity_id": 20, "relation_type": "home", "directed": True, "direction": "incoming", "color": "#ABCDEF"
        }, context)
        self.assertIn("Moon Archive → Keeper", result["content"])
        self.assertNotIn("entity_id", result["base"])

    def test_relationship_batch_returns_independent_proposals_without_mutating_context(self):
        context = self.relation_context()
        before = copy.deepcopy(context)
        proposals = self.tools["relation_creation"].build_proposal({"relations": [
            {"other_entity_id": 20, "relation_type": "home", "directed": True, "direction": "incoming"},
            {"other_entity_id": 30, "relation_type": "rival"},
        ]}, context)
        self.assertEqual(len(proposals), 2)
        self.assertIn("Moon Archive → Keeper", proposals[0]["content"])
        self.assertIn("Keeper ↔ Rival", proposals[1]["content"])
        self.assertEqual([p["arguments"]["other_entity_id"] for p in proposals], [20, 30])
        for proposal in proposals:
            self.assertEqual(proposal["base"], {"world_id": "1", "entity_id": "10", "relation": None})
        self.assertEqual(context, before)

    def test_relationship_batch_validates_all_items_before_returning(self):
        context = self.relation_context()
        first = {"other_entity_id": 20, "relation_type": "ally"}
        for invalid, status in (({"other_entity_id": 999, "relation_type": "ally"}, 422),
                                ({"other_entity_id": 30, "relation_type": "toolong"}, 502),
                                ({"other_entity_id": 10, "relation_type": "ally"}, 422)):
            with self.subTest(invalid=invalid):
                self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal(
                    {"relations": [first, invalid]}, context), status)

    def test_relationship_batch_rejects_empty_duplicate_and_oversized_lists(self):
        row = {"other_entity_id": 30, "relation_type": "ally"}
        for rows in ([], [row, row], [row] * 51):
            with self.subTest(count=len(rows)):
                self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal(
                    {"relations": rows}, self.relation_context()))

    def test_relationship_batch_respects_remaining_capacity(self):
        context = self.relation_context()
        existing = context["relation"]["relations"][0]
        context["relation"]["relations"] = [{**existing, "key": f"saved-{i}"} for i in range(49)]
        rows = [{"other_entity_id": 20, "relation_type": "home"}, {"other_entity_id": 30, "relation_type": "rival"}]
        self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({"relations": rows}, context), 422)
        result = self.tools["relation_creation"].build_proposal({"relations": rows[:1]}, context)
        self.assertEqual(result["arguments"]["relation_type"], "home")

    def test_batch_schema_exposes_an_array_of_relationships_to_ai(self):
        schema = self.tools["relation_creation"].parameters_schema
        self.assertEqual(schema["required"], ["relations"])
        self.assertEqual(schema["properties"]["relations"]["minItems"], 1)
        self.assertEqual(schema["properties"]["relations"]["maxItems"], 50)
        self.assertEqual(schema["$defs"]["RelationCreationArguments"]["properties"]["relation_type"]["maxLength"], 5)

    def test_relation_creation_rejects_missing_self_unknown_cross_world_and_duplicate_targets(self):
        context = self.relation_context()
        for other, status in ((10, 422), (999, 422), (-1, 502), (None, 502), ([], 502),
                              (9007199254740992, 502), (True, 502), ("30", 502)):
            with self.subTest(other=other):
                self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({"other_entity_id": other, "relation_type": "ally"}, context), status)
        context["relation"]["relations"][0]["relation_type"] = "guard"
        self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({"other_entity_id": 20, "relation_type": "guard",
            "directed": True, "direction": "incoming", "color": "#123abc"}, context), 422)
        
        # Reject mismatched world context even when the target ID is available.
        context["relation"]["world_id"] = "2"
        self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({"other_entity_id": 30, "relation_type": "ally"}, context), 422)
        
        self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({}, self.context), 502)

    def test_dedicated_relationship_batch_returns_standard_proposals_for_saved_and_unsaved_entities(self):
        args = {"relations": [
            {"other_entity_id": 20, "relation_type": "home", "directed": True, "direction": "incoming"},
            {"other_entity_id": 30, "relation_type": "ally", "color": "#ABCDEF"},
        ]}
        for saved in (True, False):
            context = self.relation_context()
            if not saved:
                del context["entity"]["id"]
                del context["relation"]["entity_id"]
            before = copy.deepcopy((context, args))
            proposals = self.tools["batch_relation_creation"].build_proposal(args, context)
            standard = [{key: value for key, value in proposal.items() if not key.startswith("batch_")} for proposal in proposals]
            self.assertEqual(standard, self.tools["relation_creation"].build_proposal(args, context))
            self.assertEqual([p["batch_index"] for p in proposals], [0, 1])
            self.assertTrue(all(p["batch_count"] == 2 for p in proposals))
            self.assertEqual(proposals[0]["batch_id"], proposals[1]["batch_id"])
            self.assertTrue(proposals[0]["batch_id"])
            self.assertEqual(len(proposals), 2)
            self.assertTrue(all(p["function"] == "relation_creation" and p["operation"] == "create" for p in proposals))
            self.assertEqual("entity_id" in proposals[0]["base"], saved)
            self.assertEqual((context, args), before)

    def test_dedicated_relationship_batch_rejects_invalid_later_entries_and_existing_connections(self):
        context = self.relation_context()
        first = {"other_entity_id": 30, "relation_type": "ally"}
        existing = context["relation"]["relations"][0]
        duplicate = {key: existing[key] for key in ("other_entity_id", "relation_type", "directed", "direction", "color")}
        # Context can contain legacy labels; new generated labels must still be valid.
        context["relation"]["relations"][0]["relation_type"] = duplicate["relation_type"] = "guard"
        for row, status in (({"other_entity_id": 999, "relation_type": "ally"}, 422),
                            ({"other_entity_id": 10, "relation_type": "ally"}, 422),
                            ({"other_entity_id": 20, "relation_type": "too long"}, 502),
                            (duplicate, 422), (first, 502)):
            before = copy.deepcopy(context)
            with self.subTest(row=row):
                self.assert_ai_error(lambda: self.tools["batch_relation_creation"].build_proposal(
                    {"relations": [first, row]}, context), status)
            self.assertEqual(context, before)

    def test_dedicated_relationship_batch_respects_context_and_total_capacity(self):
        tool = self.tools["batch_relation_creation"]
        args = {"relations": [{"other_entity_id": 20, "relation_type": "home"},
                              {"other_entity_id": 30, "relation_type": "ally"}]}
        self.assert_ai_error(lambda: tool.build_proposal(args, {}), 422)
        self.assert_ai_error(lambda: tool.build_proposal(args, self.context), 422)
        context = self.relation_context()
        context["relation"]["world_id"] = "2"
        self.assert_ai_error(lambda: tool.build_proposal(args, context), 422)
        context = self.relation_context()
        existing = context["relation"]["relations"][0]
        context["relation"]["relations"] = [{**existing, "key": f"saved-{i}"} for i in range(48)]
        self.assertEqual(len(tool.build_proposal(args, context)), 2)
        context["relation"]["relations"].append({**existing, "key": "last-slot"})
        self.assert_ai_error(lambda: tool.build_proposal(args, context), 422)

    def test_dedicated_relationship_batch_declaration_and_companion_calls(self):
        tool = self.tools["batch_relation_creation"]
        schema = tool.parameters_schema
        self.assertEqual(schema["required"], ["relations"])
        self.assertEqual(schema["properties"]["relations"]["minItems"], 2)
        self.assertEqual(schema["properties"]["relations"]["maxItems"], 50)
        tool.validate_calls([FunctionCall(name=tool.name), FunctionCall(name="update_entity")])
        self.assert_ai_error(lambda: tool.validate_calls([
            FunctionCall(name=tool.name), FunctionCall(name="relation_creation"),
        ]))
        self.assert_ai_error(lambda: tool.validate_calls([
            FunctionCall(name=tool.name), FunctionCall(name=tool.name),
        ]))
        for name in ("create_entity", "create_entities"):
            self.assert_ai_error(lambda: self.tools[name].validate_calls([
                FunctionCall(name=name), FunctionCall(name=tool.name),
            ]))

    def test_world_batch_connects_houses_to_school_and_each_other_without_current_entity(self):
        context = {"world": {**self.world, "id": "1"}, "relation": {
            "world_id": "1", "relations": [], "entities": [
                {"id": i, "name": name, "entity_type": "faction" if i != 1 else "location"}
                for i, name in enumerate(("Hogwarts", "Gryffindor", "Slytherin", "Ravenclaw", "Hufflepuff"), 1)
            ],
        }}
        rows = [{"source_entity_id": i, "other_entity_id": 1, "relation_type": "in", "directed": True} for i in range(2, 6)]
        rows += [{"source_entity_id": left, "other_entity_id": right, "relation_type": "rival" if left == 2 and right == 3 else "ally"}
                 for left in range(2, 6) for right in range(left + 1, 6)]
        before = copy.deepcopy(context)
        proposals = self.tools["batch_relation_creation"].build_proposal({"relations": rows}, context)
        self.assertEqual(len(proposals), 10)
        self.assertEqual([p["base"]["entity_id"] for p in proposals[:4]], ["2", "3", "4", "5"])
        self.assertTrue(all(p["arguments"]["other_entity_id"] == 1 and p["arguments"]["directed"] for p in proposals[:4]))
        self.assertIn("Gryffindor → Hogwarts", proposals[0]["content"])
        self.assertIn("Gryffindor ↔ Slytherin", proposals[4]["content"])
        self.assertTrue(all("source_entity_id" not in p["arguments"] for p in proposals))
        self.assertEqual(context, before)

    def test_world_batch_rejects_missing_self_unknown_and_duplicate_reversed_endpoints(self):
        context = self.relation_context()
        del context["entity"]
        del context["relation"]["entity_id"]
        first = {"source_entity_id": 20, "other_entity_id": 30, "relation_type": "ally"}
        for second in ({"other_entity_id": 30, "relation_type": "rival"},
                       {**first, "other_entity_id": 20}, {**first, "source_entity_id": 999},
                       {**first, "other_entity_id": 999},
                       {"source_entity_id": 30, "other_entity_id": 20, "relation_type": "ally", "direction": "incoming"}):
            with self.subTest(second=second):
                self.assert_ai_error(lambda: self.tools["batch_relation_creation"].build_proposal(
                    {"relations": [first, second]}, context), 422)

    def test_world_batch_checks_existing_edges_and_capacity_at_both_endpoints(self):
        context = self.relation_context()
        context["relation"]["world_relations"] = [{"entity_1": 30, "entity_2": 20,
            "relation_type": "ally", "directed": False, "color": "#8D74FF"}]
        rows = [{"source_entity_id": 20, "other_entity_id": 30, "relation_type": "ally"},
                {"source_entity_id": 10, "other_entity_id": 30, "relation_type": "rival"}]
        self.assert_ai_error(lambda: self.tools["batch_relation_creation"].build_proposal({"relations": rows}, context), 422)
        context["relation"]["world_relations"] *= 50
        rows[0]["relation_type"] = "home"
        self.assert_ai_error(lambda: self.tools["batch_relation_creation"].build_proposal({"relations": rows}, context), 422)

    def test_relation_update_preserves_endpoints_direction_and_omitted_fields(self):
        context = self.relation_context()
        before = copy.deepcopy(context)
        result = self.tools["relation_update"].build_proposal({
            "relation_key": "existing-5", "relation_type": "hosts",
        }, context)
        self.assertEqual(result["arguments"], {"relation_key": "existing-5", "relation_type": "hosts"})
        self.assertEqual(result["base"]["relation"], context["relation"]["relations"][0])
        self.assertIn("Moon Archive → Keeper", result["content"])
        self.assertIn("hosts", result["content"])
        self.assertIn("#123abc", result["content"])
        self.assertEqual(context, before)
        result["base"]["relation"]["relation_type"] = "changed externally"
        self.assertEqual(context, before)

    def test_relation_update_can_revise_an_unsaved_relationship(self):
        context = self.relation_context()
        relation = context["relation"]["relations"][0]
        del relation["relation_id"]
        relation["key"] = "draft-uuid"
        result = self.tools["relation_update"].build_proposal({"relation_key": "draft-uuid", "directed": False, "color": "#000000"}, context)
        self.assertIn("↔", result["content"])
        self.assertEqual(result["base"]["relation"]["key"], "draft-uuid")

    def test_relation_update_rejects_unknown_removed_and_incomplete_relationships(self):
        context = self.relation_context()
        self.assert_ai_error(lambda: self.tools["relation_update"].build_proposal({"relation_key": "missing", "relation_type": "ally"}, context), 422)
        context["relation"]["relations"][0]["other_entity_id"] = None
        self.assert_ai_error(lambda: self.tools["relation_update"].build_proposal({"relation_key": "existing-5", "relation_type": "ally"}, context), 422)
        context["relation"]["relations"][0]["other_entity_id"] = 999
        self.assert_ai_error(lambda: self.tools["relation_update"].build_proposal({"relation_key": "existing-5", "relation_type": "ally"}, context), 422)
        context["relation"]["relations"][0].update(other_entity_id=20, relation_type="")
        self.assert_ai_error(lambda: self.tools["relation_update"].build_proposal({"relation_key": "existing-5", "directed": False}, context), 422)

    def test_relation_tools_reject_malformed_arguments(self):
        context = self.relation_context()
        for fields in ({"relation_type": ""}, {"relation_type": "x" * 81}, {"relation_type": "two\nlines"},
                       {"relation_type": 3}, {"color": "red"}, {"color": 123}):
            for tool, identifier in ((self.tools["relation_creation"], {"other_entity_id": 30, "relation_type": "ally"}),
                                     (self.tools["relation_update"], {"relation_key": "existing-5"})):
                with self.subTest(fields=fields, tool=tool.name):
                    self.assert_ai_error(lambda: tool.build_proposal({**identifier, **fields}, context), 502)
        for args in ({}, {"relation_key": "existing-5"}, {"relation_key": [], "directed": False}):
            with self.subTest(args=args):
                self.assert_ai_error(lambda: self.tools["relation_update"].build_proposal(args, context), 502)

    def test_relation_count_limit_allows_updates_but_not_creation(self):
        context = self.relation_context()
        template = context["relation"]["relations"][0]
        context["relation"]["relations"] = [{**template, "key": f"existing-{i}", "relation_id": i} for i in range(1, 51)]
        self.assert_ai_error(lambda: self.tools["relation_creation"].build_proposal({"other_entity_id": 30, "relation_type": "ally"}, context), 422)
        self.tools["relation_update"].build_proposal({"relation_key": "existing-5", "relation_type": "x" * 5}, context)

    def test_create_entity_bundles_relationships_on_new_entity_not_current_saved_entity(self):
        context = self.relation_context()
        before = copy.deepcopy(context)
        result = self.tools["create_entity"].build_proposal({**self.entity, "name": "Newcomer", "relations": [
            {"other_entity_id": 20, "relation_type": "owns", "directed": True},
            {"other_entity_id": 10, "relation_type": "ally"},
        ]}, context)
        self.assertNotIn("relations", result["arguments"])
        self.assertEqual(len(result["relationships"]), 2)
        self.assertIn("Newcomer → Moon Archive", result["content"])
        self.assertIn("Newcomer ↔ Keeper", result["content"])
        for child in result["relationships"]:
            self.assertEqual(child["base"], {"world_id": "1", "relation": None})
        self.assertEqual(context, before)

    def test_create_entity_relationships_are_optional_even_when_targets_exist(self):
        context = self.relation_context()
        for fields in (self.entity, {**self.entity, "relations": []}):
            result = self.tools["create_entity"].build_proposal(fields, context)
            self.assertNotIn("relationships", result)
        
        context["relation"]["entities"] = []
        context["relation"]["relations"] = []
        del context["entity"]["id"]
        del context["relation"]["entity_id"]
        
        result = self.tools["create_entity"].build_proposal({**self.entity, "relations": []}, context)
        self.assertNotIn("relationships", result)

    def test_create_entity_rejects_invalid_duplicate_or_unavailable_bundled_relationships(self):
        context = self.relation_context()
        for relations, status in ((None, 502), ({}, 502), ([{}] * 51, 502),
            ([{"other_entity_id": 999, "relation_type": "ally"}], 422)):
            with self.subTest(relations=relations):
                self.assert_ai_error(lambda: self.tools["create_entity"].build_proposal({**self.entity, "relations": relations}, context), status)

    def test_create_entities_returns_distinct_review_cards_with_batch_metadata(self):
        context = self.relation_context()
        first = {**self.entity, "name": "North Gate", "relations": [
            {"other_entity_id": 20, "relation_type": "owns"},
        ]}
        second = {**self.entity, "name": "Ash Captain", "entity_type": "character", "relations": []}
        proposals = self.tools["create_entities"].build_proposal({"entities": [first, second]}, context)

        self.assertEqual(len(proposals), 2)
        self.assertEqual([proposal["arguments"]["name"] for proposal in proposals], ["North Gate", "Ash Captain"])
        self.assertEqual([proposal["batch_index"] for proposal in proposals], [0, 1])
        self.assertTrue(all(proposal["batch_count"] == 2 for proposal in proposals))
        self.assertEqual(proposals[0]["batch_id"], proposals[1]["batch_id"])
        self.assertNotIn("relationships", proposals[1])
        self.assertEqual(len(proposals[0]["relationships"]), 1)
        self.assertEqual(proposals[0]["relationships"][0]["arguments"]["other_entity_id"], 20)

    def test_create_entities_requires_a_saved_world_and_rejects_mixed_creation_calls(self):
        args = {"entities": [{**self.entity, "name": "One"}, {**self.entity, "name": "Two"}]}
        self.assert_ai_error(lambda: self.tools["create_entities"].build_proposal(args, {}), 422)
        self.assert_ai_error(lambda: self.tools["create_entities"].build_proposal(args, {"world": self.world}), 422)
        self.tools["create_entities"].validate_calls([
            FunctionCall(name="create_entities", args={}),
        ])
        with self.assertRaises(AIError) as caught:
            self.tools["create_entities"].validate_calls([
                FunctionCall(name="create_entities", args={}), FunctionCall(name="create_entity", args={}),
            ])
        self.assertEqual(caught.exception.status_code, 502)

    def test_create_entity_rejects_a_separate_relationship_creation_call(self):
        with self.assertRaises(AIError) as caught:
            self.tools["create_entity"].validate_calls([
                FunctionCall(name="relation_creation", args={"other_entity_id": 30}),
            ])
        self.assertEqual(caught.exception.status_code, 502)
        self.assertIn("Include new entity relationships", str(caught.exception))

    def test_create_entity_with_relationships_waits_for_relation_context(self):
        args = {**self.entity, "relations": [{"other_entity_id": 20, "relation_type": "owns"}]}
        self.assert_ai_error(lambda: self.tools["create_entity"].build_proposal(args, {
            "world": {**self.world, "id": "1"},
        }), 422)

    def test_world_can_be_created_without_context_but_entity_requires_saved_world(self):
        result = self.tools["create_world"].build_proposal(self.world, {})
        self.assertIsNone(result["base"])
        self.assertEqual(result["operation"], "create")

        args = {**self.entity, "relations": []}
        self.assert_ai_error(lambda: self.tools["create_entity"].build_proposal(args, {}), 422)

    def test_updates_propose_only_supplied_fields_and_require_current_document(self):
        before = copy.deepcopy(self.context)
        for target in ("world", "entity"):
            result = self.tools[f"update_{target}"].build_proposal({"tags": ["New"]}, self.context)
            self.assertEqual(result["arguments"], {"tags": ["New"]})
            self.assertEqual(result["content"], "**Tags:**\nNew")
            self.assert_ai_error(lambda: self.tools[f"update_{target}"].build_proposal({"tags": ["New"]}, {}), 422)
        self.assertEqual(self.context, before)

    def test_patches_return_only_replacement_and_leave_original_content_untouched(self):
        before = copy.deepcopy(self.context)
        for target, section in (("world", "## History\nOld story."), ("entity", "## History\nOld keeper.")):
            replacement = "## History\n\n### 起源\n- **Moonstones**\n\n| Date | Event |\n| --- | --- |\n| 1 | Dawn |"
            result = self.tools[f"patch_{target}"].build_proposal({
                "section": section, "replacement_section": replacement,
            }, self.context)
            self.assertEqual(result["content"], replacement)
            self.assertEqual(result["base"]["description"], before[target]["description"])
        self.assertEqual(self.context, before)

    def test_patch_rejects_missing_duplicate_and_empty_sections(self):
        for target in ("world", "entity"):
            for section, status in (("does not exist", 422), ("o", 422), ("", 502), (" \n", 422)):
                with self.subTest(target=target, section=section):
                    self.assert_ai_error(lambda: self.tools[f"patch_{target}"].build_proposal({"section": section, "replacement_section": "New lore"}, self.context), status)

    def test_patch_can_edit_lore_while_unrelated_form_names_are_blank(self):
        for target, name in (("world", "title"), ("entity", "name")):
            context = copy.deepcopy(self.context)
            context[target][name] = ""
            context[target]["description"] = "## History\nOld."
            result = self.tools[f"patch_{target}"].build_proposal({
                "section": "## History\nOld.", "replacement_section": "## History\nNew.",
            }, context)
            self.assertEqual(result["content"], "## History\nNew.")
            self.assertEqual(result["base"][name], "")

    def test_patch_checks_combined_description_size(self):
        for target, limit in (("world", 200000), ("entity", 4000)):
            context = copy.deepcopy(self.context)
            context[target]["description"] = "a" + "x" * (limit - 1)
            self.assert_ai_error(lambda: self.tools[f"patch_{target}"].build_proposal({
                "section": "a", "replacement_section": "ab",
            }, context))

    def test_heading_patch_resolves_full_section_including_subsections(self):
        for target in ("world", "entity"):
            description = "## History\nOld story.\n\n### Origins\nFirst settlers.\n\n## Culture\nKeep this."
            self.context[target]["description"] = description
            result = self.tools[f"patch_{target}"].build_proposal({
                "section": "## History", "replacement_section": "## History\nNew story.",
            }, self.context)
            section = "## History\nOld story.\n\n### Origins\nFirst settlers."
            self.assertEqual(result["arguments"]["section"], section)
            self.assertEqual(description.replace(section, result["content"], 1),
                             "## History\nNew story.\n\n## Culture\nKeep this.")
            self.assertEqual(self.context[target]["description"], description)

    def test_patch_resolves_whitespace_differences_to_exact_editor_text(self):
        self.world["description"] = "## History\r\n\r\nOld  story.\r\n\r\n## Culture\r\nKeep this."
        result = self.tools["patch_world"].build_proposal({
            "section": "## History\nOld story.", "replacement_section": "## History\nNew story.",
        }, self.context)
        self.assertEqual(result["arguments"]["section"], "## History\r\n\r\nOld  story.")

    def test_heading_patch_ignores_fenced_headings(self):
        for fence in ("```", "~~~"):
            with self.subTest(fence=fence):
                section = f"## History\nStory.\n{fence}md\n## Culture\nExample.\n{fence}"
                self.world["description"] = f"{section}\n\n## Culture\nKeep this."
                result = self.tools["patch_world"].build_proposal({
                    "section": "## History", "replacement_section": "## History\nNew story.",
                }, self.context)
                self.assertEqual(result["arguments"]["section"], section)

    def test_patch_does_not_guess_duplicate_headings_or_paraphrased_passages(self):
        for description, section in (
            ("## History\nFirst.\n## History\nSecond.", "## History"),
            ("## History\nOld story.", "## History\nDifferent story."),
            ("Old  story.\nOld\nstory.", "Old story."),
            ("aaa", "aa"),
            ("```md\n## History\n```", "## History"),
        ):
            with self.subTest(description=description, section=section):
                self.world["description"] = description
                self.assert_ai_error(lambda: self.tools["patch_world"].build_proposal({
                    "section": section, "replacement_section": "New lore",
                }, self.context), 422)

    def test_full_passage_can_disambiguate_repeated_headings(self):
        self.world["description"] = "## History\nFirst.\n\n## History\nSecond."
        result = self.tools["patch_world"].build_proposal({
            "section": "## History\nSecond.", "replacement_section": "## History\nRevised.",
        }, self.context)
        self.assertEqual(result["arguments"]["section"], "## History\nSecond.")

    def test_all_tools_map_non_object_arguments_to_ai_errors(self):
        for tool in self.tools.values():
            for arguments in (None, [], "invalid", 42):
                with self.subTest(tool=tool.name, arguments=arguments):
                    self.assert_ai_error(lambda: tool.build_proposal(arguments, self.relation_context()))

if __name__ == '__main__':
    unittest.main()
