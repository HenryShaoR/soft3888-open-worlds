-- Counts are now derived from comments_likes by the comment queries.
-- Apply after 001_world_comments.sql to remove the previous cached-count setup.
BEGIN;

DROP TRIGGER IF EXISTS trg_comment_like_count ON comments_likes;
DROP FUNCTION IF EXISTS maintain_comment_like_count();
ALTER TABLE worlds_comments DROP COLUMN IF EXISTS like_count;

COMMIT;
