-- Upgrade an existing OpenWorld database with comment replies and likes.
-- Run before deploying the comments endpoints; safe to reapply.
-- Resolve existing blank comments before running this migration.

BEGIN;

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

-- Apply the content constraint to existing installations.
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

COMMIT;
