-- Non-empty comment content is validated by the application.
-- Apply after the earlier comment migrations; safe to reapply.
BEGIN;

ALTER TABLE worlds_comments DROP CONSTRAINT IF EXISTS chk_worlds_comments_content;

COMMIT;
