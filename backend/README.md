# OpenWorld backend

FastAPI service for worlds, entities, relationships, comments, accounts, and AI
assistance. PostgreSQL stores application data; Redis stores sessions and cache
entries. Image uploads use S3-compatible storage, and account email uses SMTP.

## Configuration

Copy [`.env.example`](.env.example) to `backend/.env` and configure the services
before starting the server. Keep credentials out of version control.

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string; use `redis://redis:6379/0` with Compose |
| `S3_*` | Image storage credentials, region, bucket, and endpoint |
| `GMAIL_*` | SMTP credentials and sender configuration |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI credentials and optional model override |
| `HTTPS_CONNECTION` | Secure session cookies; enable when serving over HTTPS |
| `IP_RATE_LIMIT_*`, `EMAIL_RATE_LIMIT_*` | Request and email rate limits |

See the example file for individual settings and defaults.

## Run the server

From the repository root:

```bash
make backend
```

This builds the backend container and starts it with Redis. PostgreSQL is an
external dependency and must be reachable through `DATABASE_URL`. The Compose
configuration exposes the API at `http://localhost:8000`. When connecting from a
container to PostgreSQL on the host, use `host.docker.internal` as the hostname.

For local development without the backend container:

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn main:app --reload --port 8000
```

Local development still requires PostgreSQL and Redis. Use service addresses
reachable from the host in `backend/.env`.

`GET /health` reports PostgreSQL and Redis connectivity. Interactive API docs
are available at `/docs`.

## Database setup and upgrades

For a new database, apply [database/schema.sql](database/schema.sql):

```bash
psql "<database-url>" -v ON_ERROR_STOP=1 -f backend/database/schema.sql
```

For an existing database, apply the SQL files in
[database/migrations](database/migrations) in numeric order before starting the
updated application:

```bash
(
  for migration in backend/database/migrations/*.sql; do
    psql "<database-url>" -v ON_ERROR_STOP=1 -f "$migration" || exit 1
  done
)
```

Run these commands from the repository root, replacing `<database-url>` with the
target PostgreSQL connection string. Startup does not apply migrations, and
reapplying `schema.sql` does not upgrade existing table definitions. The current
migration files are transactional and safe to reapply.

Migration `004_comment_versions.sql` adds comment version columns and fills
missing values with each world's latest version at migration time. It preserves
existing version values and timestamps. Worlds without a version retain null
metadata; rerun the migration after adding a version to fill those values.

## Tests

Install the backend dependencies in `backend/.venv` using the commands above.
From the repository root:

```bash
make test
```

This runs all backend and frontend tests, frontend lint, and a production build.
Frontend checks require Node.js 24 and npm.

To run one suite:

```bash
make test-backend
make test-frontend
```

The backend runner provisions a temporary PostgreSQL database using installed
server tools (`initdb` and `pg_ctl`), or Docker if those tools are unavailable.
Docker must be running for that fallback. The runner sets the test database URL
and removes the database after the run. It does not use the application database.
Missing prerequisites or database startup failures fail the run rather than
skip integration tests. No manual `OPENWORLD_TEST_DATABASE_URL` setup is needed.

## Comment API

Comments belong to a world and are visible across its versions. Requests use
cookie sessions; authorship comes from the session rather than the request body.
Guest sessions may read comments on worlds they can view.

| Method and path | Access and behavior |
| --- | --- |
| `GET /worlds/{world_id}/comments` | World viewers; returns `{comments: [...]}` ordered by creation time and ID |
| `POST /worlds/{world_id}/comments` | Signed-in world viewers; accepts `{content, reply_to?}`, returns `201` and `{comment}` |
| `PATCH /comments/{comment_id}` | Comment author; accepts `{content}`, returns `{comment}` |
| `DELETE /comments/{comment_id}` | Comment author or world owner; returns `{success: true}` |
| `POST /comments/{comment_id}/like` | Signed-in world viewers; toggles their like and returns `{like_count, liked_by_current_user}` |

Content is plain text. Application validation trims it and rejects empty,
whitespace-only, or null-character content. Replies must reference a comment in
the same world. Editing does not change the reply parent. Deleting a parent
preserves its replies as root comments; deleting a world removes its comments.
Comments whose authors have been deleted display as “Deleted user”.

Comment responses include author details, reply parent, timestamps, like count,
and the current user's like state. `created_version`/`created_version_name`
identify the posting version; `updated_version`/`updated_version_name` identify
the last content-edit version. Posting and editing select the latest world
version at save time, independently of the version the client is viewing. Clients
cannot set these fields, and toggling a like does not change them. Creating or
editing a comment on a world without a version returns HTTP 409.

A like request toggles state rather than setting it: two successful requests
restore the original state. Like counts are derived from `comments_likes`.

## AI assistance

`POST /ai/chat` accepts a prompt, current document context, and optional history.
It returns a Markdown response and reviewable change proposals. Proposals do not
write to the database; saving changes uses the world and entity endpoints.

See [AI module documentation](ai/README.md) for request validation, provider
responsibilities, tool registration, and development guidance.

### Linear collaborative versioning

Existing databases require `database/migrations/005_pending_versions.sql` followed
by `database/migrations/006_linear_version_history.sql` before deploying the new
backend. Stop writers during migration. New databases use `database/schema.sql`.

Content mutations now require `If-Match` with the snapshot's
`version_context.write_token`; missing tokens return 428 and stale tokens return
409. Deploy the matching frontend token integration with this backend. See
[the versioning contract](../docs/Collaborative_Editing_Implementation_Plan.md)
for the owner/collaborator rules, response locations, and migration details.

Real PostgreSQL regression tests run with the existing
`OPENWORLD_TEST_DATABASE_URL` test-runner setting, or an explicit
`OPENWORLD_TEST_DSN`. They create and remove isolated schemas and never use the
application's `DATABASE_URL` as their test target.
