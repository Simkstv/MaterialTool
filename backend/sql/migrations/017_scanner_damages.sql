-- QR-Scanner, material returns, and damage reports with photos.
-- Composite foreign keys enforce strict organization scoping across tables.
-- action_id is stored as nullable BIGINT UNSIGNED scoped by organization index
-- because the actions table migration is managed separately.

ALTER TABLE materials
  ADD COLUMN IF NOT EXISTS qr_code VARCHAR(100) NULL,
  ADD UNIQUE INDEX IF NOT EXISTS uq_material_qr_code (organization_id, qr_code);

CREATE TABLE IF NOT EXISTS material_returns (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    material_id INT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NULL,
    returned_by_user_id BIGINT UNSIGNED NULL,
    previous_status VARCHAR(50) NOT NULL,
    previous_quantity INT UNSIGNED NOT NULL,
    status VARCHAR(50) NOT NULL,
    returned_quantity INT UNSIGNED NULL,
    issue_tags_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    note TEXT NOT NULL,
    missing_child_names_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    corrected_by_return_id BIGINT UNSIGNED NULL,
    correction_reason VARCHAR(500) NULL,
    corrected_at DATETIME(6) NULL,
    returned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    archived_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_return_organization (organization_id, id),
    KEY idx_material_return_org_active (organization_id, archived_at, id),
    KEY idx_material_return_material (organization_id, material_id, archived_at, id),
    KEY idx_material_return_action (organization_id, action_id),
    KEY idx_material_return_user (returned_by_user_id),
    CONSTRAINT ck_material_return_status CHECK (
        status IN ('Im Lager', 'Beschädigt', 'Defekt', 'Überprüfen', 'Verbraucht', 'Leer')
    ),
    CONSTRAINT ck_material_return_issue_tags_json CHECK (
        issue_tags_json IS NULL OR json_valid(issue_tags_json)
    ),
    CONSTRAINT ck_material_return_missing_children_json CHECK (
        missing_child_names_json IS NULL OR json_valid(missing_child_names_json)
    ),
    CONSTRAINT fk_material_return_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_return_material FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_return_user FOREIGN KEY (returned_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_material_return_corrected_by FOREIGN KEY (organization_id, corrected_by_return_id)
        REFERENCES material_returns(organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS damage_reports (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    material_id INT UNSIGNED NOT NULL,
    return_id BIGINT UNSIGNED NULL,
    action_id BIGINT UNSIGNED NULL,
    reported_by_user_id BIGINT UNSIGNED NULL,
    assigned_to_user_id BIGINT UNSIGNED NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    material_status VARCHAR(50) NOT NULL,
    issue_tags_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    repair_status VARCHAR(20) NOT NULL DEFAULT 'open',
    resolution_note TEXT NULL,
    resolved_by_user_id BIGINT UNSIGNED NULL,
    resolved_at DATETIME(6) NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_damage_report_organization (organization_id, id),
    KEY idx_damage_report_org_status (organization_id, archived_at, repair_status, id),
    KEY idx_damage_report_material (organization_id, material_id, archived_at, id),
    KEY idx_damage_report_action (organization_id, action_id),
    KEY idx_damage_report_return (organization_id, return_id),
    KEY idx_damage_report_reporter (reported_by_user_id),
    KEY idx_damage_report_assignee (assigned_to_user_id),
    KEY idx_damage_report_resolver (resolved_by_user_id),
    CONSTRAINT ck_damage_repair_status CHECK (
        repair_status IN ('open', 'in_repair', 'resolved')
    ),
    CONSTRAINT ck_damage_resolved_at CHECK (
        (repair_status = 'resolved' AND resolved_at IS NOT NULL)
        OR (repair_status <> 'resolved' AND resolved_at IS NULL)
    ),
    CONSTRAINT ck_damage_material_status CHECK (
        material_status IN ('Im Lager', 'Außer Haus', 'In Reparatur', 'Überprüfen', 'Beschädigt', 'Defekt', 'Verbraucht', 'Leer')
    ),
    CONSTRAINT ck_damage_issue_tags_json CHECK (
        issue_tags_json IS NULL OR json_valid(issue_tags_json)
    ),
    CONSTRAINT fk_damage_report_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_damage_report_material FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_damage_report_return FOREIGN KEY (organization_id, return_id)
        REFERENCES material_returns(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_damage_report_reporter FOREIGN KEY (reported_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_damage_report_assignee FOREIGN KEY (assigned_to_user_id)
        REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_damage_report_resolver FOREIGN KEY (resolved_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS damage_report_photos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    damage_report_id BIGINT UNSIGNED NOT NULL,
    uploaded_by_user_id BIGINT UNSIGNED NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(50) NOT NULL,
    size_bytes INT UNSIGNED NOT NULL,
    content MEDIUMBLOB NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_damage_photo_organization (organization_id, id),
    KEY idx_damage_photo_report (organization_id, damage_report_id, archived_at, id),
    KEY idx_damage_photo_uploader (uploaded_by_user_id),
    CONSTRAINT ck_damage_photo_mime CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT ck_damage_photo_size CHECK (
        size_bytes > 0 AND size_bytes <= 2097152
    ),
    CONSTRAINT fk_damage_photo_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_damage_photo_report FOREIGN KEY (organization_id, damage_report_id)
        REFERENCES damage_reports(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_damage_photo_uploader FOREIGN KEY (uploaded_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
