To run the server:
```bash
docker build -t backend .
docker run -p 8000:8000 backend
```

AI providers use the Strategy pattern. `ai/ai.py` defines the abstract `ai`
class with provider methods `generate` and `extract_response`;
`ai/Gemini.py` implements both using Google's `google-genai` SDK. The SDK handles
HTTP requests, authentication headers, model-name handling, and typed response decoding; the adapter
retains application errors and checks for blocked, incomplete, or invalid proposals.
The base class also owns the eight concrete tool
methods, document validation, proposal formatting, and `respond` orchestration.
`function_declarations` provides fresh schemas for each request, while
`function_handlers` dispatches to bound instance methods so subclasses can
override tool behavior. The former `ai/functions.py` module has been removed.
`AIResponse` contains text and structured function calls. The `ai_strategy` in
`ai/routes.py` defaults to `Gemini()` and can be replaced with another provider.
Gemini loads `GEMINI_API_KEY` and optional `GEMINI_MODEL` from the backend `.env`.
Credentials stay on the server.
Install backend dependencies with `python -m pip install -r requirements.txt`.

All AI queries (normal replies and every function call) have a five-second
deadline in the browser and backend. Gemini's network timeout is also five
seconds (`HttpOptions.timeout=5000` milliseconds). The separate
`X-Server-Timeout` header is set to 10 seconds because Gemini rejects shorter
server deadlines; this does not extend the browser or backend deadline.
SDK retries are disabled to
avoid extending that deadline, and each request closes its SDK client.
A timeout returns HTTP 504; the chatbot restores the original prompt,
shows an error, and immediately allows editing or retrying. Late replies are
ignored and cannot apply changes or interrupt a newer request.

The authenticated `POST /ai/chat` endpoint replaces `/ai/world` and `/ai/entity`.
It accepts an exact user prompt, current document context, and optional history:
```json
{
  "prompt": "Rewrite only the History section",
  "context": {
    "page": "/worlds/42/edit",
    "world": {
      "id": "42",
      "title": "Moonsea",
      "genre": "Fantasy",
      "tags": ["Magic"],
      "description": "## History\nOld lore.\n\n## Culture\nMemory bells."
    }
  },
  "history": []
}
```
Context may contain `world`, `entity`, both, or neither. An entity document uses
`name`, `entity_type`, `tags`, `description`, and optional `id`. Every request
sends the latest full description, including World Lore & Codex when available.
The shared `ai.prepare_prompt` includes this context in every user message for
normal queries and all eight functions. In particular, `update_entity` receives the
complete current entity description and is instructed to revise it while keeping
established details unless the user requests otherwise.
Both patch functions use that current editor content, including unsaved edits,
as the source for the original section. The prompt explicitly gives this content
precedence over older descriptions in conversation history. Entity patches also
receive the current world lore when available; context is not repeated in replies.
History contains up to 12 `{role: "user" | "assistant", content: string}` entries.

The `ai` base class declares eight functions for Gemini to choose in `AUTO` mode
(at most six calls in a single response):

SDK automatic function execution is disabled. The model selects the function;
the application prepares its proposal for the existing Accept/Append workflow.

| Function | Arguments |
| --- | --- |
| `create_world` | `title`, `genre`, `tags`, `description` |
| `create_entity` | `name`, `entity_type`, `tags`, `description`, `relations` (new relationship arguments) |
| `patch_world`, `patch_entity` | `section`, `replacement_section` |
| `update_world` | Only changed world fields |
| `update_entity` | Only changed entity fields |
| `relation_creation` | `other_entity_id`, `relation_type`; optional `directed`, `direction` (`outgoing`/`incoming`), `color` (`#RRGGBB`) |
| `relation_update` | `relation_key`; only changed `relation_type`, `directed`, or `color` |

Entity detail and editor pages also provide `context.relation`: `world_id`, optional
`entity_id` (absent for new entities), `entities` with the other active same-world
entity IDs/names/types, and `relations` with the current saved and unsaved edge
drafts. Each edge has a stable `key`, optional `relation_id`, `other_entity_id`,
`relation_type`, `directed`, `direction`, and hex `color`. The eligible entity list
is paginated using a fixed world version and a five-second loading deadline.
The AI receives this context alongside the full current entity and world lore.
It must choose IDs/keys from that context or ask for clarification.

`create_entity` bundles its relationships into one reviewable entity proposal.
When same-world entity choices exist, at least one relationship is required;
the first entity in an empty world uses `relations: []`. Accept/Append applies
the entity and all bundled relationships together after validating the entire
bundle. Navigating to a new entity form preserves the bundle, so relationships
attach to the new entity rather than the previously viewed one. World detail
and edit pages also supply available entity choices for these requests.

