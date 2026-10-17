-- Apply after 005_pending_versions.sql, with application writers stopped.
BEGIN;
LOCK TABLE versions IN ACCESS EXCLUSIVE MODE;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0);
ALTER TABLE versions ADD COLUMN IF NOT EXISTS approved_by BIGINT REFERENCES users(user_id) ON DELETE SET NULL;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- Linear reconstruction requires every pending version to be the world's tip.
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM versions p JOIN versions r ON r.world_id = p.world_id
               WHERE NOT p.is_approved AND r.version > p.version) THEN
        RAISE EXCEPTION 'Nonlinear pending history found; repair before migration';
    END IF;
END $$;

-- Backfill once only: rerunning a migration must not restore deleted images.
DO $$ BEGIN
IF to_regclass('entity_image_sets') IS NULL THEN
CREATE TABLE entity_image_sets (
    entity_id BIGINT NOT NULL REFERENCES entities(entity_id) ON DELETE CASCADE,
    version BIGINT NOT NULL REFERENCES versions(version) ON DELETE CASCADE,
    PRIMARY KEY (entity_id, version)
);


-- Preserve legacy observable attachment sets (the old reader accumulated them).
-- Lost historical removal intent cannot be recovered from those rows.
CREATE TEMP TABLE legacy_images ON COMMIT DROP AS SELECT * FROM entities_images;
INSERT INTO entity_image_sets (entity_id, version)
SELECT DISTINCT entity_id, version FROM legacy_images ON CONFLICT DO NOTHING;
-- Rebuild association rows in the legacy display order. Their generated IDs
-- are not exposed as attachment identities; images remain identified by hash.
DELETE FROM entities_images;
INSERT INTO entities_images (entity_id, version, image_hash)
SELECT s.entity_id, s.version, i.image_hash
FROM entity_image_sets s JOIN legacy_images i ON i.entity_id = s.entity_id AND i.version <= s.version
GROUP BY s.entity_id, s.version, i.image_hash
ORDER BY s.entity_id, s.version, MIN(i.entity_image_id);

END IF;
END $$;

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
                      AND wb.version <= (SELECT MAX(v.version) FROM versions v WHERE v.world_id = w.world_id AND v.is_approved)
                    ORDER BY wb.version DESC
                    LIMIT 1
                ) wb ON TRUE
                WHERE w.world_id = p_world_id
                  AND (
                      COALESCE(wb.is_private, TRUE) = FALSE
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

COMMIT;
