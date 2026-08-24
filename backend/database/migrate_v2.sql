-- ============================================================================
-- Migration: Decouple World/Entity/Relation metadata and versioned blobs
-- Safe migration from legacy schema to versioned blob schema
-- Preserves all data in users, worlds, and api_logs
-- ============================================================================

BEGIN;

-- 1. Ensure required extensions exist
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Update api_logs foreign key constraint to NO ACTION
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'api_logs_user_id_fkey' AND table_name = 'api_logs'
    ) THEN
        ALTER TABLE api_logs DROP CONSTRAINT api_logs_user_id_fkey;
    END IF;
END $$;

ALTER TABLE api_logs
    ADD CONSTRAINT api_logs_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE NO ACTION;

-- 3. Create images table
CREATE TABLE IF NOT EXISTS images (
    image_hash      TEXT NOT NULL PRIMARY KEY,
    image_url       TEXT NOT NULL,
    caption         TEXT,
    alt             TEXT,
    uploaded_by     BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. Migrate any existing world cover images into images table
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'worlds' AND column_name = 'image_url'
    ) THEN
        INSERT INTO images (image_hash, image_url, uploaded_by, created_at)
        SELECT DISTINCT
            encode(sha256(w.image_url::bytea), 'hex'),
            w.image_url,
            w.creator_id,
            w.created_at
        FROM worlds w
        WHERE w.image_url IS NOT NULL AND w.image_url != ''
        ON CONFLICT (image_hash) DO NOTHING;
    END IF;
END $$;

-- 5. Create versions table
CREATE TABLE IF NOT EXISTS versions (
    version         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,

    version_name    TEXT NOT NULL,  -- e.g. "v1.0"
    notes           TEXT,           -- Markdown

    edited_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    edited_by       BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,

    UNIQUE (world_id, version_name)
);

-- 6. Generate initial v1.0 version for all existing worlds
INSERT INTO versions (world_id, version_name, notes, edited_at, edited_by)
SELECT
    w.world_id,
    'v1.0',
    'Initial version',
    w.created_at,
    w.creator_id
FROM worlds w
ON CONFLICT (world_id, version_name) DO NOTHING;

-- 7. Create worlds_blobs table
CREATE TABLE IF NOT EXISTS worlds_blobs (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,

    name            TEXT NOT NULL,
    image_hash      TEXT            REFERENCES images(image_hash)   ON DELETE SET NULL,
    description     TEXT NOT NULL,  -- Markdown
    genre           TEXT NOT NULL,
    tags            JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_private      BOOLEAN NOT NULL,

    PRIMARY KEY (world_id, version)
);

-- 8. Migrate existing worlds content to worlds_blobs under v1.0
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'worlds' AND column_name = 'name'
    ) THEN
        INSERT INTO worlds_blobs (world_id, version, name, image_hash, description, genre, tags, is_private)
        SELECT
            w.world_id,
            v.version,
            w.name,
            CASE
                WHEN w.image_url IS NOT NULL AND w.image_url != '' THEN encode(sha256(w.image_url::bytea), 'hex')
                ELSE NULL
            END,
            w.description,
            w.genre,
            COALESCE(w.tags, '[]'::jsonb),
            w.is_private
        FROM worlds w
        JOIN versions v ON v.world_id = w.world_id AND v.version_name = 'v1.0'
        ON CONFLICT (world_id, version) DO NOTHING;
    END IF;
END $$;

-- 9. Drop migrated body columns from worlds (leaving only metadata)
ALTER TABLE worlds DROP COLUMN IF EXISTS name;
ALTER TABLE worlds DROP COLUMN IF EXISTS description;
ALTER TABLE worlds DROP COLUMN IF EXISTS genre;
ALTER TABLE worlds DROP COLUMN IF EXISTS tags;
ALTER TABLE worlds DROP COLUMN IF EXISTS image_url;
ALTER TABLE worlds DROP COLUMN IF EXISTS is_private;

-- 10. Recreate empty child tables with the new schema
DROP TABLE IF EXISTS entities_images CASCADE;
DROP TABLE IF EXISTS entities_blobs CASCADE;
DROP TABLE IF EXISTS entities_relations_blobs CASCADE;
DROP TABLE IF EXISTS entities_relations CASCADE;
DROP TABLE IF EXISTS entities CASCADE;
DROP TABLE IF EXISTS worlds_likes CASCADE;
DROP TABLE IF EXISTS worlds_collaborators CASCADE;
DROP TABLE IF EXISTS worlds_viewers CASCADE;
DROP TABLE IF EXISTS worlds_comments CASCADE;

