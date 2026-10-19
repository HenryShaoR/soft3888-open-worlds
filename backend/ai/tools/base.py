"""Tool commands validate arguments once, then prepare reviewable proposals."""

from abc import ABC, abstractmethod
import json
import re
import sys
from typing import ClassVar, Generic, TypeVar

from pydantic import BaseModel, TypeAdapter, ValidationError

from ..exceptions import AIError
from ..markdown import normalize_generated_arguments
from ..schemas import AIContext, FunctionCall, PatchFields

Arguments = TypeVar("Arguments", bound=BaseModel)


class AITool(ABC, Generic[Arguments]):
    name: ClassVar[str]
    description: ClassVar[str]
    arguments_model: type[Arguments]
    system_prompt_guidance: ClassVar[str] = ""
    argument_error: ClassVar[str] = "AI returned invalid tool arguments."

    @property
    def parameters_schema(self) -> dict:
        return self.arguments_model.model_json_schema()

    def validate_calls(self, calls: list[FunctionCall]) -> None:
        """Override when this command has constraints on companion calls."""

    def check_context(self, context: AIContext) -> None:
        """Override for prerequisites that should be reported before argument errors."""

    def build_proposal(self, arguments: dict, context: dict | AIContext) -> dict | list[dict]:
        try:
            current = AIContext.model_validate(context)
        except ValidationError:
            raise AIError(422, "Invalid document context. Refresh the editor and try again.") from None
        self.check_context(current)
        try:
            draft = self.arguments_model.model_validate(normalize_generated_arguments(arguments))
        except ValidationError as error:
            # Log exact generated arguments and field-level rejection details
            # to the backend stdout; keep the client-facing error concise.
            print(f"AI tool argument validation failed ({self.name})", file=sys.stdout, flush=True)
            print(json.dumps(arguments, ensure_ascii=False, indent=2, default=str), file=sys.stdout, flush=True)
            # Pydantic error contexts can contain exception instances (for
            # example ValueError from a model-level validator), which the
            # standard JSON encoder cannot serialize by default.
            print(json.dumps(error.errors(include_input=False), ensure_ascii=False, indent=2, default=str), file=sys.stdout, flush=True)
            raise AIError(502, self.argument_error) from None
        return self.execute(draft, current)

    @abstractmethod
    def execute(self, arguments: Arguments, context: AIContext) -> dict | list[dict]:
        """Return one or more proposals; never persist or apply changes."""


class DocumentTool(AITool[Arguments]):
    target: ClassVar[str]
    operation: ClassVar[str]
    labels: ClassVar[dict[str, str]]
    argument_error = "AI returned invalid document fields."

    def proposal(self, arguments: dict, context: AIContext, content: str | None = None) -> dict:
        base = getattr(context, self.target)
        
        if content is None:
            sections = []
            for key, value in arguments.items():
                label = self.labels[key]
                if isinstance(value, list):
                    formatted_value = ", ".join(value)
                else:
                    formatted_value = value
                sections.append(f"**{label}:**\n{formatted_value}")
            content = "\n\n".join(sections)
            
        dumped_base = base.model_dump(exclude_none=True) if base is not None else None
        
        return {
            "function": self.name, 
            "target": self.target, 
            "operation": self.operation,
            "arguments": arguments, 
            "content": content,
            "base": dumped_base
        }

    def execute(self, arguments: Arguments, context: AIContext) -> dict:
        if self.operation == "update" and getattr(context, self.target) is None:
            raise AIError(422, "Open the document you want to update first.")
        return self.proposal(arguments.model_dump(exclude_unset=self.operation == "update"), context)


class PatchDocumentTool(DocumentTool[PatchFields]):
    operation = "patch"
    arguments_model = PatchFields
    description_type: ClassVar[type]
    argument_error = "AI returned an invalid section change."
    system_prompt_guidance = """For patches, set section to the exact Markdown heading of the
requested section (including its # markers) when that heading is unique. The server
resolves it to the complete section, including subsections. For a paragraph or a
repeated heading, copy the exact original passage including enough context to match
once. Never paraphrase section or copy it from old chat history. If the target is
missing or ambiguous, ask for clarification in a normal text response instead of
calling a patch function. Return only the requested content in replacement_section, preserving meaningful
headings unless asked to rename them. Replace placeholder or unexplained invented
headings with descriptive headings in replacement_section, retaining their Markdown
levels; never alter the original section argument. Do not recap the setting or
repeat other sections."""

    def execute(self, arguments: PatchFields, context: AIContext) -> dict:
        base = getattr(context, self.target)
        if base is None:
            raise AIError(422, "Open the document you want to update first.")
        section = self.resolve_section(base.description, arguments.section)
        updated = base.description.replace(section, arguments.replacement_section, 1)
        try:
            TypeAdapter(self.description_type).validate_python(updated, strict=True)
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change that exceeds size limits.") from None
        # Send the exact editor text so Accept/Append retain their stale-edit checks.
        return self.proposal({**arguments.model_dump(), "section": section}, context, arguments.replacement_section)

    @staticmethod
    def resolve_section(description: str, requested: str) -> str:
        original = requested
        requested = requested.strip()
        if requested and "\n" not in requested and re.match(r"^#{1,6}\s+\S", requested):
            headings = []
            offset = 0
            fence = None
            for line in description.splitlines(keepends=True):
                stripped = line.strip()
                marker = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
                if marker:
                    token = marker.group(1)
                    if fence is None:
                        fence = token
                    elif token[0] == fence[0] and len(token) >= len(fence) and stripped == token:
                        fence = None
                elif fence is None:
                    heading = re.match(r"^ {0,3}(#{1,6})[ \t]+\S", line)
                    if heading:
                        headings.append((offset, len(heading.group(1)), stripped))
                offset += len(line)
            matches = [i for i, (_, _, title) in enumerate(headings) if title == requested]
            if len(matches) == 1:
                index = matches[0]
                start, level, _ = headings[index]
                end = next((pos for pos, depth, _ in headings[index + 1:] if depth <= level), len(description))
                section = description[start:end].rstrip("\r\n")
                if description.find(section) == description.rfind(section):
                    return section
        elif requested:
            start = description.find(original)
            if start >= 0 and start == description.rfind(original):
                return original
            if start < 0:
                # Tolerate copied whitespace, never changed words or fuzzy guesses.
                pattern = re.compile(r"\s+".join(re.escape(word) for word in requested.split()))
                match = pattern.search(description)
                if match and not pattern.search(description, match.start() + 1):
                    return match.group()
        raise AIError(422, "The section to update is missing or ambiguous. Include its exact heading or a unique passage from the current description.")