Generated relationship labels must be a single word of **1–5 letters**, such as
`ally`, `rival`, `owns`, or `rules`. The prompt, schemas, and response validation
enforce this limit. Existing longer labels remain valid context and can be
preserved when an update changes only another relationship field.

Relationship proposals use `target: "relation"` and `operation: "create"` or
`"update"`. Their `base` identifies the world, current entity, and original edge
for stale-change checks. Accept adds a new edge or updates the selected edge;
Append retains the original and adds a separate proposed edge. Both actions
update the entity form's relationship drafts, including for unsaved entities.
Saving the form persists them in the existing entity transaction, with server
checks for edit permission, active same-world endpoints, and versioning. Updates
preserve endpoints and direction; `directed` can switch between mutual/directed.
Unknown targets, self-links, stale updates, and identical new edges are rejected.

A patch's `section` is the exact original Markdown section (heading and body),
which must occur exactly once in the current description. Its replacement is
validated without modifying other sections. `patch_world` instructions explicitly
avoid recapping the established world
setting or copying content from other sections into the proposed replacement.
Function handlers validate arguments
and return proposals; they never execute database writes. Multiple calls become
separate proposals. If Gemini returns text instead, the endpoint returns a normal
Markdown answer with no change controls. Unknown or malformed calls are rejected.

Responses are `{response: string, proposals: []}`. Each proposal contains
`function`, `target`, `operation`, `arguments`, formatted Markdown `content`, and
its original document or relationship `base`. The chatbot displays world creation fields in
Title / Genre / Tags / Description order; patches display only updated content.

Every proposal has **Accept this change** and **Append this change** buttons.
Accept replaces proposed fields, or just the specified section. Append retains
existing text and adds the proposed description/section, merges tags, and fills
only blank metadata fields. Changes made since a proposal was generated are
protected from stale replacement. Applying a proposal updates a form draft;
saving still uses the existing authenticated creation/edit form. Proposals can
open the appropriate form from detail pages or create a world from other pages.
Entity creation needs an existing world. There is no automatic template autofill.
On the home page, explicit entity-creation prompts immediately display
"You need to create a world first." and retain the prompt without starting an
AI request. The backend rejects any `create_entity` call from the home page, including other request phrasings
recognized by the model. Questions and world-creation requests remain available.

The chatbot is mounted once in `MainLayout`. Existing forms supply context and
handlers through `useAIEditor`; detail pages supply read context. General pages
support normal queries without a world/entity request-type switch.

Run regression tests:

```bash
# From backend/, with the backend virtual environment activated:
python -m unittest tests.test_ai_base tests.test_gemini tests.test_ai tests.test_database_pool
# Entire backend suite, from backend/:
python -m unittest discover -s tests
# Alternatively, from the repository root:
backend/.venv/bin/python -m unittest discover -s backend/tests
# From frontend/:
node --test tests/aiChanges.test.mjs
```

Backend test coverage is organized by responsibility:

| Backend file | Tests | Main checks |
| --- | --- | --- |
| `ai/ai.py` | `tests/test_ai_base.py` | Abstract contract, schemas, field boundaries, all eight tools, relationship validation, proposal formatting, section preservation, complete prompt context, and response dispatch |
| `ai/Gemini.py` | `tests/test_gemini.py` | Standard `.env` loading, environment precedence, credentials, request payloads, five-second network timeout, provider errors, and text/function response parsing |
| `ai/routes.py` | `tests/test_ai.py` | Authentication, request validation, current context, normal replies, all tool routes, service/body deadlines, retries, concurrent requests, and ASGI integration |
| `database/database.py` (connection-pool fix) | `tests/test_database_pool.py` | Replacing stale connections, preserving transaction mode, and avoiding retries of application writes |

`ai/__init__.py` contains only the package docstring; importing the AI classes
in these tests exercises package initialization. The removed `endpoint/ai.py`
and `ai/functions.py` behavior is covered in its current locations above.
Test files are exercised by running the suite, rather than by tests of tests.
The AI tests exercise the real SDK with mocked HTTP transport, authentication storage, and logging and use fake
keys. The `.env` tests use temporary files and restore the process environment.

