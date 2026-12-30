-- Actions (Aktionen/Lager) and their scoped sub-resources.
-- Composite foreign keys enforce organization and action boundaries in MariaDB.

CREATE TABLE IF NOT EXISTS actions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(150) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    scope VARCHAR(30) NOT NULL DEFAULT 'Stamm',
    icon VARCHAR(40) NOT NULL DEFAULT 'tent',
    color VARCHAR(20) NOT NULL DEFAULT 'indigo',
    stickers_json MEDIUMTEXT DEFAULT NULL,
    location_name VARCHAR(200) NOT NULL DEFAULT '',
    location_address VARCHAR(300) NOT NULL DEFAULT '',
    location_lat DECIMAL(9,6) DEFAULT NULL,
    location_lon DECIMAL(9,6) DEFAULT NULL,
    participants_count INT UNSIGNED DEFAULT NULL,
    helpers_count INT UNSIGNED DEFAULT NULL,
    participants_label VARCHAR(80) NOT NULL DEFAULT '',
    participants_json MEDIUMTEXT DEFAULT NULL,
    created_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_action_organization (organization_id, id),
    KEY idx_action_org_active_dates (organization_id, archived_at, start_date, id),
    KEY idx_action_creator (created_by_user_id),
    CONSTRAINT ck_action_date_range CHECK (end_date >= start_date),
    CONSTRAINT ck_action_scope CHECK (
        scope IN ('Stamm', 'Wös', 'Jupfis', 'Pfadis', 'Rover', 'Leiter', 'Diözese', 'International')
    ),
    CONSTRAINT ck_action_color CHECK (color IN ('indigo', 'mint', 'amber', 'blue', 'rose')),
    CONSTRAINT fk_action_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_action_creator FOREIGN KEY (created_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_workgroups (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(30) NOT NULL DEFAULT 'users',
    kind VARCHAR(20) NOT NULL DEFAULT 'custom',
    is_protected BOOLEAN NOT NULL DEFAULT FALSE,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_action_workgroup_scope (organization_id, action_id, id),
    KEY idx_action_workgroup_active (organization_id, action_id, archived_at, position, id),
    CONSTRAINT ck_action_workgroup_kind CHECK (kind IN ('lead', 'custom', 'other')),
    CONSTRAINT fk_action_workgroup_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_workgroup_members (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    workgroup_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_action_workgroup_member (organization_id, action_id, workgroup_id, user_id),
    KEY idx_action_workgroup_member_user (organization_id, user_id),
    CONSTRAINT fk_action_wg_member_workgroup FOREIGN KEY (organization_id, action_id, workgroup_id)
        REFERENCES action_workgroups(organization_id, action_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_wg_member_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_tasks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(200) NOT NULL,
    is_done BOOLEAN NOT NULL DEFAULT FALSE,
    due_date DATE DEFAULT NULL,
    assigned_user_id BIGINT UNSIGNED DEFAULT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_action_tasks_active (organization_id, action_id, archived_at, position, id),
    KEY idx_action_tasks_assignee (assigned_user_id),
    KEY idx_action_tasks_creator (created_by_user_id),
    CONSTRAINT fk_action_task_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_task_assignee FOREIGN KEY (assigned_user_id)
        REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_action_task_creator FOREIGN KEY (created_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_notes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    author_user_id BIGINT UNSIGNED DEFAULT NULL,
    title VARCHAR(150) NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_action_notes_active (organization_id, action_id, archived_at, is_pinned, id),
    KEY idx_action_notes_author (author_user_id),
    CONSTRAINT fk_action_note_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_note_author FOREIGN KEY (author_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_attachments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    uploaded_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(120) NOT NULL,
    byte_size INT UNSIGNED NOT NULL,
    sha256_hex CHAR(64) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_action_attachments_active (organization_id, action_id, archived_at, id),
    KEY idx_action_attachments_uploader (uploaded_by_user_id),
    CONSTRAINT ck_action_attachment_size CHECK (byte_size > 0 AND byte_size <= 5242880),
    CONSTRAINT fk_action_attachment_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_attachment_uploader FOREIGN KEY (uploaded_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_material_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    material_id INT UNSIGNED DEFAULT NULL,
    group_id INT UNSIGNED DEFAULT NULL,
    quantity INT UNSIGNED NOT NULL DEFAULT 1,
    note VARCHAR(500) NOT NULL DEFAULT '',
    position INT UNSIGNED NOT NULL DEFAULT 0,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_action_material_active (organization_id, action_id, archived_at, position, id),
    KEY idx_action_material_ref (organization_id, material_id),
    KEY idx_action_group_ref (organization_id, group_id),
    CONSTRAINT ck_action_material_xor CHECK (
        (material_id IS NOT NULL AND group_id IS NULL)
        OR (material_id IS NULL AND group_id IS NOT NULL)
    ),
    CONSTRAINT ck_action_material_qty CHECK (quantity > 0),
    CONSTRAINT fk_action_material_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_material_item FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_action_material_group FOREIGN KEY (organization_id, group_id)
        REFERENCES material_groups(organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
