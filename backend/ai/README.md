# AI module

`POST /ai/chat` accepts `{prompt, context, history}` and returns either a Markdown
`response` or reviewable `proposals`. Tools prepare proposals; the user's chosen
action determines whether to save immediately or open an editor:

- World creation: Accept creates the world and navigates to its viewing page.
  Edit opens the world creation form with the AI fields prefilled.
- Entity creation, including each batch card: Accept creates the entity immediately
  in the current world. Edit opens a prefilled entity creation form, including any
  bundled relationships. Accept All creates the remaining entities in the batch.
- Relationship creation, including batch cards: Accept creates the relationship
  immediately, including when an entity editor is open. Edit opens the proposal's
  related entity editor with the relationship fields prefilled. Accept All creates
  the remaining relationships sequentially. Existing relationship updates also
  offer Accept and Edit.
- Only `patch_world`, `patch_entity`, `update_world`, and `update_entity` omit Edit.
  Accept applies their fields or section replacements to the editor draft, which
  the user then saves. Stale-edit checks and field limits remain enforced.

Conversation history records `accept` or `edit`; Append remains unsupported.

`batch_relation_creation` proposes 2–50 new relationships between existing entities
in the current world. Each entry specifies `source_entity_id` and `other_entity_id`;
`direction` is relative to the source. This works on world pages without an open
entity and supports connections between other entities while an entity is open.
Omitting `source_entity_id` retains the current-entity behavior, including unsaved
drafts. A school such as Hogwarts must exist as an entity to be a relationship
endpoint; the world title alone is not an entity ID.

Each entry becomes a standard `relation_creation` proposal with the source ID in
`base.entity_id` and its own Accept Change action. Every card includes a shared
`batch_id`, a zero-based `batch_index`, and `batch_count`, matching entity batches.
The widget displays collapsible relationship cards with one Accept All button at
the bottom, including when a conversation is reloaded. Accept uses these endpoints
when calling `POST /worlds/{world_id}/relations`. Edit uses the source entity's
editing route, even when the proposal was generated from a world page or another
entity's page. Existing version checks still apply. World pages supply entity choices
and existing relationships from the displayed version. The batch validates both
endpoints, duplicate/reversed mutual links, and each entity's 50-relationship limit
before returning any proposals. Labels remain limited to five letters (for example,
`in` for a house belonging to a school, and `ally` or `rival` between houses).

Accept All skips proposals already accepted or opened for editing, saves the rest
sequentially with the existing version-token chaining, and stops on the first
failure. Each creation card retains its own Accept and Edit actions. An unsaved
source entity must be saved before its relationship can be created immediately.

The relationship tool guidance explicitly requires each mutual pair once, using
the smaller ID as source and `directed=false` for ally/rival. Membership links use
`directed=true`. It tells the model to check the whole array for exact and reversed
duplicates and skip existing links before returning. Server validation still
rejects duplicate proposals if the model violates these instructions.

Use `relation_creation` for one connection; its older single-object and `relations`
array arguments remain supported. Do not combine it with a batch call in one
response. New entity drafts bundle relationships in `create_entity.relations` or
each `create_entities` entry instead of separate relationship calls.

Example function arguments (assuming these IDs exist in the current world):

```json
{
  "name": "batch_relation_creation",
  "args": {
    "relations": [
      {"source_entity_id": 2, "other_entity_id": 1, "relation_type": "in", "directed": true},
      {"source_entity_id": 2, "other_entity_id": 3, "relation_type": "rival"}
    ]
  }
}
```

## Responsibilities

- `schemas.py`: strict Pydantic models for requests, nested world/entity/relationship
  context, chat history, function calls and tool arguments. Editor context permits
  unfinished fields and legacy relationship labels; generated changes enforce the
  relevant field limits. Partial updates reject explicit nulls and unknown fields.
- `tools/base.py`: the `AITool` command contract, argument validation, and shared
  document proposal/patch behavior. Tools own their preconditions and guidance.
