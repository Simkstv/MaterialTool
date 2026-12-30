-- Sessions ended by logout. Rows are only needed until the cookie would expire.
CREATE TABLE IF NOT EXISTS revoked_sessions (
    session_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (session_id),
    KEY idx_revoked_session_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
