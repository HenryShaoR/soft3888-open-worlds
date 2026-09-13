from abc import ABC, abstractmethod
from typing import Dict, Any


class AITool(ABC):
    @property
    @abstractmethod
    def name(self) -> str:
        """Name of the function for the LLM."""
        pass

    @property
    @abstractmethod
    def description(self) -> str:
        """Description of the function for the LLM."""
        pass

    @property
    @abstractmethod
    def parameters_schema(self) -> Dict[str, Any]:
        """JSON schema for the function arguments."""
        pass

    @property
    def system_prompt_guidance(self) -> str:
        """Optional specific instructions to append to the system prompt."""
        return ""

    @abstractmethod
    def build_proposal(self, arguments: Dict[str, Any], context: Dict[str, Any]) -> Dict[str, Any]:
        """Process the LLM's function call and return the proposal dictionary."""
        pass
