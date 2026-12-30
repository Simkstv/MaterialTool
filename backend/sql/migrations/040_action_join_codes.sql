SET NAMES utf8mb4;

-- One optional join code per action. The AK Leitung creates, renews or removes it. Safe to run again.
CREATE TABLE IF NOT EXISTS action_join_codes (
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (organization_id, action_id),
    KEY idx_action_join_codes_creator (created_by_user_id),
    CONSTRAINT fk_action_join_code_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_join_code_creator FOREIGN KEY (created_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
