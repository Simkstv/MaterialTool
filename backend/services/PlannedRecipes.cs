namespace Backend.Services;

internal static class PlannedRecipes
{
  // Rezepte aller aktiven Planerblöcke der Organisation @org. Alte Blöcke kennen nur recipe_id.
  internal const string Sql = """
    SELECT b.action_id, b.id AS block_id, b.block_date, b.start_minutes, br.recipe_id, br.position
    FROM action_planner_blocks b
    JOIN action_planner_block_recipes br ON br.organization_id = b.organization_id AND br.block_id = b.id
    WHERE b.organization_id = @org AND b.archived_at IS NULL
    UNION ALL
    SELECT b.action_id, b.id, b.block_date, b.start_minutes, b.recipe_id, 0
    FROM action_planner_blocks b
    WHERE b.organization_id = @org AND b.archived_at IS NULL AND b.recipe_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM action_planner_block_recipes br
        WHERE br.organization_id = b.organization_id AND br.block_id = b.id
      )
    """;
}
