-- Record the world version at posting and at the last content edit.
-- Default missing version metadata to the latest version of that comment's world.
-- Safe to reapply: existing version metadata and comment timestamps are preserved.
BEGIN;

ALTER TABLE worlds_comments ADD COLUMN IF NOT EXISTS created_version BIGINT
    REFERENCES versions(version) ON DELETE SET NULL;
ALTER TABLE worlds_comments ADD COLUMN IF NOT EXISTS updated_version BIGINT
    REFERENCES versions(version) ON DELETE SET NULL;

WITH latest_versions AS (
    SELECT DISTINCT ON (world_id) world_id, version
    FROM versions
    ORDER BY world_id, version DESC
)
UPDATE worlds_comments AS c
SET created_version = COALESCE(c.created_version, v.version),
    updated_version = COALESCE(c.updated_version, v.version)
FROM latest_versions AS v
WHERE c.world_id = v.world_id
  AND (c.created_version IS NULL OR c.updated_version IS NULL);

COMMIT;
