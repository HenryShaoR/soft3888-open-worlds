# AI module

`POST /ai/chat` accepts `{prompt, context, history}` and returns either a Markdown
`response` or reviewable `proposals`. Tools never save changes. The existing
Accept/Append workflow and function names remain unchanged.

`relation_creation` accepts a `relations` array, allowing multiple relationships
in a single function call. Each entry becomes a separate reviewable proposal with
its own Accept/Append actions. Older single-relationship arguments remain valid.
The batch must contain unique relationships using valid same-world targets and fit within the entity's
50-relationship limit; labels remain limited to five letters. New entity drafts
continue to bundle multiple relationships in `create_entity.relations`.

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
ambiguous document targets return 422. Patch tools accept either a unique Markdown
heading (resolved to its entire section and subsections) or an original passage.
Whitespace-only copying differences are tolerated; duplicate or changed passages
are rejected. Proposals always contain the exact original editor text so the
frontend can still reject stale edits when accepting or appending a change.

Timeout responses remain 504, with the configured 60-second browser/backend
deadline. Gemini 500/502/503 responses are retried once after a short delay, using
only the remaining network time budget. Authentication, quota, invalid-input and
timeout errors are not retried. Server logs include the provider HTTP status,
without credentials or prompt content. Gemini's separate server deadline remains
at least ten seconds to avoid its deadline rejection.

From the repository root:

```sh
backend/.venv/bin/python -m unittest discover -s backend/tests -p 'test_ai*.py'
backend/.venv/bin/python -m unittest discover -s backend/tests -p 'test_gemini.py'
node --experimental-strip-types --test frontend/tests/aiChanges.test.mjs
```

AI tests use fake credentials and mocked SDK HTTP transport. They do not call Gemini.

## World cover generation

`OpenAIImageProvider(AIProvider)` implements `generate()` and `extract_response()`
with `AIImageResponse`, an `AIResponse` subtype carrying image bytes. The image
route consumes `generate()` directly; `respond()` remains the text/tool chat
orchestrator. Gemini chat configuration and behavior are unchanged.

Set these server-only values in `backend/.env` (the template is
`backend/.env.example`):

```dotenv
OPENAI_IMAGE_API_KEY=sk-proj-your-openai-image-api-key
OPENAI_IMAGE_MODEL=gpt-image-2.5-sunburst
OPENAI_IMAGE_QUALITY=low
```

The provider reads the model and quality from the environment for each request,
with the same defaults when omitted. `.env.example` documents configuration;
it is not loaded as a credentials file. No additional dependency is needed: the
adapter uses `httpx` and the
[OpenAI Images API](https://developers.openai.com/api/reference/resources/images/methods/generate).
It requests one 1536×1024 WebP image, with a 180-second generation deadline and no
automatic retries.

Authenticated, non-guest clients can call `POST /ai/images/generate` with:

```json
{"title":"Moonsea", "description":"A city beneath twin moons.", "additional_input":"Watercolor, violet dusk, no people."}
```

`additional_input` is optional and limited to 2,000 characters. The backend
writes the cover-art prompt and appends this art direction. The context contains
only the world title and description (up to 12,000 characters).

The route validates input, limits each user to five generation attempts per hour
using Redis, sanitizes/compresses the image, stores it in S3 and registers it in
the images table. It returns `{s3_key, image_url, image_hash}` using the same shape
as `/images/upload`. PostgreSQL, Redis and S3 must be configured. Provider and
storage failures return safe `{error}` messages without upstream response text.

“Dream up a Cover” expands an optional art-direction textarea. “Generate Cover”
sends the current title and first 12,000 lore characters, excluding untouched
starter lore. A popup previews the result. “Accept this Cover Image” applies its
storage key and URL to the draft; “Reject this Cover Image”, closing the popup,
or Escape leaves the existing cover untouched. The world is saved separately.
Rejected images are not attached to the world; like unused uploads, they remain
in image storage. While generation runs, duplicate requests, cover edits, reset
and submission are blocked. Failures preserve the current cover.

### Image-generation diagnostics

An upstream failure returns `{error, diagnostics}` and logs the same diagnostic
object as one JSON line. Diagnostics include a local diagnostic ID, OpenAI's
`x-request-id`, upstream status/code/type/parameter, a redacted provider message,
model/quality/size/format, and the assembled prompt's character count and SHA-256.
Raw credentials, request headers, and the assembled prompt are not included.
Known input strings and API keys echoed in provider messages are redacted before
truncation. Non-JSON error bodies are not exposed. The frontend keeps a selectable
“Error details for troubleshooting” panel below the generation input.

These details report what the provider returned; they do not infer which words
triggered moderation. Changing additional art direction still includes the world
context in the request. A generic provider rejection may not explain its trigger.
