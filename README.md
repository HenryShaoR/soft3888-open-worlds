# OpenWorld

**OpenWorld** is an AI-powered collaborative worldbuilding platform designed for fiction authors, game designers, and tabletop RPG creators to build, connect, and expand rich fictional universes.

## System Architecture

The application pairs an asynchronous **FastAPI** backend with a **React 19** and **Vite** TypeScript frontend:

- **Backend**: FastAPI, PostgreSQL with connection pooling (`psycopg_pool`), Redis for sliding-window session management and multi-tier rate limiting, and S3-compatible object storage (AWS S3 / Cloudflare R2) with Pillow validation.
- **Frontend**: React 19, TypeScript, Vite, and `@mdxeditor/editor` for rich Markdown/MDX lore authoring.
- **AI Integration**: Google Gemini (`google-genai` SDK) with dynamic Function Calling schemas generated from Pydantic models, plus optional OpenAI image generation.

## Key Features

- **Interactive AI Proposal Engine**: Non-destructive Gemini tool-calling workflows (`create_world`, `create_entity`, `batch_relation_creation`, `patch_world`) that return structured proposals for user review, editing, or batch acceptance.
- **Entity Knowledge Graphs**: Directed and non-directed semantic relationships across characters, factions, locations, and lore artifacts, with automated deduplication and graph validation.
- **Snapshot Version Control**: Granular versioning across worlds (`/worlds/{id}/versions`) and entities (`/entities/{id}/versions`) with one-click rollback (`/revert`) and optimistic concurrency tokens.
- **Collaborative Workspaces**: Role-based access control with in-app notifications for collaborator invitations, review requests, and permissions.
- **MDX Lore Studio**: Rich Markdown/MDX authoring with live preview and interactive components.

## Setup & Running

### Environment Configuration

Copy the example environment files and fill in your credentials:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Key `backend/.env` variables include `DATABASE_URL`, `REDIS_URL`, `RESEND_API_KEY`, `S3_*`, `GEMINI_API_KEY`, and `CORS_ALLOWED_ORIGINS` (comma-separated origins; defaults to `http://localhost:5173,http://127.0.0.1:5173`).

### Development

Start the backend (Docker Compose with Redis) and frontend (Vite dev server) together:

```bash
make -j2
```

Individual targets:

- `make backend` — start Redis and the FastAPI backend container
- `make frontend` — install dependencies and start the Vite dev server
- `make clean` — stop containers, remove volumes, and clean build markers

### Testing & Linting

```bash
make test          # Run backend tests, frontend tests, lint, and production build
make test-backend  # Run self-contained backend unittest suite (in-memory fakes)
make test-frontend # Run frontend Node tests
make lint          # Run ESLint on frontend
```
