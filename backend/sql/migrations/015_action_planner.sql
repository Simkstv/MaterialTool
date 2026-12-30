-- Action planner blocks, assigned users, and material bookings per action.
--
-- Dependency note:
--   This migration logically references `actions(organization_id, id)` and
--   `action_workgroups(organization_id, action_id, id)` from `014_actions.sql`,
--   and `recipes(organization_id, id)` when cookbook persistence is added.
--   Hard foreign keys to those tables are intentionally omitted here so
--   migrations can be applied independently without failing if `014_actions.sql`
--   has not been executed yet. Application-level checks in
--   `ActionPlannerRepository` enforce cross-organization isolation and validate
--   referenced actions, workgroups, and recipes whenever those tables exist.
--
-- Composite foreign keys to `organizations(id)` and `materials(organization_id, id)`
-- strictly prevent cross-organization references for blocks and material bookings.

CREATE TABLE IF NOT EXISTS action_planner_blocks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    block_date DATE NOT NULL,
    start_minutes SMALLINT UNSIGNED NOT NULL,
    end_minutes SMALLINT UNSIGNED NOT NULL,
    title VARCHAR(160) NOT NULL,
    block_type VARCHAR(20) NOT NULL DEFAULT 'Programm',
    workgroup_id BIGINT UNSIGNED DEFAULT NULL,
    recipe_id BIGINT UNSIGNED DEFAULT NULL,
    notes_html MEDIUMTEXT DEFAULT NULL,
    preferred_col SMALLINT UNSIGNED DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    updated_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_planner_block_organization (organization_id, id),
    KEY idx_planner_blocks_action (organization_id, action_id, archived_at, block_date, start_minutes),
    KEY idx_planner_blocks_date (organization_id, archived_at, block_date, start_minutes),
    KEY idx_planner_blocks_workgroup (organization_id, workgroup_id),
    KEY idx_planner_blocks_recipe (organization_id, recipe_id),
    KEY idx_planner_blocks_created_by (created_by_user_id),
    KEY idx_planner_blocks_updated_by (updated_by_user_id),
    CONSTRAINT ck_planner_block_type CHECK (block_type IN ('Programm', 'Essen', 'Neutral')),
    CONSTRAINT ck_planner_block_time_range CHECK (start_minutes < end_minutes AND end_minutes <= 1440),
    CONSTRAINT fk_planner_block_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_planner_block_created_by FOREIGN KEY (created_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_planner_block_updated_by FOREIGN KEY (updated_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_planner_block_people (
    organization_id BIGINT UNSIGNED NOT NULL,
    block_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (organization_id, block_id, user_id),
    UNIQUE KEY uq_planner_block_person_position (organization_id, block_id, position),
    KEY idx_planner_block_person_user (organization_id, user_id),
    CONSTRAINT fk_planner_block_person_block FOREIGN KEY (organization_id, block_id)
        REFERENCES action_planner_blocks(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_planner_block_person_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_planner_block_materials (
    organization_id BIGINT UNSIGNED NOT NULL,
    block_id BIGINT UNSIGNED NOT NULL,
    material_id INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (organization_id, block_id, material_id),
    UNIQUE KEY uq_planner_block_material_position (organization_id, block_id, position),
    KEY idx_planner_block_material_lookup (organization_id, material_id),
    CONSTRAINT ck_planner_block_material_quantity CHECK (quantity > 0),
    CONSTRAINT fk_planner_block_material_block FOREIGN KEY (organization_id, block_id)
        REFERENCES action_planner_blocks(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_planner_block_material_material FOREIGN KEY (organization_id, material_id)
        REFERENCES materials(organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
