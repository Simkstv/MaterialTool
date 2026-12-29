-- Apply once before deploying the organization logo feature.
-- Logos are included in normal MariaDB backups and survive release changes.
CREATE TABLE IF NOT EXISTS organization_logos (
  organization_id BIGINT UNSIGNED NOT NULL,
  png_data MEDIUMBLOB NOT NULL,
  PRIMARY KEY (organization_id),
  CONSTRAINT fk_organization_logos_organization
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
