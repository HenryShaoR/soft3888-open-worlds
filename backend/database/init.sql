CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
    user_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username        TEXT NOT NULL UNIQUE,
    email           TEXT NOT NULL UNIQUE,
    password        TEXT NOT NULL,

    phone           TEXT UNIQUE,
    dob             DATE,

    first_name      TEXT,
    last_name       TEXT,

    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS api_logs (
    log_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id         BIGINT REFERENCES users(user_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,

    url             TEXT NOT NULL,
    payload         JSONB,

    status_code     SMALLINT,
    response        JSONB,

    ip_address      INET
);

CREATE TABLE IF NOT EXISTS worlds (
    world_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name            TEXT NOT NULL,
    description     TEXT NOT NULL,  -- Markdown
    genre           TEXT NOT NULL,
    tags            JSONB NOT NULL, -- JSON array of strings
    image_url       TEXT,
    is_private      BOOLEAN NOT NULL,
    creator_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,

    views           BIGINT NOT NULL DEFAULT 0,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS versions (
    -- Each version only records the changed entities/relations, NOT the entire world
    version         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,

    version_name    TEXT NOT NULL,  -- e.g. "v1.0"
    notes           TEXT,           -- Markdown

    edited_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    edited_by       BIGINT REFERENCES users(user_id) ON DELETE SET NULL,

    UNIQUE (world_id, version_name)
);

CREATE TABLE IF NOT EXISTS entities (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    entity_id       UUID NOT NULL DEFAULT gen_random_uuid(),  -- Same across versions

    version         BIGINT NOT NULL REFERENCES versions(version),

    name            TEXT NOT NULL,   -- Must be unique within the same world at the time of creation
    description     TEXT NOT NULL,   -- Markdown
    tags            JSONB NOT NULL,  -- JSON array of strings
    images          JSONB NOT NULL,  -- JSON array of {"url": string, "caption": string, "alt": string}
    entity_type     TEXT NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,  -- inactivate requires update in entities_relations

    PRIMARY KEY (world_id, entity_id, version)
);

CREATE INDEX IF NOT EXISTS entities_world_entity_version_idx
    ON entities (world_id, entity_id, version DESC);

CREATE TABLE IF NOT EXISTS entities_relations (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    entity_1        UUID NOT NULL,
    entity_2        UUID NOT NULL,

    version         BIGINT NOT NULL REFERENCES versions(version),

    relation_type   TEXT NOT NULL,
    directed        BOOLEAN NOT NULL DEFAULT FALSE,
    color           INTEGER NOT NULL, -- RGB, the color of the line/text of the edges

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,  -- inactive if either entity is inactive or relation is inactive

    PRIMARY KEY (world_id, entity_1, entity_2, version, relation_type)
);

CREATE INDEX IF NOT EXISTS relations_world_entities_version_idx
    ON entities_relations (world_id, entity_1, entity_2, version, relation_type DESC);

CREATE TABLE IF NOT EXISTS worlds_likes (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_collaborators (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_comments (
    comment_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    world_id        BIGINT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,

    comment         TEXT NOT NULL,  -- Markdown

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
