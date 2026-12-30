-- Action planner enhancements:
--   1. Multiple recipes per planner block (`action_planner_block_recipes`)
--   2. Ad-hoc (non-catalog) material rows (`action_planner_block_custom_materials`)
--   3. Block attachments (files <= 5 MB and external links) (`action_planner_block_attachments`)
--
-- Dependency note:
--   Follows `015_action_planner.sql`: hard composite foreign keys target
--   `action_planner_blocks(organization_id, id)` and `users(id)`. A hard FK to
--   `recipes(organization_id, id)` is intentionally omitted so migrations can be
--   applied independently; `ActionPlannerRepository` validates recipe ownership
--   against `recipes` whenever that table exists.

CREATE TABLE IF NOT EXISTS action_planner_block_recipes (
    organization_id BIGINT UNSIGNED NOT NULL,
    block_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (organization_id, block_id, recipe_id),
    UNIQUE KEY uq_planner_block_recipe_position (organization_id, block_id, position),
    KEY idx_planner_block_recipe_lookup (organization_id, recipe_id),
    CONSTRAINT fk_planner_block_recipe_block FOREIGN KEY (organization_id, block_id)
        REFERENCES action_planner_blocks(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill existing single recipe references idempotently.
INSERT IGNORE INTO action_planner_block_recipes (organization_id, block_id, recipe_id, position)
SELECT organization_id, id, recipe_id, 0
FROM action_planner_blocks
WHERE recipe_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS action_planner_block_custom_materials (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    block_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(160) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_planner_block_custom_material_position (organization_id, block_id, position),
    KEY idx_planner_block_custom_material_block (organization_id, block_id),
    CONSTRAINT ck_planner_block_custom_material_quantity CHECK (quantity > 0),
    CONSTRAINT fk_planner_block_custom_material_block FOREIGN KEY (organization_id, block_id)
        REFERENCES action_planner_blocks(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_planner_block_attachments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    block_id BIGINT UNSIGNED NOT NULL,
    uploaded_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'file',
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(120) NOT NULL,
    byte_size INT UNSIGNED DEFAULT NULL,
    sha256_hex CHAR(64) DEFAULT NULL,
    content MEDIUMBLOB DEFAULT NULL,
    external_url VARCHAR(2000) DEFAULT NULL,
    thumbnail_url VARCHAR(2000) DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_planner_block_attachments_active (organization_id, block_id, archived_at, id),
    KEY idx_planner_block_attachments_uploader (uploaded_by_user_id),
    CONSTRAINT ck_planner_block_attachment_kind CHECK (kind IN ('file', 'link')),
    CONSTRAINT ck_planner_block_attachment_payload CHECK (
        (
            kind = 'file'
            AND content IS NOT NULL
            AND byte_size IS NOT NULL
            AND byte_size > 0
            AND byte_size <= 5242880
            AND sha256_hex IS NOT NULL
            AND external_url IS NULL
        )
        OR (
            kind = 'link'
            AND external_url IS NOT NULL
            AND content IS NULL
            AND byte_size IS NULL
            AND sha256_hex IS NULL
        )
    ),
    CONSTRAINT fk_planner_block_attachment_block FOREIGN KEY (organization_id, block_id)
        REFERENCES action_planner_blocks(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_planner_block_attachment_uploader FOREIGN KEY (uploaded_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
