"""Tool commands validate arguments once, then prepare reviewable proposals."""

from abc import ABC, abstractmethod
from typing import ClassVar, Generic, TypeVar

from pydantic import BaseModel, TypeAdapter, ValidationError

from ..exceptions import AIError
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

    def build_proposal(self, arguments: dict, context: dict | AIContext) -> dict:
        try:
            current = AIContext.model_validate(context)
        except ValidationError:
            raise AIError(422, "Invalid document context. Refresh the editor and try again.") from None
        self.check_context(current)
        try:
            draft = self.arguments_model.model_validate(arguments)
        except ValidationError:
            raise AIError(502, self.argument_error) from None
        return self.execute(draft, current)

    @abstractmethod
    def execute(self, arguments: Arguments, context: AIContext) -> dict:
        """Return a proposal; never persist or apply a change."""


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
    system_prompt_guidance = """For patches, copy section verbatim from the current description,
including its heading and content. It must occur exactly once; ask for clarification
if missing or ambiguous. Return only replacement_section, preserving meaningful
headings unless asked to rename them. Replace placeholder or unexplained invented
headings with descriptive headings in replacement_section, retaining their Markdown
levels; never alter the original section argument. Do not recap the setting or
repeat other sections."""

    def execute(self, arguments: PatchFields, context: AIContext) -> dict:
        base = getattr(context, self.target)
        if base is None or base.description.count(arguments.section) != 1:
            raise AIError(422, "The requested section could not be uniquely matched. Specify the section to update.")
        updated = base.description.replace(arguments.section, arguments.replacement_section, 1)
        try:
            TypeAdapter(self.description_type).validate_python(updated, strict=True)
        except ValidationError:
            raise AIError(502, "AI returned an invalid section change that exceeds size limits.") from None
        return self.proposal(arguments.model_dump(), context, arguments.replacement_section)
