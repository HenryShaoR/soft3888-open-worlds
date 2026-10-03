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

    user_id         BIGINT REFERENCES users(user_id)                ON DELETE NO ACTION,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,

    url             TEXT NOT NULL,
    payload         JSONB,

    status_code     SMALLINT,
    response        JSONB,

    ip_address      INET
);

CREATE TABLE IF NOT EXISTS images (
    image_hash      TEXT NOT NULL PRIMARY KEY,
    image_url       TEXT,
    s3_key          TEXT,
    caption         TEXT,
    alt             TEXT,
    uploaded_by     BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT check_image_source CHECK ((image_url IS NULL) <> (s3_key IS NULL))
);



CREATE TABLE IF NOT EXISTS worlds (
    world_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    creator_id      BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,
    views           BIGINT NOT NULL DEFAULT 0,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS versions (
    -- Each version only records the changed entities/relations, NOT the entire world
    version         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,

    version_name    TEXT NOT NULL,  -- e.g. "v1.0"
    notes           TEXT,           -- Markdown

    edited_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    edited_by       BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,

    UNIQUE (world_id, version_name)
);

CREATE TABLE IF NOT EXISTS worlds_blobs (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,

    name            TEXT NOT NULL,
    image_hash      TEXT            REFERENCES images(image_hash)   ON DELETE SET NULL,
    description     TEXT NOT NULL,  -- Markdown
    genre           TEXT NOT NULL,
    tags            JSONB NOT NULL DEFAULT '[]'::jsonb, -- JSON array of strings
    is_private      BOOLEAN NOT NULL,

    PRIMARY KEY (world_id, version)
);

CREATE TABLE IF NOT EXISTS entities (
    entity_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    creator_id      BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS entities_blobs (
    entity_id       BIGINT NOT NULL REFERENCES entities(entity_id)  ON DELETE CASCADE,
    version         BIGINT NOT NULL REFERENCES versions(version)    ON DELETE CASCADE,

    name            TEXT NOT NULL,   -- Must be unique within the same world at the time of creation
    description     TEXT NOT NULL,   -- Markdown
    tags            JSONB NOT NULL DEFAULT '[]'::jsonb,  -- JSON array of strings
    entity_type     TEXT NOT NULL,
    glyph_shape     TEXT,                           -- Graph node shape; NULL falls back to the entity type default
    glyph_color     INTEGER,                        -- RGB, graph node colour; NULL falls back to the entity type default
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,  -- inactivate requires update in entities_relations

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
    color           INTEGER NOT NULL,               -- RGB, the color of the line/text of the edges
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,  -- inactive if either entity is inactive or relation is inactive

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

-- Browsing history, kept apart from worlds_viewers so that reading a world can
-- never be mistaken for being granted the viewer role on it.
CREATE TABLE IF NOT EXISTS worlds_view_history (
    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,
    last_viewed_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS worlds_comments (
    comment_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    world_id        BIGINT NOT NULL REFERENCES worlds(world_id)     ON DELETE CASCADE,
    reply_to        BIGINT          REFERENCES worlds_comments(comment_id) ON DELETE SET NULL,
    user_id         BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,

    comment         TEXT NOT NULL,  -- Plain text
    like_count      BIGINT NOT NULL DEFAULT 0 CONSTRAINT chk_worlds_comments_like_count CHECK (like_count >= 0),

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Reuse the legacy parent relationship without keeping two sources of truth.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'worlds_comments'
          AND column_name = 'parent_comment'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'worlds_comments'
          AND column_name = 'reply_to'
    ) THEN
        ALTER TABLE worlds_comments RENAME COLUMN parent_comment TO reply_to;
    END IF;
    ALTER TABLE worlds_comments ADD COLUMN IF NOT EXISTS reply_to BIGINT;
    ALTER TABLE worlds_comments DROP CONSTRAINT IF EXISTS worlds_comments_parent_comment_fkey;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'worlds_comments'::regclass
          AND conname = 'worlds_comments_reply_to_fkey'
    ) THEN
        ALTER TABLE worlds_comments ADD CONSTRAINT worlds_comments_reply_to_fkey
            FOREIGN KEY (reply_to) REFERENCES worlds_comments(comment_id) ON DELETE SET NULL;
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS comments_likes (
    comment_id      BIGINT NOT NULL REFERENCES worlds_comments(comment_id) ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comments_likes_user_id ON comments_likes(user_id);

-- Keep the stored count correct for endpoint writes and cascading user deletion.
-- Conflict/no-op inserts and deletes do not fire these row triggers.
CREATE OR REPLACE FUNCTION maintain_comment_like_count()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE worlds_comments SET like_count = like_count + 1
        WHERE comment_id = NEW.comment_id;
    ELSE
        UPDATE worlds_comments SET like_count = like_count - 1
        WHERE comment_id = OLD.comment_id;
    END IF;
    RETURN NULL;
END;
$$;

-- Upgrade existing installations and backfill while writes are blocked. A DO
-- block keeps column, trigger and count changes atomic even with psql autocommit.
DO $$
BEGIN
    LOCK TABLE worlds_comments, comments_likes IN SHARE ROW EXCLUSIVE MODE;
    ALTER TABLE worlds_comments ADD COLUMN IF NOT EXISTS like_count BIGINT NOT NULL DEFAULT 0
        CONSTRAINT chk_worlds_comments_like_count CHECK (like_count >= 0);
    DROP TRIGGER IF EXISTS trg_comment_like_count ON comments_likes;
    CREATE TRIGGER trg_comment_like_count AFTER INSERT OR DELETE ON comments_likes
        FOR EACH ROW EXECUTE FUNCTION maintain_comment_like_count();
    UPDATE worlds_comments c SET like_count = counts.total
    FROM (
        SELECT wc.comment_id, COUNT(cl.user_id) AS total
        FROM worlds_comments wc LEFT JOIN comments_likes cl ON cl.comment_id = wc.comment_id
        GROUP BY wc.comment_id
    ) counts
    WHERE c.comment_id = counts.comment_id AND c.like_count IS DISTINCT FROM counts.total;
END;
$$;

-- Apply the constraint to both new and existing installations of this schema.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'worlds_comments'::regclass
          AND conname = 'chk_worlds_comments_content'
    ) THEN
        ALTER TABLE worlds_comments ADD CONSTRAINT chk_worlds_comments_content
            CHECK (comment ~ '[^[:space:]]');
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS notifications (
    notification_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          BIGINT NOT NULL REFERENCES users(user_id)       ON DELETE CASCADE,

    type             TEXT NOT NULL,           -- 'share_invite', 'share_revoked', etc.
    payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read          BOOLEAN NOT NULL DEFAULT FALSE,
    is_actioned      BOOLEAN NOT NULL DEFAULT FALSE,  -- TRUE once accepted/declined

    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ============================================================================
-- INDEXES
-- ============================================================================

-- Users, Logs & Images
CREATE INDEX IF NOT EXISTS idx_api_logs_user_id ON api_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_images_uploaded_by ON images(uploaded_by);

-- Worlds & Versions
CREATE INDEX IF NOT EXISTS idx_worlds_creator_id ON worlds(creator_id);
CREATE INDEX IF NOT EXISTS idx_versions_world_id ON versions(world_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_versions_edited_by ON versions(edited_by);

-- World Blobs (Lookup, Tag search, and Fuzzy Name Search)
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_version ON worlds_blobs(version);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_genre ON worlds_blobs(genre);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_tags ON worlds_blobs USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_worlds_blobs_name_trgm ON worlds_blobs USING gin (name gin_trgm_ops);

-- Entities & Entity Blobs
CREATE INDEX IF NOT EXISTS idx_entities_world_id ON entities(world_id);
CREATE INDEX IF NOT EXISTS idx_entities_creator_id ON entities(creator_id);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_version ON entities_blobs(version);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_tags ON entities_blobs USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_entities_blobs_name_trgm ON entities_blobs USING gin (name gin_trgm_ops);

-- Entity Images
CREATE INDEX IF NOT EXISTS idx_entities_images_version ON entities_images(version);
CREATE INDEX IF NOT EXISTS idx_entities_images_image_hash ON entities_images(image_hash);

-- Entity Relations & Relation Blobs
CREATE INDEX IF NOT EXISTS idx_entities_relations_world_id ON entities_relations(world_id);
CREATE INDEX IF NOT EXISTS idx_entities_relations_entity_1 ON entities_relations(entity_1);
CREATE INDEX IF NOT EXISTS idx_entities_relations_entity_2 ON entities_relations(entity_2);
CREATE INDEX IF NOT EXISTS idx_entities_relations_blobs_version ON entities_relations_blobs(version);

-- Social & Interaction Tables
CREATE INDEX IF NOT EXISTS idx_worlds_likes_user_id ON worlds_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_collaborators_user_id ON worlds_collaborators(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_viewers_user_id ON worlds_viewers(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_view_history_user_id ON worlds_view_history(user_id);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_world_id ON worlds_comments(world_id, created_at);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_parent ON worlds_comments(reply_to);
CREATE INDEX IF NOT EXISTS idx_worlds_comments_user_id ON worlds_comments(user_id);

-- Notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id, is_read, created_at DESC);


-- ============================================================================
-- VIEWS
-- ============================================================================

-- Materialises the "head version" of every world in a single reusable relation.
CREATE OR REPLACE VIEW latest_worlds AS
SELECT w.world_id,
       w.creator_id,
       w.views,
       w.created_at,
       w.updated_at,
       v.version,
       v.version_name,
       v.notes       AS version_notes,
       v.edited_at   AS version_edited_at,
       v.edited_by   AS version_edited_by,
       wb.name,
       wb.image_hash,
       wb.description,
       wb.genre,
       wb.tags,
       wb.is_private
FROM worlds w
INNER JOIN LATERAL (
    SELECT v.version, v.version_name, v.notes, v.edited_at, v.edited_by
    FROM versions v
    WHERE v.world_id = w.world_id
    ORDER BY v.version DESC
    LIMIT 1
) v ON TRUE
INNER JOIN LATERAL (
    SELECT wb.name, wb.image_hash, wb.description, wb.genre, wb.tags, wb.is_private
    FROM worlds_blobs wb
    WHERE wb.world_id = w.world_id
      AND wb.version <= v.version
    ORDER BY wb.version DESC
    LIMIT 1
) wb ON TRUE;


-- Materialises the "head version" of every entity in a single reusable relation.
CREATE OR REPLACE VIEW latest_entities AS
SELECT e.entity_id,
       e.world_id,
       e.creator_id,
       e.created_at,
       e.updated_at,
       eb.version   AS blob_version,
       eb.name,
       eb.description,
       eb.tags,
       eb.entity_type,
       eb.glyph_shape,
       eb.glyph_color,
       eb.is_active
FROM entities e
INNER JOIN LATERAL (
    SELECT v.version
    FROM versions v
    WHERE v.world_id = e.world_id
    ORDER BY v.version DESC
    LIMIT 1
) v ON TRUE
INNER JOIN LATERAL (
    SELECT eb.version, eb.name, eb.description, eb.tags, eb.entity_type,
           eb.glyph_shape, eb.glyph_color, eb.is_active
    FROM entities_blobs eb
    WHERE eb.entity_id = e.entity_id
      AND eb.version <= v.version
    ORDER BY eb.version DESC
    LIMIT 1
) eb ON TRUE;


-- Materialises the "head version" of every relation in a single reusable relation.
CREATE OR REPLACE VIEW latest_relations AS
SELECT er.relation_id,
       er.world_id,
       er.entity_1,
       er.entity_2,
       er.created_at,
       er.updated_at,
       erb.version   AS blob_version,
       erb.relation_type,
       erb.directed,
       erb.color,
       erb.is_active
FROM entities_relations er
INNER JOIN LATERAL (
    SELECT v.version
    FROM versions v
    WHERE v.world_id = er.world_id
    ORDER BY v.version DESC
    LIMIT 1
) v ON TRUE
INNER JOIN LATERAL (
    SELECT erb.version, erb.relation_type, erb.directed, erb.color, erb.is_active
    FROM entities_relations_blobs erb
    WHERE erb.relation_id = er.relation_id
      AND erb.version <= v.version
    ORDER BY erb.version DESC
    LIMIT 1
) erb ON TRUE;

CREATE OR REPLACE VIEW latest_entities_relations AS
SELECT * FROM latest_relations;


-- ============================================================================
-- ACCESS CONTROL FUNCTIONS
-- ============================================================================

-- Unified world access control: p_action IN ('view', 'edit', 'delete')
CREATE OR REPLACE FUNCTION check_world_access(
    p_world_id BIGINT,
    p_user_id  BIGINT,
    p_action   TEXT
) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    SELECT CASE p_action
        WHEN 'delete' THEN
            EXISTS (
                SELECT 1 FROM worlds w
                WHERE w.world_id = p_world_id
                  AND p_user_id IS NOT NULL
                  AND w.creator_id = p_user_id
            )
        WHEN 'edit' THEN
            EXISTS (
                SELECT 1 FROM worlds w
                WHERE w.world_id = p_world_id
                  AND p_user_id IS NOT NULL
                  AND (
                      w.creator_id = p_user_id
                      OR EXISTS (
                          SELECT 1 FROM worlds_collaborators wc
                          WHERE wc.world_id = w.world_id AND wc.user_id = p_user_id
                      )
                  )
            )
        WHEN 'view' THEN
            EXISTS (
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
            )
        ELSE FALSE
    END;
$$;


-- Unified entity access control: p_action IN ('view', 'edit', 'delete')
CREATE OR REPLACE FUNCTION check_entity_access(
    p_entity_id BIGINT,
    p_user_id   BIGINT,
    p_action    TEXT
) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    SELECT CASE p_action
        WHEN 'view' THEN
            EXISTS (
                SELECT 1 FROM entities e
                WHERE e.entity_id = p_entity_id
                  AND check_world_access(e.world_id, p_user_id, 'view')
            )
        WHEN 'edit' THEN
            EXISTS (
                SELECT 1 FROM entities e
                WHERE e.entity_id = p_entity_id
                  AND check_world_access(e.world_id, p_user_id, 'edit')
            )
        WHEN 'delete' THEN
            EXISTS (
                SELECT 1
                FROM entities e
                JOIN worlds w ON w.world_id = e.world_id
                WHERE e.entity_id = p_entity_id
                  AND p_user_id IS NOT NULL
                  AND (
                      -- World creator
                      w.creator_id = p_user_id
                      OR (
                          -- Entity creator (only if they are still a contributor)
                          EXISTS (
                              SELECT 1
                              FROM worlds_collaborators wc
                              WHERE wc.world_id = w.world_id AND wc.user_id = p_user_id
                          )
                          AND (
                              e.creator_id = p_user_id
                              OR (
                                  e.creator_id IS NULL AND p_user_id = (
                                      SELECT v.edited_by
                                      FROM entities_blobs eb
                                      JOIN versions v ON v.version = eb.version
                                      WHERE eb.entity_id = e.entity_id
                                      ORDER BY eb.version ASC
                                      LIMIT 1
                                  )
                              )
                          )
                      )
                  )
            )
        ELSE FALSE
    END;
$$;


-- ============================================================================
-- RANKING FUNCTIONS
-- ============================================================================
-- Scoring lives here rather than in the query builder so the listing endpoint
-- stays readable and every caller ranks the same way.

-- How hot a world is right now. Views are log-damped because they are cheap and
-- unbounded, so a high-traffic world with no reaction cannot bury one people
-- actually engaged with. The divisor decays with age so new worlds can surface.
CREATE OR REPLACE FUNCTION world_trending_score(p_world_id BIGINT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
STABLE
AS $$
    SELECT (
        LN(1 + w.views)
        + (SELECT COUNT(*) FROM worlds_likes wl WHERE wl.world_id = w.world_id) * 3
        + (SELECT COUNT(*) FROM worlds_comments wc WHERE wc.world_id = w.world_id) * 5
    ) / POWER(EXTRACT(EPOCH FROM (NOW() - w.created_at)) / 3600 + 2, 1.5)
    FROM worlds w
    WHERE w.world_id = p_world_id;
$$;

-- How alike a world is to a given genre and tag set. A matching genre is worth
-- two shared tags because it is the coarser, more deliberate signal.
CREATE OR REPLACE FUNCTION world_similarity(p_world_id BIGINT, p_genre TEXT, p_tags JSONB)
RETURNS INTEGER
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE((
        SELECT (CASE WHEN p_genre <> '' AND lw.genre = p_genre THEN 2 ELSE 0 END)
             + (
                 SELECT COUNT(*)
                 FROM jsonb_array_elements_text(COALESCE(lw.tags, '[]'::JSONB)) AS t(tag)
                 WHERE t.tag IN (SELECT jsonb_array_elements_text(COALESCE(p_tags, '[]'::JSONB)))
               )
        FROM latest_worlds lw
        WHERE lw.world_id = p_world_id
    ), 0)::INTEGER;
$$;

-- How well a world matches the tags a viewer keeps opening. Counted from their
-- history on demand rather than kept in a tally, so retagging or removing a
-- world is reflected straight away instead of leaving a stale number behind.
CREATE OR REPLACE FUNCTION user_tag_affinity(p_user_id BIGINT, p_world_id BIGINT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
STABLE
AS $$
    WITH viewer_tags AS (
        SELECT vt.tag, COUNT(*)::DOUBLE PRECISION AS weight
        FROM worlds_view_history vh
        LEFT JOIN latest_worlds lw ON lw.world_id = vh.world_id
        CROSS JOIN LATERAL jsonb_array_elements_text(
            COALESCE(lw.tags, '[]'::JSONB)) AS vt(tag)
        WHERE vh.user_id = p_user_id
        GROUP BY vt.tag
    )
    SELECT COALESCE((
        SELECT SUM(vtg.weight)
        FROM latest_worlds lw2
        CROSS JOIN LATERAL jsonb_array_elements_text(
            COALESCE(lw2.tags, '[]'::JSONB)) AS t(tag)
        INNER JOIN viewer_tags vtg ON vtg.tag = t.tag
        WHERE lw2.world_id = p_world_id
    ), 0);
$$;


DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'openworld') THEN
        GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO openworld;
        GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO openworld;
        GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO openworld;
    END IF;
END $$;
