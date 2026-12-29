-- Logical material groups are independent of physical material containers.
-- The composite foreign keys prevent cross-organization references.
CREATE TABLE IF NOT EXISTS material_groups (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(50) NOT NULL,
    notes TEXT NOT NULL,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    lock_reason VARCHAR(255) DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_group_organization (organization_id, id),
    KEY idx_material_group_active (organization_id, archived_at),
    CONSTRAINT fk_material_group_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_group_items (
    organization_id BIGINT UNSIGNED NOT NULL,
    group_id INT UNSIGNED NOT NULL,
    material_id INT UNSIGNED NOT NULL,
    amount INT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL,
    PRIMARY KEY (organization_id, group_id, material_id),
    UNIQUE KEY uq_material_group_item_position (organization_id, group_id, position),
    KEY idx_material_group_item_material (organization_id, material_id),
    CONSTRAINT ck_material_group_amount CHECK (amount > 0),
    CONSTRAINT fk_material_group_item_group FOREIGN KEY (organization_id, group_id)
        REFERENCES material_groups(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_material_group_item_material FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
