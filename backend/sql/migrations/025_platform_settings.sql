-- One row for non-secret, platform-wide settings. Preserve existing settings on replay.
CREATE TABLE IF NOT EXISTS platform_settings (
    id TINYINT UNSIGNED NOT NULL,
    signup_enabled TINYINT(1) NOT NULL DEFAULT 1,
    signup_notice VARCHAR(500) NOT NULL DEFAULT '',
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_platform_settings_singleton CHECK (id = 1),
    CONSTRAINT ck_platform_settings_signup_enabled CHECK (signup_enabled IN (0, 1)),
    CONSTRAINT ck_platform_settings_revision CHECK (revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_settings (id, signup_enabled, signup_notice, revision)
VALUES (1, 1, '', 1)
ON DUPLICATE KEY UPDATE id = id;
