"""Generated Markdown is repaired before previews, validation and persistence."""

import copy
import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ai.markdown import normalize_ai_markdown, normalize_ai_proposal
from ai.provider import AIResponse, ChatAIProvider
from ai.tools import default_tools


class StaticProvider(ChatAIProvider):
    def generate(self, *args, **kwargs):
        return self.output

    def extract_response(self, result):
        return result


class AIMarkdownTest(unittest.TestCase):
    def setUp(self):
        self.provider = StaticProvider(default_tools())
        self.world = {"id": "7", "title": "Moonsea", "genre": "Fantasy", "tags": [],
                      "description": "## History\nOld story."}

    def test_single_double_and_mixed_escaped_newlines(self):
        for source in (r"## History\n\nNew lore.", r"## History\\n\\nNew lore.",
                       "## History\n" + r"\nNew lore."):
            with self.subTest(source=source):
                expected = "## History\n\nNew lore."
                self.assertEqual(normalize_ai_markdown(source), expected)
                self.assertEqual(normalize_ai_markdown(expected), expected)

    def test_escaped_crlf_and_real_line_endings(self):
        for source in (r"First\r\nNext", r"First\\r\\nNext"):
            self.assertEqual(normalize_ai_markdown(source), "First\nNext")
        self.assertEqual(normalize_ai_markdown("First\r\nNext"), "First\r\nNext")

    def test_code_and_paths_keep_literal_escapes(self):
        samples = [r'Use `"\n"` and `` `\\n` `` as examples.',
                   '```python\ntext = "\\n"\n```',
                   '~~~python\ntext = "\\n"\n~~~',
                   r'Open C:\notes\new.txt or https://example.test/north.']
        for source in samples:
            with self.subTest(source=source):
                self.assertEqual(normalize_ai_markdown(source), source)
                self.assertEqual(normalize_ai_markdown(source + r"\n\nNext"), source + "\n\nNext")
        unclosed = '```text\nUnclosed code with \\n'
        self.assertEqual(normalize_ai_markdown(unclosed), unclosed)

    def test_url_followed_by_escaped_paragraph_break(self):
        self.assertEqual(normalize_ai_markdown(r"https://example.test/north\n\nNext"),
                         "https://example.test/north\n\nNext")

    def test_other_escapes_unicode_quotes_and_forward_slash_paths_are_unchanged(self):
        source = r'“Moonsea” 星 \t \u0041 \*literal\* /north //news.example/test'
        self.assertEqual(normalize_ai_markdown(source), source)

    def test_normal_replies_are_normalized_before_leaving_provider(self):
        self.provider.output = AIResponse(text=r"## History\\n\\nNew lore.")
        result = self.provider.respond("Explain", {}, system_prompt="System", history=[])
        self.assertEqual(result, {"response": "## History\n\nNew lore.", "proposals": []})

    def test_creation_preview_and_save_arguments_use_the_same_repaired_text(self):
        arguments = {"name": "Keeper", "entity_type": "character", "tags": [],
                     "description": r"## History\\n\\nNew lore."}
        original = copy.deepcopy(arguments)
        proposal = self.provider.dispatch_function({"name": "create_entity", "args": arguments}, {"world": self.world})
        self.assertEqual(proposal["arguments"]["description"], "## History\n\nNew lore.")
        self.assertIn("## History\n\nNew lore.", proposal["content"])
        self.assertEqual(arguments, original)

    def test_batch_entities_and_updates_are_normalized(self):
        entities = [{"name": name, "entity_type": "character", "tags": [], "description": r"First\n\nNext"}
                    for name in ("Keeper", "Sailor")]
        batch = self.provider.dispatch_function({"name": "create_entities", "args": {"entities": entities}}, {"world": self.world})
        self.assertTrue(all(item["arguments"]["description"] == "First\n\nNext" for item in batch))
        updated = self.provider.dispatch_function({"name": "update_world", "args": {"description": r"First\nNext"}}, {"world": self.world})
        self.assertEqual(updated["arguments"]["description"], "First\nNext")

    def test_patch_preserves_exact_section_and_base_snapshot(self):
        world = {**self.world, "description": r"Literal \n heading" + "\nOriginal body."}
        original = copy.deepcopy(world)
        proposal = self.provider.dispatch_function({"name": "patch_world", "args": {
            "section": world["description"], "replacement_section": r"## History\\nNew story.",
        }}, {"world": world})
        self.assertEqual(proposal["arguments"]["section"], world["description"])
        self.assertEqual(proposal["arguments"]["replacement_section"], "## History\nNew story.")
        self.assertEqual(proposal["base"]["description"], world["description"])
        self.assertEqual(world, original)

    def test_historical_proposals_are_repaired_without_altering_saved_rows_or_matching_context(self):
        proposal = {"content": r"## History\\nNew story.", "arguments": {
            "section": r"Literal \n heading", "replacement_section": r"## History\\nNew story.",
        }, "base": {"description": r"Literal \n heading"}}
        original = copy.deepcopy(proposal)
        repaired = normalize_ai_proposal(proposal)
        self.assertEqual(repaired["content"], "## History\nNew story.")
        self.assertEqual(repaired["arguments"]["replacement_section"], repaired["content"])
        self.assertEqual(repaired["arguments"]["section"], original["arguments"]["section"])
        self.assertEqual(repaired["base"], original["base"])
        self.assertEqual(proposal, original)


if __name__ == "__main__":
    unittest.main()
