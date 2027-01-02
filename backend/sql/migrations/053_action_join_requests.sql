SET NAMES utf8mb4;

-- Open requests to join an action. A row exists only until the AK Leitung decides, the person
-- withdraws the request or joins another way. Safe to run again.
CREATE TABLE IF NOT EXISTS action_join_requests (
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (organization_id, action_id, user_id),
    KEY idx_action_join_requests_user (user_id),
    CONSTRAINT fk_action_join_request_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_join_request_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
