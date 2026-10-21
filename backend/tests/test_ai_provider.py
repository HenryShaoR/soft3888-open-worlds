"""Provider orchestration remains independent of individual domain commands."""

import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from pydantic import Field

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.exceptions import AIError
from ai.provider import AIProvider, ChatAIProvider, AIResponse
from ai.schemas import AISchema
from ai.tools import default_tools
from ai.tools.base import AITool


class EchoArguments(AISchema):
    text: str = Field(min_length=1)


class EchoTool(AITool[EchoArguments]):
    name = "echo"
    description = "Propose an echo."
    arguments_model = EchoArguments
    system_prompt_guidance = "Echo the requested text."

    def execute(self, arguments, context):
        return {"content": arguments.text, "base": context.snapshot()}


class FakeProvider(ChatAIProvider):
    def generate(self, prompt, context, *, system_prompt, functions=None, history=None):
        return AIResponse(text="Hello")

    def extract_response(self, result):
        return result


class AIProviderTest(unittest.TestCase):
    def setUp(self):
        self.provider = FakeProvider(default_tools())

    def test_provider_and_tool_are_abstract(self):
        with self.assertRaises(TypeError):
            AIProvider([])
        with self.assertRaises(TypeError):
            AITool()

    def test_new_command_only_requires_registration(self):
        provider = FakeProvider([EchoTool()])
        call = {"name": "echo", "args": {"text": "Custom result"}}
        with patch.object(provider, "generate", return_value=AIResponse(function_calls=[call])) as generate:
            result = provider.respond("Echo", {"page": "/home"}, system_prompt="Base", history=[])
        self.assertEqual(result, {"response": "", "proposals": [{"content": "Custom result", "base": {"page": "/home"}}]})
        self.assertEqual(generate.call_args.kwargs["system_prompt"], "Base\n\nEcho the requested text.")
        self.assertEqual(generate.call_args.kwargs["functions"], provider.function_declarations)
        self.assertEqual(provider.function_declarations[0]["parameters"], EchoArguments.model_json_schema())

    def test_duplicate_names_are_configuration_errors(self):
        with self.assertRaises(ValueError):
            FakeProvider([EchoTool(), EchoTool()])

    def test_normal_text_and_context_do_not_mutate_between_calls(self):
        context = {"world": {"description": "# Current lore\n"}, "entity": {"description": "Unsaved text"}}
        before = copy.deepcopy(context)
        self.assertEqual(self.provider.respond("Explain", context, system_prompt="System", history=[]),
                         {"response": "Hello", "proposals": []})
        self.assertEqual(context, before)

    def test_malformed_unknown_calls_and_non_object_arguments_raise_safe_errors(self):
        for call in (None, [], {}, {"name": []}, {"name": "unknown"},
                     {"name": "create_world", "args": None}, {"name": "create_world", "args": []},
                     {"name": "update_entity", "args": {"description": None}}):
            with self.subTest(call=call), self.assertRaises(AIError) as caught:
                self.provider.dispatch_function(call, {})
            self.assertEqual(caught.exception.status_code, 502)

    def test_incompatible_commands_rejected_before_any_proposal_execution(self):
        for entity_tool in ("create_entity", "create_entities"):
            for relation_tool in ("relation_creation", "batch_relation_creation"):
                calls = [{"name": entity_tool, "args": {}}, {"name": relation_tool, "args": {}}]
                with self.subTest(entity_tool=entity_tool, relation_tool=relation_tool), \
                        patch.object(self.provider, "generate", return_value=AIResponse(function_calls=calls)), \
                        patch.object(self.provider.tools[entity_tool], "execute") as execute:
                    with self.assertRaises(AIError) as caught:
                        self.provider.respond("Create", {}, system_prompt="System", history=[])
                    self.assertIn("reviewed together", str(caught.exception))
                    execute.assert_not_called()

    def test_call_limit_applies_to_any_provider(self):
        calls = [{"name": "echo", "args": {"text": "Hi"}}] * (ChatAIProvider.MAX_FUNCTION_CALLS + 1)
        provider = FakeProvider([EchoTool()])
        with patch.object(provider, "generate", return_value=AIResponse(function_calls=calls)), self.assertRaises(AIError):
            provider.respond("Hi", {}, system_prompt="System", history=[])


if __name__ == "__main__":
    unittest.main()
