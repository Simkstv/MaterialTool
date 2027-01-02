-- News a person has dismissed. They only disappear for that person.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS organization_news_dismissals (
    user_id BIGINT UNSIGNED NOT NULL,
    organization_id BIGINT UNSIGNED NOT NULL,
    audit_log_id BIGINT UNSIGNED NOT NULL,
    dismissed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, organization_id, audit_log_id),
    KEY idx_news_dismissal_organization (organization_id),
    KEY idx_news_dismissal_log (audit_log_id),
    CONSTRAINT fk_news_dismissal_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_news_dismissal_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE CASCADE,
    CONSTRAINT fk_news_dismissal_log FOREIGN KEY (audit_log_id)
        REFERENCES audit_logs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
