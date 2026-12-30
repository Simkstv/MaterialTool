-- Single-use action tokens for email change verification and password reset.
-- Only SHA-256 hex digests of raw CSPRNG tokens are stored.
CREATE TABLE IF NOT EXISTS user_action_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    target_email VARCHAR(254) NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    used_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_action_token_hash (token_hash),
    KEY idx_user_action_token_user (user_id, purpose, used_at),
    CONSTRAINT ck_user_action_token_purpose CHECK (purpose IN ('email_change', 'password_reset')),
    CONSTRAINT ck_user_action_token_target_email CHECK (
        (purpose = 'email_change' AND target_email IS NOT NULL)
        OR (purpose = 'password_reset' AND target_email IS NULL)
    ),
    CONSTRAINT fk_user_action_token_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