CREATE TABLE IF NOT EXISTS entities (
    entity_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS entities_blobs (
    entity_id       BIGINT NOT NULL REFERENCES entities(entity_id)  ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,

    name            TEXT NOT NULL,
    description     TEXT NOT NULL,
    tags            JSONB NOT NULL DEFAULT '[]'::jsonb,
    entity_type     TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (entity_id, version)
);

CREATE TABLE IF NOT EXISTS entities_images (
    entity_image_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    entity_id       BIGINT NOT NULL REFERENCES entities(entity_id)  ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,
    image_hash      TEXT   NOT NULL REFERENCES images(image_hash)   ON DELETE CASCADE,

    UNIQUE (entity_id, version, image_hash)
);

CREATE TABLE IF NOT EXISTS entities_relations (
    relation_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    entity_1        BIGINT NOT NULL REFERENCES entities(entity_id)  ON DELETE CASCADE,
    entity_2        BIGINT NOT NULL REFERENCES entities(entity_id)  ON DELETE CASCADE,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_different_entities CHECK (entity_1 != entity_2)
);

CREATE TABLE IF NOT EXISTS entities_relations_blobs (
    relation_id     BIGINT NOT NULL REFERENCES entities_relations(relation_id) ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,

    relation_type   TEXT NOT NULL,
    directed        BOOLEAN NOT NULL DEFAULT FALSE,
    color           INTEGER NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (relation_id, version)
);

CREATE TABLE IF NOT EXISTS worlds_likes (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_collaborators (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_viewers (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_comments (
    comment_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    parent_comment  BIGINT          REFERENCES worlds_comments(comment_id) ON DELETE CASCADE,
    user_id         BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,

    comment         TEXT NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 11. Create all indexes
CREATE INDEX IF NOT EXISTS idx_api_logs_user_id ON api_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_images_uploaded_by ON images(uploaded_by);

CREATE INDEX IF NOT EXISTS idx_worlds_creator_id ON worlds(creator_id);
CREATE INDEX IF NOT EXISTS idx_versions_world_id ON versions(world_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_versions_edited_by ON versions(edited_by);

CREATE INDEX IF NOT EXISTS idx_worlds_blobs_version ON worlds_blobs(version);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_genre ON worlds_blobs(genre);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_tags ON worlds_blobs USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_name_trgm ON worlds_blobs USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_entities_world_id ON entities(world_id);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_version ON entities_blobs(version);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_tags ON entities_blobs USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_name_trgm ON entities_blobs USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_entities_images_version ON entities_images(version);
CREATE INDEX IF NOT EXISTS idx_entities_images_image_hash ON entities_images(image_hash);

CREATE INDEX IF NOT EXISTS idx_entities_relations_world_id ON entities_relations(world_id);
CREATE INDEX IF NOT EXISTS idx_entities_relations_entity_1 ON entities_relations(entity_1);
CREATE INDEX IF NOT EXISTS idx_entities_relations_entity_2 ON entities_relations(entity_2);
CREATE INDEX IF NOT EXISTS idx_entities_relations_blobs_version ON entities_relations_blobs(version);

CREATE INDEX IF NOT EXISTS idx_worlds_likes_user_id ON worlds_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_collaborators_user_id ON worlds_collaborators(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_viewers_user_id ON worlds_viewers(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_world_id ON worlds_comments(world_id, created_at);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_parent ON worlds_comments(parent_comment);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_user_id ON worlds_comments(user_id);

-- 12. Create access control helper functions
CREATE OR REPLACE FUNCTION can_view(p_world_id BIGINT, p_user_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM worlds w
        LEFT JOIN LATERAL (
            SELECT wb.is_private
            FROM worlds_blobs wb
            WHERE wb.world_id = w.world_id
            ORDER BY wb.version DESC
            LIMIT 1
        ) wb ON TRUE
        WHERE w.world_id = p_world_id
          AND (
              COALESCE(wb.is_private, FALSE) = FALSE
              OR (
                  p_user_id IS NOT NULL AND (
                      w.creator_id = p_user_id
                      OR EXISTS (
                          SELECT 1 FROM worlds_collaborators wc
                          WHERE wc.world_id = w.world_id AND wc.user_id = p_user_id
                      )
                      OR EXISTS (
                          SELECT 1 FROM worlds_viewers wv
                          WHERE wv.world_id = w.world_id AND wv.user_id = p_user_id
                      )
                  )
              )
          )
    );
$$;

CREATE OR REPLACE FUNCTION can_edit(p_world_id BIGINT, p_user_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM worlds w
        WHERE w.world_id = p_world_id
          AND p_user_id IS NOT NULL
          AND (
              w.creator_id = p_user_id
              OR EXISTS (
                  SELECT 1 FROM worlds_collaborators wc
                  WHERE wc.world_id = w.world_id AND wc.user_id = p_user_id
              )
          )
    );
$$;

COMMIT;
