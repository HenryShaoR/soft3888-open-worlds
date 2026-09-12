"""Unit tests for ai/ai.py, independent of providers and HTTP routes."""

import copy
import json
import sys
import unittest
from pathlib import Path

# Support discovery from the repository root as well as backend/.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.ai import AIError, AIResponse, ai


class RecordingAI(ai):
    def __init__(self, response=None):
        self.response = response or AIResponse(text="A normal answer.")
        self.requests = []

    def generate(self, prompt, context, *, system_prompt, functions, history):
        self.requests.append({"prompt": prompt, "context": context, "system_prompt": system_prompt,
                              "functions": functions, "history": history})
        return self.extract_response(self.response)

    def extract_response(self, result):
        return result


class AIBaseTest(unittest.TestCase):
    def setUp(self):
        self.provider = RecordingAI()
        self.world = {"title": "Moonsea", "genre": "Fantasy", "tags": ["Magic"],
                      "description": "# Moonsea\n\n## History\nOld story.\n\n## Culture\nMemory bells."}
        self.entity = {"name": "Keeper", "entity_type": "character", "tags": ["Guide"],
                       "description": "## History\nOld keeper.\n\n## Role\nProtects books."}
        self.context = {"world": self.world, "entity": self.entity}

    def assert_ai_error(self, operation, status=502):
        with self.assertRaises(AIError) as caught:
            operation()
        self.assertEqual(caught.exception.status_code, status)
        self.assertTrue(str(caught.exception))

    def test_abstract_contract_requires_both_provider_methods(self):
        class GenerateOnly(ai):
            def generate(self, *args, **kwargs):
                return AIResponse()
        class ExtractOnly(ai):
            def extract_response(self, result):
                return AIResponse()
        for strategy in (ai, GenerateOnly, ExtractOnly):
            with self.subTest(strategy=strategy.__name__), self.assertRaises(TypeError):
                strategy()
        self.assertIsInstance(self.provider, ai)

    def test_responses_do_not_share_mutable_function_calls(self):
        first, second = AIResponse(), AIResponse()
        first.function_calls.append({"name": "create_world", "args": self.world})
        self.assertEqual(second.function_calls, [])
        self.assertEqual(second.text, "")

    def test_function_declarations_match_callable_handlers_and_required_fields(self):
        declarations = self.provider.function_declarations
        self.assertEqual({item["name"] for item in declarations}, set(self.provider.function_handlers))
        self.assertEqual(len(declarations), 6)
        for declaration in declarations:
            operation, target = declaration["name"].split("_")
            schema = declaration["parameters"]
            expected = {"section", "replacement_section"} if operation == "patch" else set(self.context[target])
            self.assertEqual(set(schema["properties"]), expected)
            self.assertEqual(set(schema.get("required", [])), set() if operation == "update" else expected)
            self.assertTrue(callable(self.provider.function_handlers[declaration["name"]]))

    def test_schema_mutation_does_not_leak_to_other_calls_or_instances(self):
        schema = self.provider.function_declarations[0]["parameters"]
        schema["required"].clear()
        schema["properties"]["tags"]["items"]["type"] = "INTEGER"
        for provider in (self.provider, RecordingAI()):
            fresh = provider.function_declarations[0]["parameters"]
            self.assertIn("title", fresh["required"])
            self.assertEqual(fresh["properties"]["tags"]["items"]["type"], "STRING")

    def test_valid_drafts_can_have_empty_fields_but_generated_required_fields_cannot(self):
        for target, original in self.context.items():
            draft = {key: [] if key == "tags" else "" for key in original}
            self.assertEqual(self.provider.validate_fields(draft, target, draft=True, status=400), draft)
            self.assert_ai_error(lambda: self.provider.validate_fields(draft, target))

    def test_field_limits_accept_exact_boundaries_and_reject_overflow(self):
        boundaries = {"world": {"title": 80, "genre": 500, "description": 200000},
                      "entity": {"name": 120, "entity_type": 40, "description": 4000}}
        for target, fields in boundaries.items():
            for key, limit in fields.items():
                with self.subTest(target=target, field=key):
                    self.assertEqual(self.provider.validate_fields({key: "x" * limit}, target, partial=True), {key: "x" * limit})
                    self.assert_ai_error(lambda: self.provider.validate_fields({key: "x" * (limit + 1)}, target, partial=True))
        self.assertEqual(self.provider.validate_fields({"title": "ABC"}, "world", partial=True), {"title": "ABC"})
        self.assert_ai_error(lambda: self.provider.validate_fields({"title": "AB"}, "world", partial=True))

    def test_metadata_rejects_non_strings_and_multiline_values(self):
        for target, fields in (("world", ("title", "genre")), ("entity", ("name", "entity_type"))):
            for key in fields:
                for value in (None, 123, True, [], {}, "First\nSecond", "First\rSecond"):
                    with self.subTest(target=target, field=key, value=value):
                        self.assert_ai_error(lambda: self.provider.validate_fields({key: value}, target, partial=True))

    def test_tags_allow_empty_list_and_boundaries_but_reject_invalid_items(self):
        for tags in ([], ["Magic"], ["x" * 100] * 50):
            self.assertEqual(self.provider.validate_fields({"tags": tags}, "world", partial=True), {"tags": tags})
        for tags in ("Magic", None, {}, [None], [1], [""], ["  "], ["x\ny"], ["x\ry"], ["x" * 101], ["x"] * 51):
            with self.subTest(tags=tags):
                self.assert_ai_error(lambda: self.provider.validate_fields({"tags": tags}, "world", partial=True))

    def test_partial_updates_reject_empty_unknown_or_malformed_fields(self):
        for fields in ({}, {"is_private": False}, [], None, "title"):
            with self.subTest(fields=fields):
                self.assert_ai_error(lambda: self.provider.validate_fields(fields, "world", partial=True, status=400), 400)
        self.assert_ai_error(lambda: self.provider.validate_fields({"title": "Moonsea"}, "world"))
        self.assertEqual(self.provider.validate_fields({"genre": ""}, "world", partial=True), {"genre": ""})

    def test_creation_formats_fields_in_fixed_order_without_mutating_context(self):
        before = copy.deepcopy(self.context)
        for target in ("world", "entity"):
            arguments = dict(reversed(list(self.context[target].items())))
            proposal = self.provider.dispatch_function({"name": f"create_{target}", "args": arguments}, self.context)
            labels = ("Title", "Genre", "Tags", "Description") if target == "world" else ("Name", "Entity type", "Tags", "Description")
            positions = [proposal["content"].index(f"**{label}:**") for label in labels]
            self.assertEqual(positions, sorted(positions))
            self.assertEqual(proposal["arguments"], self.context[target])
            self.assertEqual(proposal["base"], self.context[target])
        self.assertEqual(self.context, before)

    def test_creation_without_context_is_a_proposal_for_a_new_document(self):
        for target in ("world", "entity"):
            result = self.provider.dispatch_function({"name": f"create_{target}", "args": self.context[target]}, {})
            self.assertIsNone(result["base"])
            self.assertEqual(result["operation"], "create")

    def test_updates_propose_only_supplied_fields_and_require_current_document(self):
        before = copy.deepcopy(self.context)
        for target in ("world", "entity"):
            call = {"name": f"update_{target}", "args": {"tags": ["New"]}}
            result = self.provider.dispatch_function(call, self.context)
            self.assertEqual(result["arguments"], {"tags": ["New"]})
            self.assertEqual(result["content"], "**Tags:**\nNew")
            self.assert_ai_error(lambda: self.provider.dispatch_function(call, {}), 422)
        self.assertEqual(self.context, before)

    def test_patches_return_only_replacement_and_leave_original_content_untouched(self):
        before = copy.deepcopy(self.context)
        for target, section in (("world", "## History\nOld story."), ("entity", "## History\nOld keeper.")):
            replacement = "## History\n\n### 起源\n- **Moonstones**\n\n| Date | Event |\n| --- | --- |\n| 1 | Dawn |"
            result = self.provider.dispatch_function({"name": f"patch_{target}", "args": {
                "section": section, "replacement_section": replacement,
            }}, self.context)
            self.assertEqual(result["content"], replacement)
            self.assertEqual(result["base"]["description"], before[target]["description"])
        self.assertEqual(self.context, before)

    def test_patch_rejects_missing_duplicate_and_empty_sections(self):
        for target in ("world", "entity"):
            for section, status in (("does not exist", 422), ("o", 422), ("", 502), (" \n", 502)):
                call = {"name": f"patch_{target}", "args": {"section": section, "replacement_section": "New lore"}}
                with self.subTest(target=target, section=section):
                    self.assert_ai_error(lambda: self.provider.dispatch_function(call, self.context), status)

    def test_patch_validates_resulting_entity_length_including_unchanged_sections(self):
        entity = {**self.entity, "description": "## History\nOld.\n\n" + "x" * 3950}
        call = {"name": "patch_entity", "args": {"section": "## History\nOld.", "replacement_section": "## History\n" + "y" * 100}}
        self.assert_ai_error(lambda: self.provider.dispatch_function(call, {"entity": entity}))
        self.assertTrue(entity["description"].startswith("## History\nOld."))

    def test_dispatch_cannot_invoke_non_tool_methods(self):
        for name in ("generate", "respond", "validate_fields", "__class__", "delete_world", None, []):
            with self.subTest(name=name):
                self.assert_ai_error(lambda: self.provider.dispatch_function({"name": name, "args": {}}, self.context))

    def test_prompt_contains_full_latest_unicode_content_and_exact_user_instruction(self):
        prompt = 'Revise "月海".\nKeep **the heading**.'
        for description in ("", "# 月海\n\n| A | B |\n| --- | --- |\n| 1 | 2 |", "x" * 200000):
            context = {"entity": {**self.entity, "description": description}, "world": self.world}
            before = copy.deepcopy(context)
            parts = self.provider.prepare_prompt(prompt, context)
            self.assertEqual(json.loads(parts[0]["text"]), {"context": context})
            self.assertEqual(parts[1]["text"], "USER REQUEST:\n" + prompt)
            self.assertEqual(context, before)

    def test_respond_forwards_context_history_and_tools_for_both_answer_types(self):
        history = [{"role": "assistant", "content": "Older description"}]
        result = self.provider.respond("Explain", self.context, system_prompt="System", history=history)
        self.assertEqual(result, {"response": "A normal answer.", "proposals": []})
        self.assertEqual(self.provider.requests[-1]["context"], self.context)
        self.assertEqual(self.provider.requests[-1]["history"], history)
        self.assertEqual(self.provider.requests[-1]["functions"], self.provider.function_declarations)
        self.provider.response = AIResponse(text="Do not duplicate the proposal", function_calls=[
            {"name": "create_world", "args": self.world}, {"name": "update_entity", "args": {"tags": ["New"]}},
        ])
        result = self.provider.respond("Create and update", self.context, system_prompt="System", history=history)
        self.assertEqual(result["response"], "")
        self.assertEqual([item["function"] for item in result["proposals"]], ["create_world", "update_entity"])
