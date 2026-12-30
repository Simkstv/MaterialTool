SET NAMES utf8mb4;

-- Reverts 037: recipes can no longer be adjusted per planner block.
-- Blocks that use a copy point to the original again before the copies are removed,
-- otherwise the copies would show up as ordinary recipes in the shared cookbook.
UPDATE action_planner_blocks b
JOIN recipes r ON r.id = b.recipe_id
SET b.recipe_id = r.planner_source_id
WHERE r.planner_source_id IS NOT NULL;

-- IGNORE: a block may already contain the original next to its copy.
UPDATE IGNORE action_planner_block_recipes br
JOIN recipes r ON r.id = br.recipe_id
SET br.recipe_id = r.planner_source_id
WHERE r.planner_source_id IS NOT NULL;

DELETE br FROM action_planner_block_recipes br
JOIN recipes r ON r.id = br.recipe_id
WHERE r.planner_source_id IS NOT NULL;

-- Ingredients and steps of the copies are removed by ON DELETE CASCADE.
DELETE FROM recipes WHERE planner_source_id IS NOT NULL;

ALTER TABLE recipes DROP FOREIGN KEY IF EXISTS fk_recipes_planner_source;
ALTER TABLE recipes DROP KEY IF EXISTS idx_recipes_planner_source;
ALTER TABLE recipes DROP COLUMN planner_source_id;
