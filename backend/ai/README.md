# AI module

`POST /ai/chat` accepts `{prompt, context, history}` and returns either a Markdown
`response` or reviewable `proposals`. Tools never save changes. The existing
Accept/Append workflow and function names remain unchanged.

## Responsibilities

- `schemas.py`: strict Pydantic models for requests, nested world/entity/relationship
  context, chat history, function calls and tool arguments. Editor context permits
  unfinished fields and legacy relationship labels; generated changes enforce the
  relevant field limits. Partial updates reject explicit nulls and unknown fields.
- `tools/base.py`: the `AITool` command contract, argument validation, and shared
  document proposal/patch behavior. Tools own their preconditions and guidance.
- `tools/world.py`, `tools/entity.py`, `tools/relation.py`: the eight commands.
  Entity creation bundles relationships belonging to the new draft.
- `tools/__init__.py`: `default_tools()` is the explicit registration point.
- `provider.py`: the abstract `AIProvider`, provider-neutral `AIResponse`, prompt
  assembly and command dispatch. It contains no world/entity/relationship rules.
- `gemini.py`: Google SDK transport, schema formatting, response extraction and
  safe provider error mapping. The lowercase filename follows Python naming conventions.
- `routes.py`: authentication, Pydantic request parsing, timeouts and HTTP errors.
- `exceptions.py`: safe application errors shared by providers and tools.

Pydantic generates each tool's JSON Schema. The Gemini adapter passes it through
the SDK's `FunctionDeclaration.parameters_json_schema`, preserving nested models
and constraints without a custom reference-inlining implementation. See the
[Google Gen AI SDK reference](https://googleapis.github.io/python-genai/genai.html#genai.types.FunctionDeclaration).

## Adding a tool

1. Define its argument model in `schemas.py` using `AISchema`.
2. Implement an `AITool` subclass with `name`, `description`, `arguments_model`
   and `execute(arguments, context)`. Add `system_prompt_guidance` and preconditions
   when needed. `execute` returns a proposal dictionary, never a database write.
3. Register an instance in `default_tools()` and add command tests.

No provider or route changes are required to register another command. A new
proposal type may also need support in the frontend's Accept/Append handlers.

## Compatibility and verification

Request parsing intentionally stays inside the authenticated route's timeout,
rather than letting FastAPI read the body before invoking the route. Pydantic
performs all structural validation; invalid payloads retain the existing HTTP 400
`{"error": "..."}` contract. Invalid model arguments return 502; unavailable or
ambiguous document targets return 422. Timeout responses remain 504, with a
five-second browser/backend deadline and five-second SDK network timeout. Gemini's
separate server deadline remains at least ten seconds to avoid its deadline rejection.

From the repository root:

```sh
backend/.venv/bin/python -m unittest discover -s backend/tests -p 'test_ai*.py'
backend/.venv/bin/python -m unittest discover -s backend/tests -p 'test_gemini.py'
node --experimental-strip-types --test frontend/tests/aiChanges.test.mjs
```

AI tests use fake credentials and mocked SDK HTTP transport. They do not call Gemini.
