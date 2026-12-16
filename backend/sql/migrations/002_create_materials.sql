CREATE TABLE materials (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    parent_id INT UNSIGNED DEFAULT NULL,

    name VARCHAR(150) NOT NULL,
    description TEXT DEFAULT NULL,

    quantity INT UNSIGNED NOT NULL DEFAULT 1,
    target_quantity INT UNSIGNED DEFAULT NULL,

    category VARCHAR(50) NOT NULL,
    subcategory VARCHAR(100) DEFAULT NULL,

    location VARCHAR(255) NOT NULL,

    status VARCHAR(50) NOT NULL DEFAULT 'Im Lager',
    material_condition VARCHAR(50) NOT NULL DEFAULT 'Intakt',

    is_container BOOLEAN NOT NULL DEFAULT FALSE,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    archived_at DATETIME(6) DEFAULT NULL,

    PRIMARY KEY (id),

    UNIQUE KEY uq_material_organization (
        organization_id,
        id
    ),

    INDEX idx_material_parent (
        organization_id,
        parent_id
    ),

    INDEX idx_material_archived (
        organization_id,
        archived_at
    ),

    CONSTRAINT fk_material_organization
        FOREIGN KEY (organization_id)
        REFERENCES organizations(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_material_parent
        FOREIGN KEY (organization_id, parent_id)
        REFERENCES materials(organization_id, id)
        ON DELETE RESTRICT

) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;