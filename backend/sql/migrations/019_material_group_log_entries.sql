-- Manual logbook entries and pinned/resolved notes per logical material group.
-- Group entries are stored independently of material_log_entries and are never
-- copied into single-material logbooks. The composite FK enforces org scoping.
CREATE TABLE IF NOT EXISTS material_group_log_entries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    group_id INT UNSIGNED NOT NULL,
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
    KEY idx_material_group_log_lookup (organization_id, group_id, archived_at, id),
    KEY idx_material_group_log_pinned (organization_id, group_id, archived_at, is_pinned),
    KEY idx_material_group_log_author (author_user_id),
    CONSTRAINT ck_material_group_log_type CHECK (entry_type IN ('note', 'info', 'check', 'issue')),
    CONSTRAINT ck_material_group_log_resolved_at CHECK (
        (is_resolved = TRUE AND resolved_at IS NOT NULL)
        OR (is_resolved = FALSE AND resolved_at IS NULL)
    ),
    CONSTRAINT fk_material_group_log_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_group_log_group FOREIGN KEY (organization_id, group_id)
        REFERENCES material_groups(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_group_log_author FOREIGN KEY (author_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
