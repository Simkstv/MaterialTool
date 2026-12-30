-- Organization-scoped material set presets for the "Aus Vorlage" flow.
-- Composite foreign keys prevent cross-organization references between presets and items.
CREATE TABLE IF NOT EXISTS material_presets (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(135) NOT NULL,
    category VARCHAR(50) NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_preset_organization (organization_id, id),
    KEY idx_material_preset_active (organization_id, archived_at),
    CONSTRAINT fk_material_preset_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_preset_items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    preset_id INT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    amount INT UNSIGNED NOT NULL,
    is_pool BOOLEAN NOT NULL DEFAULT FALSE,
    position INT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_preset_item_position (organization_id, preset_id, position),
    KEY idx_material_preset_item_preset (organization_id, preset_id),
    CONSTRAINT ck_material_preset_item_amount CHECK (amount > 0),
    CONSTRAINT fk_material_preset_item_preset FOREIGN KEY (organization_id, preset_id)
        REFERENCES material_presets(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
