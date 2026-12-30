-- Photo attachments for material and material group manual logbook entries,
-- plus aligning damage_report_photos size limit to 5 MiB (5242880 bytes).

CREATE TABLE IF NOT EXISTS material_log_photos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    log_entry_id BIGINT UNSIGNED NOT NULL,
    uploaded_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(50) NOT NULL,
    byte_size INT UNSIGNED NOT NULL,
    sha256_hex CHAR(64) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_log_photo_organization (organization_id, id),
    KEY idx_material_log_photo_entry (organization_id, log_entry_id, id),
    KEY idx_material_log_photo_uploader (uploaded_by_user_id),
    CONSTRAINT ck_material_log_photo_mime CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT ck_material_log_photo_size CHECK (
        byte_size > 0 AND byte_size <= 5242880
    ),
    CONSTRAINT fk_material_log_photo_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_log_photo_entry FOREIGN KEY (log_entry_id)
        REFERENCES material_log_entries(id) ON DELETE CASCADE,
    CONSTRAINT fk_material_log_photo_uploader FOREIGN KEY (uploaded_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_group_log_photos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    log_entry_id BIGINT UNSIGNED NOT NULL,
    uploaded_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(50) NOT NULL,
    byte_size INT UNSIGNED NOT NULL,
    sha256_hex CHAR(64) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_material_group_log_photo_organization (organization_id, id),
    KEY idx_material_group_log_photo_entry (organization_id, log_entry_id, id),
    KEY idx_material_group_log_photo_uploader (uploaded_by_user_id),
    CONSTRAINT ck_material_group_log_photo_mime CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT ck_material_group_log_photo_size CHECK (
        byte_size > 0 AND byte_size <= 5242880
    ),
    CONSTRAINT fk_material_group_log_photo_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_material_group_log_photo_entry FOREIGN KEY (log_entry_id)
        REFERENCES material_group_log_entries(id) ON DELETE CASCADE,
    CONSTRAINT fk_material_group_log_photo_uploader FOREIGN KEY (uploaded_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Raise damage report photo limit from 2 MiB (2097152) to 5 MiB (5242880)
-- so all photo uploads share one consistent limit.
ALTER TABLE damage_report_photos
    DROP CONSTRAINT IF EXISTS ck_damage_photo_size,
    ADD CONSTRAINT ck_damage_photo_size CHECK (
        size_bytes > 0 AND size_bytes <= 5242880
    );
