SET NAMES utf8mb4;

-- Planner copies: adjusting a recipe for a planner block creates a copy owned by the
-- planning organization. planner_source_id points to the shared original, which stays unchanged.
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS planner_source_id BIGINT UNSIGNED NULL AFTER created_by;

ALTER TABLE recipes
  ADD KEY IF NOT EXISTS idx_recipes_planner_source (planner_source_id, organization_id);

ALTER TABLE recipes
  DROP FOREIGN KEY IF EXISTS fk_recipes_planner_source;
ALTER TABLE recipes
  ADD CONSTRAINT fk_recipes_planner_source FOREIGN KEY (planner_source_id)
    REFERENCES recipes(id) ON DELETE RESTRICT;
