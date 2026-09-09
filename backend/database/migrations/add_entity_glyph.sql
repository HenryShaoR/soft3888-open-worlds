ALTER TABLE entities_blobs
    ADD COLUMN IF NOT EXISTS glyph_shape TEXT,
    ADD COLUMN IF NOT EXISTS glyph_color INTEGER;