Provider reference: [Google Gen AI Python SDK](https://googleapis.github.io/python-genai/).

## World comments

Comments reuse `worlds_comments` and the cookie-session authentication used by
world endpoints, including guest sessions for read access. The endpoints are:

- `GET /worlds/{world_id}/comments`: current world viewers can read all comments,
  oldest first, with author information included.
- `POST /worlds/{world_id}/comments`: authenticated viewers submit `{content, reply_to?}`;
  ownership always comes from their session. Returns 201 and `{comment}`.
- `PATCH /comments/{comment_id}`: only the author can submit `{content}`.
- `DELETE /comments/{comment_id}`: the author or world creator can delete.

Discussions belong to the world across all versions. The existing `comment`
column is exposed as `content` in the API and rendered as plain text. TEXT has
no existing length limit. Empty/whitespace content is rejected by the API and
database. World deletion cascades; user deletion retains comments with a null
author, displayed as “Deleted user”, matching the existing schema. The legacy
`parent_comment` column is migrated to nullable `reply_to`, a self-referencing
BIGINT foreign key with `ON DELETE SET NULL`. Deleting a parent preserves its
replies as top-level comments; their descendants retain their relationships.
Authors cannot cascade-delete other users' comments. The deletion confirmation
explains this behavior.

There is no separate migration runner. Apply `database/schema.sql` through the
existing schema provisioning process before deploying. Its idempotent ALTER adds
the content constraint to existing tables too; existing blank comments must be
resolved before it can validate. The existing world/time and author indexes are
reused. No deployed database is changed by editing the schema file.

Run comment endpoint/session tests from the repository root:

```bash
backend/.venv/bin/python -m unittest discover -s backend/tests -p test_comments.py
```

Optional real PostgreSQL tests create and drop a unique schema in a dedicated
test database. They never use the application's `DATABASE_URL`:

```bash
OPENWORLD_TEST_DATABASE_URL='host=/path/to/local/socket dbname=test_database' \
  backend/.venv/bin/python -m unittest discover -s backend/tests -p test_comments_database.py
```

Frontend permissions, safe rendering, form validation and list updates are covered
by `node --test tests/comments.test.mjs tests/commentInteractions.test.mjs` from `frontend/`.


Comment likes use authenticated `POST /comments/{comment_id}/like` and
`DELETE /comments/{comment_id}/like`. Both are idempotent, require current world
view access, and return `like_count` and `liked_by_current_user`. Comment list,
create and edit responses include these fields alongside author details in one
query. Guest sessions can read public discussions but cannot mutate likes.
Apply `database/schema.sql` before deploying these endpoints: it creates the
`comments_likes` junction table with a composite primary key, cascading foreign
keys and a timestamp using the existing schema provisioning process. Comment
row locks serialize like/unlike/delete operations; the primary key also protects
against duplicate likes at the database level. `worlds_comments.like_count` is
stored as a nonnegative BIGINT with default zero. An insert/delete trigger updates
it atomically only when a like row changes, including cascading user deletion,
without changing the comment's edit timestamp. The schema upgrade backfills
existing likes and can be reapplied safely. Reads use this column plus an indexed
existence check for the session user's like; the API response shape is unchanged.

The frontend uses the shared username-initial profile avatar (no image-upload or
avatar URL fields exist), reusable `formatRelativeTime`, and compact comment
controls. Like counts update on API confirmation; failed requests leave the prior
state intact and show a retryable inline error. Counts refresh on load and local
mutations; other viewers' likes are not pushed in real time.


Replies use the existing `POST /worlds/{world_id}/comments` endpoint with optional
`reply_to` (null for top-level comments). The parent must exist in that world;
missing parents return 404, invalid IDs and cross-world parents return 400, and
existing authenticated world-view access checks apply. A key-share lock protects
reply insertion against concurrent parent deletion. List/create/edit responses
include `reply_to`; editing does not change the parent. No additional fetches or
separate reply model are used.

`buildCommentTree` indexes the flat feed in O(n), preserving sibling order and
promoting missing/invalid parents or legacy cycles to roots. `CommentItem`
recursively renders the same controls at every depth. Direct reply counts and
expand/collapse state are local; successful replies update the flat comment state,
close the reused inline `CommentForm`, and expand the parent. Indentation increases
by 12px on mobile and 40px on desktop, capped at six visual levels; replies can still
nest beyond that. ActiveTab handling remains unchanged.


The comment UI keeps one flat comment list in `useComments` and derives its tree
in `CommentsSection`. Mutation responses/error handling are shared; each action
updates only its own fields. `CommentItem` receives a tree node, current user,
owner ID and actions, with one local form/modal mode, one pending-action guard,
and local collapse state. Edit and reply use the same `CommentForm` configuration;
its explicit mode controls labels and submission behavior. Backend create/edit
requests share one body parser; the routes, permissions and schema are unchanged.
