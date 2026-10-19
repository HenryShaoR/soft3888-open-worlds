"""Repair model-generated newline escapes without decoding arbitrary text."""

import re


# Leave code samples, URLs and Windows paths literal. In particular, a quoted
# example of \\n inside code must not turn into an actual newline.
_LITERAL = re.compile(
    r"(?P<fence>^ {0,3}(?P<marker>`{3,}|~{3,})[^\n]*\n"
    r"[\s\S]*?(?:^ {0,3}(?P=marker)[ \t]*(?=\n|\\+(?:r\\+n|n)|$)|\Z))"
    r"|(?P<ticks>`+)[\s\S]*?(?P=ticks)"
    r"|(?:https?|ftp)://[^\s<>`\\]+"
    r"|\b[A-Za-z]:\\[^\s<>`]+",
    re.MULTILINE,
)
_NEWLINE = re.compile(r"\\+(?:r\\+n|n)")


def normalize_ai_markdown(text: str) -> str:
    """Convert literal \\n / \\\\n and escaped CRLF in AI prose to line breaks.

    This deliberately does not JSON-decode the text or interpret other escapes.
    Call only for generated text, never user input or proposal base snapshots.
    """
    parts = []
    start = 0
    for match in _LITERAL.finditer(text):
        parts.append(_NEWLINE.sub("\n", text[start:match.start()]))
        parts.append(match.group())
        start = match.end()
    parts.append(_NEWLINE.sub("\n", text[start:]))
    return "".join(parts)


def normalize_generated_arguments(arguments):
    """Normalize only generated Markdown fields, before tool validation."""
    if not isinstance(arguments, dict):
        return arguments
    result = dict(arguments)
    for field in ("description", "replacement_section"):
        if isinstance(result.get(field), str):
            result[field] = normalize_ai_markdown(result[field])
    if isinstance(result.get("entities"), list):
        result["entities"] = [normalize_generated_arguments(entity) for entity in result["entities"]]
    return result


def normalize_ai_proposal(proposal: dict) -> dict:
    """Read older saved proposals without modifying their matching context."""
    result = dict(proposal)
    if isinstance(result.get("content"), str):
        result["content"] = normalize_ai_markdown(result["content"])
    if "arguments" in result:
        result["arguments"] = normalize_generated_arguments(result["arguments"])
    if isinstance(result.get("relationships"), list):
        result["relationships"] = [normalize_ai_proposal(item) if isinstance(item, dict) else item
                                   for item in result["relationships"]]
    return result
