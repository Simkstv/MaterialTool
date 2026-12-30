-- Manual logbook entries and pinned/resolved notes per material.
-- The composite foreign key prevents cross-organization material references.
CREATE TABLE IF NOT EXISTS material_log_entries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    material_id INT UNSIGNED NOT NULL,
    author_user_id BIGINT UNSIGNED DEFAULT NULL,
    entry_type VARCHAR(20) NOT NULL DEFAULT 'note',
    body TEXT NOT NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at DATETIME(6) DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_material_log_lookup (organization_id, material_id, archived_at, id),
    KEY idx_material_log_pinned (organization_id, material_id, archived_at, is_pinned),
    KEY idx_material_log_author (author_user_id),
    CONSTRAINT ck_material_log_type CHECK (entry_type IN ('note', 'info', 'check', 'issue')),
    CONSTRAINT ck_material_log_resolved_at CHECK (
        (is_resolved = TRUE AND resolved_at IS NOT NULL)
        OR (is_resolved = FALSE AND resolved_at IS NULL)
    ),
    CONSTRAINT fk_material_log_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_log_material FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_log_author FOREIGN KEY (author_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
