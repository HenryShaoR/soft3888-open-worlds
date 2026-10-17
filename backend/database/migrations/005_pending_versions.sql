-- Migration 005: Add pending/approval version support for collaborator editing.
BEGIN;

-- 1. Add is_approved flag to versions table
ALTER TABLE versions ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Ensure each world can have at most one pending version at any time
CREATE UNIQUE INDEX IF NOT EXISTS uq_world_single_pending_version
    ON versions (world_id)
    WHERE is_approved = FALSE;

-- 3. Update public views to filter by is_approved = TRUE so pending drafts are invisible to public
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
      AND v.is_approved = TRUE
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
      AND v.is_approved = TRUE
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
      AND v.is_approved = TRUE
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

COMMIT;
