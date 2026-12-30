-- Optional link from automatic material/group log entries to the related action.
ALTER TABLE material_log_entries
  ADD COLUMN IF NOT EXISTS action_id BIGINT UNSIGNED DEFAULT NULL AFTER author_user_id,
  ADD KEY IF NOT EXISTS idx_material_log_action (organization_id, action_id);

ALTER TABLE material_group_log_entries
  ADD COLUMN IF NOT EXISTS action_id BIGINT UNSIGNED DEFAULT NULL AFTER author_user_id,
  ADD KEY IF NOT EXISTS idx_material_group_log_action (organization_id, action_id);
