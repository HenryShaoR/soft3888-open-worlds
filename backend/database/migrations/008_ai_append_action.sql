-- Preserve the Append review action in chatbot conversation history.
BEGIN;

ALTER TABLE ai_messages DROP CONSTRAINT IF EXISTS ai_messages_applied_check;
ALTER TABLE ai_messages ADD CONSTRAINT ai_messages_applied_check
    CHECK (applied IS NULL OR applied IN ('accept', 'edit', 'append'));

COMMIT;