- `tools/world.py`, `tools/entity.py`, `tools/relation.py`: the world, entity, and relationship commands.
  Entity creation bundles relationships belonging to the new draft.
- `tools/__init__.py`: `default_tools()` is the explicit registration point.
- `provider.py`: the shared abstract `AIProvider`, provider-neutral `AIResponse`,
  and `ChatAIProvider` for chat prompt assembly and command dispatch. It contains no world/entity/relationship rules.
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
   when needed. `execute` returns a proposal dictionary or list, never a database write.
3. Register an instance in `default_tools()` and add command tests.

No provider or route changes are required to register another command. A new
proposal type may also need support in the frontend's Accept/Edit handlers.

## Compatibility and verification

Request parsing intentionally stays inside the authenticated route's timeout,
rather than letting FastAPI read the body before invoking the route. Pydantic
performs all structural validation; invalid payloads retain the existing HTTP 400
`{"error": "..."}` contract. Invalid model arguments return 502; unavailable or
ambiguous document targets return 422. Patch tools accept either a unique Markdown
heading (resolved to its entire section and subsections) or an original passage.
Whitespace-only copying differences are tolerated; duplicate or changed passages
are rejected. Proposals always contain the exact original editor text so the
frontend can still reject stale edits when accepting a change.

Timeout responses remain 504, with the configured 60-second browser/backend
deadline. Gemini 500/502/503 responses are retried once after a short delay, using
only the remaining network time budget. Authentication, quota, invalid-input and
timeout errors are not retried. Server logs include only the provider HTTP status. Gemini's separate server deadline remains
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
route consumes `generate(prompt, context, system_prompt=...)` directly.
`ChatAIProvider(AIProvider)` owns tools, history and `respond()`; Gemini inherits
that chat-specific class. Chat generation still accepts optional `functions`
and `history`, while image generation does not. Gemini behavior is unchanged.

Set these server-only values in `backend/.env` (the template is
`backend/.env.example`):

```dotenv
OPENAI_IMAGE_API_KEY=sk-proj-your-openai-image-api-key
OPENAI_IMAGE_MODEL=gpt-image-2.5-sunburst
OPENAI_IMAGE_QUALITY=low
```

The provider reads the model and quality from the environment for each request,
`OPENAI_IMAGE_MODEL` is required, and quality defaults to `low`. `.env.example` documents configuration;
it is not loaded as a credentials file. No additional dependency is needed: the
adapter uses `httpx` and the
[OpenAI Images API](https://developers.openai.com/api/reference/resources/images/methods/generate).
It requests one 1536×1024 WebP image, with a 180-second generation deadline and no
automatic retries.

Authenticated, non-guest clients can call `POST /ai/images/generate` with:

```json
{"title":"Moonsea", "description":"A city beneath twin moons.", "additional_input":"Watercolor, violet dusk, no people."}
```

`additional_input` is required for image generation, must contain non-whitespace
text, and is limited to 2,000 characters. The backend
writes the cover-art prompt and appends this art direction. The context contains
only the world title and description (up to 12,000 characters).

The route validates input, limits each user to five generation attempts per hour
using Redis, sanitizes/compresses the image, stores it in S3 and registers it in
the images table. It returns `{s3_key, image_url, image_hash}` using the same shape
as `/images/upload`. PostgreSQL, Redis and S3 must be configured. Provider and
storage failures return safe `{error}` messages without upstream response text.

The AI Generation textarea supplies art direction. “Generate Cover” requires a
nonblank prompt and sends the current title and first 12,000 lore characters, excluding untouched
starter lore. A popup previews the result. “Accept this Cover Image” applies its
storage key and URL to the draft; “Reject this Cover Image”, closing the popup,
or Escape leaves the existing cover untouched. The world is saved separately;
neither a prompt nor a cover image is required to create or save it.
Rejected images are not attached to the world; like unused uploads, they remain
in image storage. While generation runs, duplicate requests, cover edits, reset
and submission are blocked. Failures preserve the current cover.
