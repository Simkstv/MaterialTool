-- Organization-specific location suggestions. Existing material strings are never rewritten.
CREATE TABLE IF NOT EXISTS master_data_locations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(255) NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_master_location_name (organization_id, name),
    KEY idx_master_location_active (organization_id, archived_at),
    CONSTRAINT ck_master_location_revision CHECK (revision >= 1),
    CONSTRAINT fk_master_location_org FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Import existing active material locations, preserving the organization's vocabulary.
INSERT INTO master_data_locations (organization_id, name)
SELECT organization_id, MIN(TRIM(location))
FROM materials
WHERE archived_at IS NULL AND TRIM(location) <> '' AND TRIM(location) NOT REGEXP '[[:cntrl:]]'
GROUP BY organization_id, TRIM(location)
ON DUPLICATE KEY UPDATE id = master_data_locations.id;
