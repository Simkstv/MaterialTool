-- Account signup requests linked to real organizations.
-- Admins review pending requests before a user account is created and activated.
CREATE TABLE IF NOT EXISTS account_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    firstname VARCHAR(100) NOT NULL,
    lastname VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    reviewed_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    reviewed_at DATETIME(6) DEFAULT NULL,
    rejection_reason VARCHAR(255) DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_account_request_org_status (organization_id, status, created_at),
    KEY idx_account_request_email (email),
    CONSTRAINT ck_account_request_status CHECK (status IN ('pending', 'approved', 'rejected')),
    CONSTRAINT fk_account_request_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_account_request_reviewer FOREIGN KEY (reviewed_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
