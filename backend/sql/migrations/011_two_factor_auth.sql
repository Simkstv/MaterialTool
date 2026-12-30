-- Two-factor authentication (RFC 6238 TOTP) and single-use recovery codes.
-- Secrets are encrypted at rest via ASP.NET Core Data Protection.
-- Recovery codes are stored solely as SHA-256 hex digests.

CREATE TABLE IF NOT EXISTS user_two_factor (
    user_id BIGINT UNSIGNED NOT NULL,
    secret_protected TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    enabled_at DATETIME(6) NULL DEFAULT NULL,
    last_used_step BIGINT NULL DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id),
    CONSTRAINT ck_user_two_factor_enabled_at CHECK (
        (is_enabled = TRUE AND enabled_at IS NOT NULL)
        OR (is_enabled = FALSE AND enabled_at IS NULL)
    ),
    CONSTRAINT fk_user_two_factor_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_recovery_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    code_hash CHAR(64) NOT NULL,
    used_at DATETIME(6) NULL DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_recovery_codes_user_hash (user_id, code_hash),
    KEY idx_user_recovery_codes_unused (user_id, used_at),
    CONSTRAINT fk_user_recovery_codes_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
