-- Reuse the validated action attachment storage for individual planner blocks.
-- NULL retains the existing action-level attachment behavior. The API checks
-- organization, action and active block together before every scoped operation.
ALTER TABLE action_attachments
    ADD COLUMN IF NOT EXISTS planner_block_id BIGINT UNSIGNED DEFAULT NULL AFTER action_id,
    ADD INDEX IF NOT EXISTS idx_action_attachment_block (organization_id, action_id, planner_block_id, archived_at);
