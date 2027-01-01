SET NAMES utf8mb4;

-- Meals that need no recipe and planner days marked by hand.
-- Only adds things. Safe to run again.

-- 1) A meal without a recipe on purpose counts as planned.
ALTER TABLE action_planner_blocks
  ADD COLUMN IF NOT EXISTS no_recipe BOOLEAN NOT NULL DEFAULT FALSE AFTER recipe_id;

-- 2) Whether a day is finished is computed. Only what people set by hand is stored.
CREATE TABLE IF NOT EXISTS action_planner_day_states (
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    day_date DATE NOT NULL,
    is_done BOOLEAN NOT NULL,
    set_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    set_at DATETIME(6) NOT NULL,
    PRIMARY KEY (organization_id, action_id, day_date),
    KEY idx_planner_day_states_user (set_by_user_id),
    CONSTRAINT fk_planner_day_state_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_planner_day_state_user FOREIGN KEY (set_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
