-- Adds the per-entity graph appearance to entities_blobs.
--
-- Both columns are nullable on purpose: an entity that has never been given an
-- appearance keeps falling back to its entity type's default shape and colour,
-- so every row written before this migration stays valid and no backfill is
-- needed. Existing INSERTs name their columns explicitly, so branches that have
-- not picked this up yet keep working against the same table.

ALTER TABLE entities_blobs
    ADD COLUMN IF NOT EXISTS glyph_shape TEXT,
    ADD COLUMN IF NOT EXISTS glyph_color INTEGER;
