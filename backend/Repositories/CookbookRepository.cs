using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Cookbook;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class CookbookRepository(
  DatabaseService databaseService
)
{
  private const string DateFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";

  private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

  // Only the creator may edit a recipe, without exception. Platform admins may additionally delete any recipe.
  private const string RecipeEditorFilter =
    "(r.organization_id = @org AND COALESCE(r.created_by = @actor, FALSE))";

  public Task<RecipeListDto> GetRecipesAsync(
    ulong actorId,
    ulong orgId,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, granted) =>
    {
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      // Recipes are shared: every organization with cookbook access reads all of them.
      // Writes stay limited to the creator (see LockRecipeAsync); only deleting is open to platform admins.
      var recipes = new List<RecipeBuilder>();
      await using (var cmd = Command(c, t, $"""
        SELECT r.id, r.organization_id, r.name, r.category, r.diet_form, r.tags_json, r.portions, r.image_data_url,
               r.revision, r.created_at, r.updated_at, NULLIF(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)), ''),
               {RecipeEditorFilter}, {OrganizationAccessRepository.IsPlatformAdmin}
        FROM recipes r
        LEFT JOIN users u ON u.id = r.created_by AND u.deleted_at IS NULL
        WHERE r.archived_at IS NULL
        ORDER BY r.updated_at DESC, r.id DESC;
        """, ("@org", orgId), ("@actor", actorId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
        {
          recipes.Add(ReadRecipeRow(reader, granted));
        }
      }

      if (recipes.Count > 0)
      {
        var lookup = recipes.ToDictionary(r => r.Id);
        await using (var cmd = Command(c, t, """
          SELECT i.recipe_id, i.name, i.amount, i.category, i.ingredient_type
          FROM recipe_ingredients i
          JOIN recipes r ON r.organization_id = i.organization_id AND r.id = i.recipe_id
          WHERE r.archived_at IS NULL
          ORDER BY i.recipe_id, i.position;
          """))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
          while (await reader.ReadAsync(ct))
          {
            // Another organization may have added a recipe since the first query.
            if (!lookup.TryGetValue(reader.GetUInt64(0), out var recipe)) continue;
            recipe.Ingredients.Add(new RecipeIngredientDto(
              reader.GetString(1),
              reader.GetString(2),
              reader.GetString(3),
              reader.IsDBNull(4) ? null : reader.GetString(4)
            ));
          }
        }

        await using (var cmd = Command(c, t, """
          SELECT s.recipe_id, s.title, s.ingredient_count, s.lines_json
          FROM recipe_steps s
          JOIN recipes r ON r.organization_id = s.organization_id AND r.id = s.recipe_id
          WHERE r.archived_at IS NULL
          ORDER BY s.recipe_id, s.position;
          """))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
          while (await reader.ReadAsync(ct))
          {
            if (!lookup.TryGetValue(reader.GetUInt64(0), out var recipe)) continue;
            var lines = ReadJson<List<List<RecipeStepSegmentDto>>>(reader.GetString(3)) ?? [];
            recipe.Steps.Add(new RecipeStepDto(
              reader.GetString(1),
              reader.GetUInt32(2),
              lines
            ));
          }
        }
      }

      return new RecipeListDto(org, recipes.Select(r => r.Build()).ToList());
    }, ct);

  public Task<RecipeDto> CreateRecipeAsync(
    ulong actorId,
    ulong orgId,
    RecipeWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.create"], async (c, t, granted) =>
    {
      await using var cmd = Command(c, t, """
        INSERT INTO recipes
          (organization_id, name, category, diet_form, tags_json, portions, image_data_url, revision, created_by)
        VALUES
          (@org, @name, @category, @dietForm, @tags, @portions, @image, 1, @actor);
        """,
        ("@org", orgId),
        ("@name", values.Name),
        ("@category", values.Category),
        ("@dietForm", values.DietForm),
        ("@tags", JsonSerializer.Serialize(values.Tags, JsonOptions)),
        ("@portions", values.Portions),
        ("@image", (object?)values.ImageDataUrl ?? DBNull.Value),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);

      var recipeId = checked((ulong)cmd.LastInsertedId);
      await ReplaceRecipeChildrenAsync(c, t, orgId, recipeId, values, ct);
      await AuditAsync(c, t, actorId, orgId, "Cookbook.recipe.create", "recipe",
        recipeId.ToString(CultureInfo.InvariantCulture),
        new { name = values.Name, category = values.Category, ingredientCount = values.Ingredients.Count, stepCount = values.Steps.Count },
        ct);

      return await ReadRecipeByIdAsync(c, t, actorId, orgId, recipeId, granted, ct);
    }, ct);

  public Task<RecipeDto> UpdateRecipeAsync(
    ulong actorId,
    ulong orgId,
    ulong recipeId,
    RecipeWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.edit"], async (c, t, granted) =>
    {
      var existingImage = await LockRecipeAsync(c, t, actorId, orgId, recipeId, values.Revision!.Value, ct);
      var nextImage = values.ImageDataUrl is not null
        ? values.ImageDataUrl
        : values.RemoveImage
          ? null
          : existingImage;

      await using var cmd = Command(c, t, """
        UPDATE recipes
        SET name = @name,
            category = @category,
            diet_form = @dietForm,
            tags_json = @tags,
            portions = @portions,
            image_data_url = @image,
            revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", recipeId),
        ("@name", values.Name),
        ("@category", values.Category),
        ("@dietForm", values.DietForm),
        ("@tags", JsonSerializer.Serialize(values.Tags, JsonOptions)),
        ("@portions", values.Portions),
        ("@image", (object?)nextImage ?? DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);

      await ReplaceRecipeChildrenAsync(c, t, orgId, recipeId, values, ct);
      await AuditAsync(c, t, actorId, orgId, "Cookbook.recipe.edit", "recipe",
        recipeId.ToString(CultureInfo.InvariantCulture),
        new { name = values.Name, category = values.Category, revision = values.Revision.Value + 1 },
        ct);

      return await ReadRecipeByIdAsync(c, t, actorId, orgId, recipeId, granted, ct);
    }, ct);

  public Task ArchiveRecipeAsync(
    ulong actorId,
    ulong orgId,
    ulong recipeId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, granted) =>
    {
      // Recipes are shared, so a platform admin may also delete one that belongs to another organization.
      bool byPlatformAdmin;
      await using (var check = Command(c, t, $"SELECT {OrganizationAccessRepository.IsPlatformAdmin};", ("@actor", actorId)))
        byPlatformAdmin = Convert.ToBoolean(await check.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);

      var (ownerOrgId, name) = (orgId, (string?)null);
      if (byPlatformAdmin)
      {
        (ownerOrgId, name) = await LockAnyRecipeAsync(c, t, recipeId, revision, ct);
      }
      else
      {
        RequirePermission(granted, ["Cookbook.delete"]);
        await LockRecipeAsync(c, t, actorId, orgId, recipeId, revision, ct);
      }

      await using var cmd = Command(c, t, """
        UPDATE recipes
        SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", ownerOrgId), ("@id", recipeId));
      await cmd.ExecuteNonQueryAsync(ct);

      // The entry belongs in the log of the organization that owned the recipe.
      await AuditAsync(c, t, actorId, ownerOrgId, "Cookbook.recipe.delete", "recipe",
        recipeId.ToString(CultureInfo.InvariantCulture),
        byPlatformAdmin
          ? (object)new { revision = revision + 1, name, byPlatformAdmin }
          : new { revision = revision + 1 },
        ct);
      return true;
    }, ct);

  public Task<RecipeUsageListDto> GetRecipeUsageAsync(
    ulong actorId,
    ulong orgId,
    ulong recipeId,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, _) =>
    {
      await EnsureRecipeExistsAsync(c, t, recipeId, ct);
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      var recId = recipeId.ToString(CultureInfo.InvariantCulture);

      // Query action_planner_blocks only if the planner schema exists in this database.
      var plannerColumns = await GetTableColumnsAsync(c, t, "action_planner_blocks", ct);
      var actionColumns = await GetTableColumnsAsync(c, t, "actions", ct);
      if (!plannerColumns.Contains("organization_id")
        || !plannerColumns.Contains("action_id")
        || !plannerColumns.Contains("recipe_id")
        || !actionColumns.Contains("organization_id")
        || !actionColumns.Contains("id")
        || !actionColumns.Contains("title"))
      {
        return new RecipeUsageListDto(org, recId, []);
      }

      var hasStartDate = actionColumns.Contains("start_date");
      var hasPortions = plannerColumns.Contains("portions");
      var hasArchivedAt = actionColumns.Contains("archived_at");

      var dateExpr = hasStartDate ? "a.start_date" : "NULL";
      var portionsExpr = hasPortions ? "COALESCE(b.portions, 0)" : "0";
      var archivedClause = hasArchivedAt ? "AND a.archived_at IS NULL" : "";

      // Wo ein Rezept eingeplant ist, gehört zum Inhalt der Aktion und bleibt ohne Zugang oder Modul verborgen.
      var entries = new List<RecipeUsageEntryDto>();
      await using var cmd = Command(c, t, $"""
        SELECT b.id, a.title, {dateExpr}, {portionsExpr}
        FROM action_planner_blocks b
        JOIN actions a ON a.organization_id = b.organization_id AND a.id = b.action_id
        WHERE b.organization_id = @org
          AND b.recipe_id = @recipeId
          {archivedClause}
          AND {ActionAccess.Predicate}
          AND EXISTS (SELECT 1 FROM organizations o WHERE o.id = @org AND (o.disabled_modules & @actionsModule) = 0)
        ORDER BY b.id DESC
        LIMIT 50;
        """, ("@org", orgId), ("@recipeId", recipeId), ("@actor", actorId), ("@actionsModule", OrganizationModulePolicy.Actions));
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        var dateLabel = reader.IsDBNull(2)
          ? ""
          : reader.GetDateTime(2).ToString("MMM yyyy", CultureInfo.GetCultureInfo("de-DE"));
        entries.Add(new RecipeUsageEntryDto(
          reader.GetValue(0)?.ToString() ?? "",
          reader.GetString(1),
          dateLabel,
          Convert.ToUInt32(reader.GetValue(3), CultureInfo.InvariantCulture)
        ));
      }

      return new RecipeUsageListDto(org, recId, entries);
    }, ct);

  public Task<CustomIngredientListDto> GetCustomIngredientsAsync(
    ulong actorId,
    ulong orgId,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, _) =>
    {
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      var ingredients = new List<CustomIngredientDto>();
      await using var cmd = Command(c, t, """
        SELECT id, name, default_unit, category, default_type, updated_at
        FROM custom_ingredients
        WHERE organization_id = @org
        ORDER BY updated_at DESC, id DESC
        LIMIT 200;
        """, ("@org", orgId));
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        ingredients.Add(new CustomIngredientDto(
          reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
          org,
          reader.GetString(1),
          reader.GetString(2),
          reader.GetString(3),
          reader.GetString(4),
          FormatDate(reader.GetDateTime(5))
        ));
      }
      return new CustomIngredientListDto(org, ingredients);
    }, ct);

  private static CustomIngredientDto ReadCustomIngredient(MySqlDataReader reader, ulong orgId) => new(
    reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture), orgId.ToString(CultureInfo.InvariantCulture),
    reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetString(4),
    FormatDate(reader.GetDateTime(5)));

  private static async Task<CustomIngredientDto?> FindCustomIngredientAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, string normalizedName, CancellationToken ct)
  {
    await using var select = Command(c, t, """
      SELECT id, name, default_unit, category, default_type, updated_at
      FROM custom_ingredients
      WHERE organization_id = @org AND normalized_name = @normalized FOR UPDATE;
      """, ("@org", orgId), ("@normalized", normalizedName));
    await using var reader = await select.ExecuteReaderAsync(ct);
    return await reader.ReadAsync(ct) ? ReadCustomIngredient(reader, orgId) : null;
  }

  public Task<CustomIngredientDto> UpsertCustomIngredientAsync(
    ulong actorId,
    ulong orgId,
    CustomIngredientWriteValues values,
    string mode, string? expectedId, string? expectedUpdatedAt,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.create", "Cookbook.edit"], async (c, t, granted) =>
    {
      // ExecuteCookbookAsync holds the organization row lock, so the existence
      // check, operation-specific permission and subsequent write are serialized.
      var previous = await FindCustomIngredientAsync(c, t, orgId, values.NormalizedName, ct);
      if (previous is null)
      {
        if (mode == "edit")
          throw new AppException(409, "INGREDIENT_CONFLICT", "Die Zutat wurde zwischenzeitlich geändert oder entfernt.");
        RequirePermission(granted, ["Cookbook.create"]);
      }
      else
      {
        if (mode == "learn") return previous; // Recipe learning must not overwrite managed values.
        if (mode == "create")
          throw new AppException(409, "INGREDIENT_EXISTS", "Eine Zutat mit diesem Namen existiert bereits.");
        RequirePermission(granted, ["Cookbook.edit"]);
        if (mode == "edit" && (previous.Id != expectedId || previous.UpdatedAt != expectedUpdatedAt))
          throw new AppException(409, "INGREDIENT_CONFLICT", "Die Zutat wurde zwischenzeitlich geändert. Lade die Liste neu.");
        if (previous.Name == values.Name && previous.DefaultUnit == values.DefaultUnit
            && previous.Category == values.Category && previous.DefaultType == values.DefaultType)
          return previous;
      }
      if (previous is null)
      {
        await using var cmd = Command(c, t, """
          INSERT INTO custom_ingredients
            (organization_id, name, normalized_name, default_unit, category, default_type, created_by)
          VALUES (@org, @name, @normalized, @unit, @category, @type, @actor);
          """, ("@org", orgId), ("@name", values.Name), ("@normalized", values.NormalizedName),
          ("@unit", values.DefaultUnit), ("@category", values.Category), ("@type", values.DefaultType), ("@actor", actorId));
        await cmd.ExecuteNonQueryAsync(ct);
      }
      else
      {
        await using var cmd = Command(c, t, """
          UPDATE custom_ingredients SET name = @name, default_unit = @unit, category = @category,
            default_type = @type, updated_at = CURRENT_TIMESTAMP(6)
          WHERE organization_id = @org AND id = @id;
          """, ("@org", orgId), ("@id", ulong.Parse(previous.Id, CultureInfo.InvariantCulture)), ("@name", values.Name),
          ("@unit", values.DefaultUnit), ("@category", values.Category), ("@type", values.DefaultType));
        await cmd.ExecuteNonQueryAsync(ct);
      }
      var saved = await FindCustomIngredientAsync(c, t, orgId, values.NormalizedName, ct)
        ?? throw new AppException(500, "INGREDIENT_SAVE_FAILED", "Die Zutat konnte nicht gespeichert werden.");
      await AuditAsync(c, t, actorId, orgId, previous is null ? "Cookbook.ingredient.create" : "Cookbook.ingredient.update",
        "custom_ingredient", saved.Id, new { }, ct);
      return saved;
    }, ct);

  public Task DeleteCustomIngredientAsync(
    ulong actorId,
    ulong orgId,
    ulong ingredientId,
    string? expectedUpdatedAt,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.delete"], async (c, t, _) =>
    {
      await using (var select = Command(c, t, """
        SELECT updated_at FROM custom_ingredients WHERE organization_id = @org AND id = @id FOR UPDATE;
        """, ("@org", orgId), ("@id", ingredientId)))
      {
        var current = await select.ExecuteScalarAsync(ct);
        if (current is not DateTime timestamp)
          throw new AppException(404, "INGREDIENT_NOT_FOUND", "Die benutzerdefinierte Zutat wurde nicht gefunden.");
        if (expectedUpdatedAt is not null && FormatDate(timestamp) != expectedUpdatedAt)
          throw new AppException(409, "INGREDIENT_CONFLICT", "Die Zutat wurde zwischenzeitlich geändert. Lade die Liste neu.");
      }
      await using var cmd = Command(c, t, """
        DELETE FROM custom_ingredients
        WHERE organization_id = @org AND id = @id;
        """, ("@org", orgId), ("@id", ingredientId));
      var affected = await cmd.ExecuteNonQueryAsync(ct);
      if (affected == 0)
        throw new AppException(404, "INGREDIENT_NOT_FOUND", "Die benutzerdefinierte Zutat wurde nicht gefunden.");
      await AuditAsync(c, t, actorId, orgId, "Cookbook.ingredient.delete", "custom_ingredient",
        ingredientId.ToString(CultureInfo.InvariantCulture), new { }, ct);
      return true;
    }, ct);

  public Task<ShoppingListCollectionDto> GetShoppingListsAsync(
    ulong actorId,
    ulong orgId,
    string? actionKey,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, _) =>
    {
      if (actionKey is not null)
        await ActionAccess.RequireReadableForKeyAsync(c, t, actorId, orgId, actionKey, ct);
      var lists = await LoadShoppingListsAsync(c, t, orgId, actionKey is null ? null : [actionKey], ct);

      // Ohne Filter nur Listen von Aktionen, zu denen die Person Zugang hat.
      if (actionKey is null && lists.Count > 0)
      {
        var lockedKeys = (await ActionAccess.LoadLockedIdsAsync(c, t, actorId, orgId, ct))
          .Select(id => id.ToString(CultureInfo.InvariantCulture))
          .ToHashSet(StringComparer.Ordinal);
        lists.RemoveAll(list => lockedKeys.Contains(list.ActionKey));
      }

      return new ShoppingListCollectionDto(orgId.ToString(CultureInfo.InvariantCulture), lists);
    }, ct);

  // actionKeys null: alle Listen der Organisation. Den Zugang zur Aktion prüft der Aufrufer.
  private static async Task<List<ShoppingListDto>> LoadShoppingListsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    IReadOnlyList<string>? actionKeys,
    CancellationToken ct
  )
  {
    var org = orgId.ToString(CultureInfo.InvariantCulture);
    var parameters = new List<(string Name, object Value)> { ("@org", orgId) };
    var keyFilter = "";
    if (actionKeys is not null)
    {
      if (actionKeys.Count == 0) return [];
      parameters.AddRange(actionKeys.Select((key, i) => ($"@key{i}", (object)key)));
      keyFilter = $"AND l.action_key IN ({string.Join(", ", actionKeys.Select((_, i) => $"@key{i}"))})";
    }

    var lists = new List<ShoppingListBuilder>();
    await using (var cmd = Command(c, t, $"""
      SELECT l.id, l.action_key, l.recipe_entry_keys_json, l.portion_overrides_json,
             l.hidden_ingredient_keys_json, l.revision, l.created_at, l.updated_at
      FROM shopping_lists l
      WHERE l.organization_id = @org AND l.archived_at IS NULL {keyFilter}
      ORDER BY l.created_at ASC, l.id ASC;
      """, [.. parameters]))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        lists.Add(new ShoppingListBuilder(
          reader.GetUInt64(0),
          org,
          reader.GetString(1),
          ReadJson<List<string>>(reader.GetString(2)) ?? [],
          ReadJson<Dictionary<string, uint>>(reader.GetString(3)) ?? new Dictionary<string, uint>(StringComparer.Ordinal),
          ReadJson<List<string>>(reader.GetString(4)) ?? [],
          reader.GetUInt32(5),
          FormatDate(reader.GetDateTime(6)),
          FormatDate(reader.GetDateTime(7))
        ));
      }
    }
    if (lists.Count == 0) return [];

    var lookup = lists.ToDictionary(l => l.Id);
    await using (var cmd = Command(c, t, $"""
      SELECT i.shopping_list_id, i.id, i.item_key, i.is_custom, i.name, i.amount, i.category, i.is_checked, i.position
      FROM shopping_list_items i
      JOIN shopping_lists l ON l.organization_id = i.organization_id AND l.id = i.shopping_list_id
      WHERE i.organization_id = @org AND l.archived_at IS NULL {keyFilter}
      ORDER BY i.shopping_list_id, i.is_custom DESC, i.position ASC, i.id ASC;
      """, [.. parameters]))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        if (!lookup.TryGetValue(reader.GetUInt64(0), out var list)) continue;
        list.Items.Add(new ShoppingListItemDto(
          reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
          reader.GetString(2),
          reader.GetBoolean(3),
          reader.GetString(4),
          reader.GetString(5),
          reader.GetString(6),
          reader.GetBoolean(7),
          reader.GetUInt32(8)
        ));
      }
    }

    return lists.Select(l => l.Build()).ToList();
  }

  public Task<ShoppingListDto> CreateShoppingListAsync(
    ulong actorId,
    ulong orgId,
    ShoppingListWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.create"], async (c, t, _) =>
    {
      await ActionAccess.RequireForKeyAsync(c, t, actorId, orgId, values.ActionKey, ct);
      await using var cmd = Command(c, t, """
        INSERT INTO shopping_lists
          (organization_id, action_key, recipe_entry_keys_json, portion_overrides_json, hidden_ingredient_keys_json, revision, created_by)
        VALUES
          (@org, @actionKey, @entryKeys, @overrides, @hiddenKeys, 1, @actor);
        """,
        ("@org", orgId),
        ("@actionKey", values.ActionKey),
        ("@entryKeys", JsonSerializer.Serialize(values.RecipeEntryKeys, JsonOptions)),
        ("@overrides", JsonSerializer.Serialize(values.RecipePortionOverrides, JsonOptions)),
        ("@hiddenKeys", JsonSerializer.Serialize(values.HiddenIngredientKeys, JsonOptions)),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);

      var listId = checked((ulong)cmd.LastInsertedId);
      await ReplaceShoppingListItemsAsync(c, t, actorId, orgId, listId, values, ct);
      await AuditAsync(c, t, actorId, orgId, "Cookbook.shopping_list.create", "shopping_list",
        listId.ToString(CultureInfo.InvariantCulture),
        new { actionKey = values.ActionKey, recipeCount = values.RecipeEntryKeys.Count },
        ct);

      return await ReadShoppingListByIdAsync(c, t, orgId, listId, ct);
    }, ct);

  public Task<ShoppingListDto> UpdateShoppingListAsync(
    ulong actorId,
    ulong orgId,
    ulong listId,
    ShoppingListWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.edit"], async (c, t, _) =>
    {
      await LockShoppingListAsync(c, t, actorId, orgId, listId, values.Revision!.Value, ct);
      await ActionAccess.RequireForKeyAsync(c, t, actorId, orgId, values.ActionKey, ct);
      await using var cmd = Command(c, t, """
        UPDATE shopping_lists
        SET action_key = @actionKey,
            recipe_entry_keys_json = @entryKeys,
            portion_overrides_json = @overrides,
            hidden_ingredient_keys_json = @hiddenKeys,
            revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", listId),
        ("@actionKey", values.ActionKey),
        ("@entryKeys", JsonSerializer.Serialize(values.RecipeEntryKeys, JsonOptions)),
        ("@overrides", JsonSerializer.Serialize(values.RecipePortionOverrides, JsonOptions)),
        ("@hiddenKeys", JsonSerializer.Serialize(values.HiddenIngredientKeys, JsonOptions)));
      await cmd.ExecuteNonQueryAsync(ct);

      await ReplaceShoppingListItemsAsync(c, t, actorId, orgId, listId, values, ct);
      await AuditAsync(c, t, actorId, orgId, "Cookbook.shopping_list.edit", "shopping_list",
        listId.ToString(CultureInfo.InvariantCulture),
        new { actionKey = values.ActionKey, revision = values.Revision.Value + 1 },
        ct);

      return await ReadShoppingListByIdAsync(c, t, orgId, listId, ct);
    }, ct);

  public Task ArchiveShoppingListAsync(
    ulong actorId,
    ulong orgId,
    ulong listId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.delete"], async (c, t, _) =>
    {
      await LockShoppingListAsync(c, t, actorId, orgId, listId, revision, ct);
      await using var cmd = Command(c, t, """
        UPDATE shopping_lists
        SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", listId));
      await cmd.ExecuteNonQueryAsync(ct);

      await AuditAsync(c, t, actorId, orgId, "Cookbook.shopping_list.delete", "shopping_list",
        listId.ToString(CultureInfo.InvariantCulture),
        new { revision = revision + 1 },
        ct);
      return true;
    }, ct);

  public Task<ShoppingListDto> SetShoppingItemCheckedAsync(
    ulong actorId,
    ulong orgId,
    ulong listId,
    ShoppingItemCheckedValues values,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.edit"], async (c, t, _) =>
    {
      await LockShoppingListAsync(c, t, actorId, orgId, listId, values.Revision, ct);

      if (values.ItemId.HasValue)
      {
        await using var cmd = Command(c, t, """
          UPDATE shopping_list_items
          SET is_checked = @checked,
              checked_by = @actor,
              checked_at = CASE WHEN @checked THEN UTC_TIMESTAMP(6) ELSE NULL END
          WHERE organization_id = @org AND shopping_list_id = @listId AND id = @itemId;
          """,
          ("@org", orgId),
          ("@listId", listId),
          ("@itemId", values.ItemId.Value),
          ("@checked", values.IsChecked),
          ("@actor", actorId));
        if (await cmd.ExecuteNonQueryAsync(ct) == 0)
          throw new AppException(404, "SHOPPING_ITEM_NOT_FOUND", "Der Einkaufsartikel wurde nicht gefunden.");
      }
      else
      {
        await using var cmd = Command(c, t, """
          INSERT INTO shopping_list_items
            (organization_id, shopping_list_id, item_key, is_custom, name, amount, category, is_checked, position, checked_by, checked_at)
          VALUES
            (@org, @listId, @itemKey, FALSE, '', '', '', @checked, 0, @actor, CASE WHEN @checked THEN UTC_TIMESTAMP(6) ELSE NULL END)
          ON DUPLICATE KEY UPDATE
            is_checked = VALUES(is_checked),
            checked_by = VALUES(checked_by),
            checked_at = VALUES(checked_at),
            updated_at = CURRENT_TIMESTAMP(6);
          """,
          ("@org", orgId),
          ("@listId", listId),
          ("@itemKey", values.ItemKey!),
          ("@checked", values.IsChecked),
          ("@actor", actorId));
        await cmd.ExecuteNonQueryAsync(ct);
      }

      await using (var bump = Command(c, t, """
        UPDATE shopping_lists
        SET revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", listId)))
      {
        await bump.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "Cookbook.shopping_list.check", "shopping_list",
        listId.ToString(CultureInfo.InvariantCulture),
        new { itemId = values.ItemId?.ToString(CultureInfo.InvariantCulture), itemKey = values.ItemKey, isChecked = values.IsChecked, revision = values.Revision + 1 },
        ct);

      return await ReadShoppingListByIdAsync(c, t, orgId, listId, ct);
    }, ct);

  // Aktionen, für die gerade eingekauft wird: ab zwei Tagen vor Beginn bis zum letzten Tag.
  public Task<ShoppingQuickAccessDto> GetShoppingQuickAccessAsync(
    ulong actorId,
    ulong orgId,
    CancellationToken ct = default
  ) =>
    ExecuteCookbookAsync(actorId, orgId, ["Cookbook.view"], async (c, t, _) =>
    {
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      var today = ActionTaskRules.Today(DateTimeOffset.UtcNow).ToDateTime(TimeOnly.MinValue);
      var actions = new List<(string Id, string Title, string StartDate, string EndDate)>();
      await using (var cmd = Command(c, t, $"""
        SELECT a.id, a.title, a.start_date, a.end_date
        FROM actions a
        WHERE a.organization_id = @org
          AND a.archived_at IS NULL
          AND a.module_shopping = 1
          AND a.start_date <= DATE_ADD(@today, INTERVAL 2 DAY)
          AND a.end_date >= @today
          AND EXISTS (
            SELECT 1 FROM shopping_lists l
            WHERE l.organization_id = a.organization_id
              AND l.action_key = CAST(a.id AS CHAR) COLLATE utf8mb4_unicode_ci
              AND l.archived_at IS NULL
          )
          AND {ActionAccess.Predicate}
        ORDER BY a.start_date ASC, a.id ASC;
        """, ("@org", orgId), ("@actor", actorId), ("@today", today)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          actions.Add((
            reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
            reader.GetString(1),
            reader.GetDateTime(2).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            reader.GetDateTime(3).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
      }
      if (actions.Count == 0) return new ShoppingQuickAccessDto(org, []);

      var actionKeys = actions.Select(a => a.Id).ToList();
      var lists = (await LoadShoppingListsAsync(c, t, orgId, actionKeys, ct)).ToLookup(l => l.ActionKey);
      var entries = await LoadPlannedRecipesAsync(c, t, orgId, actionKeys, ct);
      return new ShoppingQuickAccessDto(org, actions.Select(a => new ShoppingQuickAccessActionDto(
        a.Id, org, a.Title, a.StartDate, a.EndDate, lists[a.Id].ToList(), entries[a.Id].ToList()
      )).ToList());
    }, ct);

  // Geplante Rezepte je Aktion mit dem Schlüssel, den auch die Einkaufslisten verwenden.
  private static async Task<ILookup<string, ShoppingRecipeEntryDto>> LoadPlannedRecipesAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    IReadOnlyList<string> actionIds,
    CancellationToken ct
  )
  {
    var filter = string.Join(", ", actionIds.Select((_, i) => $"@action{i}"));
    (string, object)[] parameters = [("@org", orgId), .. actionIds.Select((id, i) => ($"@action{i}", (object)id))];

    var ingredients = new Dictionary<ulong, List<RecipeIngredientDto>>();
    var rows = new List<(string ActionId, ShoppingRecipeEntryDto Entry)>();
    await using (var cmd = Command(c, t, $"""
      SELECT p.action_id, p.block_id, p.block_date, r.id, r.name, r.portions
      FROM ({PlannedRecipes.Sql}) p
      JOIN recipes r ON r.id = p.recipe_id AND r.archived_at IS NULL
      WHERE p.action_id IN ({filter})
      ORDER BY p.block_date, p.start_minutes, p.block_id, p.position, r.id;
      """, parameters))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var recipeId = reader.GetUInt64(3);
        if (!ingredients.TryGetValue(recipeId, out var list)) ingredients[recipeId] = list = [];
        rows.Add((
          reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
          new ShoppingRecipeEntryDto(
            new TaskPlannedRecipe(reader.GetUInt64(1), recipeId, 0).EntryKey,
            reader.GetDateTime(2).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            new ShoppingRecipeDto(
              recipeId.ToString(CultureInfo.InvariantCulture), reader.GetString(4), reader.GetUInt32(5), list))));
      }
    }

    if (ingredients.Count > 0)
    {
      await using var cmd = Command(c, t, $"""
        SELECT i.recipe_id, i.name, i.amount, i.category, i.ingredient_type
        FROM recipe_ingredients i
        WHERE i.recipe_id IN ({string.Join(", ", ingredients.Keys.Select((_, i) => $"@recipe{i}"))})
        ORDER BY i.recipe_id, i.position;
        """, [.. ingredients.Keys.Select((id, i) => ($"@recipe{i}", (object)id))]);
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
        ingredients[reader.GetUInt64(0)].Add(new RecipeIngredientDto(
          reader.GetString(1), reader.GetString(2), reader.GetString(3),
          reader.IsDBNull(4) ? null : reader.GetString(4)));
    }

    return rows.ToLookup(row => row.ActionId, row => row.Entry);
  }

  private async Task<T> ExecuteCookbookAsync<T>(
    ulong actorId,
    ulong orgId,
    string[] anyPermissions,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> action,
    CancellationToken ct
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await using (var cmd = Command(c, t, """
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active' FOR UPDATE;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask, CultureInfo.InvariantCulture) & OrganizationModulePolicy.Cookbook) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Das Kochbuch-Modul ist für die Organisation nicht verfügbar.");
    }

    var granted = new HashSet<string>(StringComparer.Ordinal);
    await using (var cmd = Command(c, t, """
      SELECT p.permission_key FROM effective_organization_permissions p
      JOIN users u ON u.id = p.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE p.organization_id = @org AND p.user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
        granted.Add(reader.GetString(0));
    }

    RequirePermission(granted, ["Cookbook.view"]);
    RequirePermission(granted, anyPermissions);

    var result = await action(c, t, granted);
    await t.CommitAsync(ct);
    return result;
  }

  private static void RequirePermission(HashSet<string> granted, string[] anyPermissions)
  {
    if (granted.Contains("Cookbook.all")) return;
    if (anyPermissions.Any(granted.Contains)) return;
    throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion im Kochbuch.");
  }

  private static bool MayEditRecipes(HashSet<string> granted) =>
    granted.Contains("Cookbook.all") || granted.Contains("Cookbook.edit");

  private static bool MayDeleteRecipes(HashSet<string> granted) =>
    granted.Contains("Cookbook.all") || granted.Contains("Cookbook.delete");

  private static async Task<string?> LockRecipeAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong recipeId,
    uint revision,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, $"""
      SELECT r.revision, r.image_data_url, {RecipeEditorFilter} FROM recipes r
      WHERE r.organization_id = @org AND r.id = @id AND r.archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", recipeId), ("@actor", actorId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "RECIPE_NOT_FOUND", "Das Rezept wurde nicht gefunden.");
    if (!reader.GetBoolean(2))
      throw new AppException(403, "RECIPE_NOT_CREATOR", "Nur wer das Rezept erstellt hat, darf es bearbeiten oder löschen.");
    if (reader.GetUInt32(0) != revision)
      throw new AppException(409, "RECIPE_REVISION_CONFLICT", "Das Rezept wurde zwischenzeitlich geändert. Lade es erneut.");
    return reader.IsDBNull(1) ? null : reader.GetString(1);
  }

  // Only for platform admins: the caller checks the role.
  private static async Task<(ulong OrganizationId, string? Name)> LockAnyRecipeAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong recipeId,
    uint revision,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT revision, organization_id, name FROM recipes
      WHERE id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@id", recipeId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "RECIPE_NOT_FOUND", "Das Rezept wurde nicht gefunden.");
    if (reader.GetUInt32(0) != revision)
      throw new AppException(409, "RECIPE_REVISION_CONFLICT", "Das Rezept wurde zwischenzeitlich geändert. Lade es erneut.");
    return (reader.GetUInt64(1), reader.GetString(2));
  }

  private static async Task EnsureRecipeExistsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong recipeId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM recipes WHERE id = @id;
      """, ("@id", recipeId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(404, "RECIPE_NOT_FOUND", "Das Rezept wurde nicht gefunden.");
  }

  private static async Task ReplaceRecipeChildrenAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong recipeId,
    RecipeWriteValues values,
    CancellationToken ct
  )
  {
    await using (var delIng = Command(c, t,
      "DELETE FROM recipe_ingredients WHERE organization_id = @org AND recipe_id = @recipeId;",
      ("@org", orgId), ("@recipeId", recipeId)))
      await delIng.ExecuteNonQueryAsync(ct);

    await using (var delSteps = Command(c, t,
      "DELETE FROM recipe_steps WHERE organization_id = @org AND recipe_id = @recipeId;",
      ("@org", orgId), ("@recipeId", recipeId)))
      await delSteps.ExecuteNonQueryAsync(ct);

    for (var i = 0; i < values.Ingredients.Count; i++)
    {
      var ing = values.Ingredients[i];
      await using var cmd = Command(c, t, """
        INSERT INTO recipe_ingredients
          (organization_id, recipe_id, position, name, amount, category, ingredient_type)
        VALUES
          (@org, @recipeId, @pos, @name, @amount, @category, @type);
        """,
        ("@org", orgId),
        ("@recipeId", recipeId),
        ("@pos", i),
        ("@name", ing.Name),
        ("@amount", ing.Amount),
        ("@category", ing.Category),
        ("@type", (object?)ing.Type ?? DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);
    }

    for (var i = 0; i < values.Steps.Count; i++)
    {
      var step = values.Steps[i];
      await using var cmd = Command(c, t, """
        INSERT INTO recipe_steps
          (organization_id, recipe_id, position, title, ingredient_count, lines_json)
        VALUES
          (@org, @recipeId, @pos, @title, @count, @lines);
        """,
        ("@org", orgId),
        ("@recipeId", recipeId),
        ("@pos", i),
        ("@title", step.Title),
        ("@count", step.IngredientCount),
        ("@lines", JsonSerializer.Serialize(step.Lines, JsonOptions)));
      await cmd.ExecuteNonQueryAsync(ct);
    }
  }

  private static RecipeBuilder ReadRecipeRow(MySqlDataReader reader, HashSet<string> granted) => new(
    reader.GetUInt64(0),
    reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
    reader.GetString(2),
    reader.GetString(3),
    reader.GetString(4),
    ReadJson<List<string>>(reader.GetString(5)) ?? [],
    reader.GetUInt32(6),
    reader.IsDBNull(7) ? null : reader.GetString(7),
    reader.GetUInt32(8),
    FormatDate(reader.GetDateTime(9)),
    FormatDate(reader.GetDateTime(10)),
    reader.IsDBNull(11) ? null : reader.GetString(11),
    MayEditRecipes(granted) && reader.GetBoolean(12),
    reader.GetBoolean(13) || (MayDeleteRecipes(granted) && reader.GetBoolean(12))
  );

  private static async Task<RecipeDto> ReadRecipeByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong recipeId,
    HashSet<string> granted,
    CancellationToken ct
  )
  {
    RecipeBuilder builder;
    await using (var cmd = Command(c, t, $"""
      SELECT r.id, r.organization_id, r.name, r.category, r.diet_form, r.tags_json, r.portions, r.image_data_url,
             r.revision, r.created_at, r.updated_at, NULLIF(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)), ''),
             {RecipeEditorFilter}, {OrganizationAccessRepository.IsPlatformAdmin}
      FROM recipes r
      LEFT JOIN users u ON u.id = r.created_by AND u.deleted_at IS NULL
      WHERE r.organization_id = @org AND r.id = @id AND r.archived_at IS NULL;
      """, ("@org", orgId), ("@id", recipeId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "RECIPE_NOT_FOUND", "Das Rezept wurde nicht gefunden.");
      builder = ReadRecipeRow(reader, granted);
    }

    await using (var cmd = Command(c, t, """
      SELECT name, amount, category, ingredient_type
      FROM recipe_ingredients
      WHERE organization_id = @org AND recipe_id = @id
      ORDER BY position;
      """, ("@org", orgId), ("@id", recipeId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        builder.Ingredients.Add(new RecipeIngredientDto(
          reader.GetString(0),
          reader.GetString(1),
          reader.GetString(2),
          reader.IsDBNull(3) ? null : reader.GetString(3)
        ));
      }
    }

    await using (var cmd = Command(c, t, """
      SELECT title, ingredient_count, lines_json
      FROM recipe_steps
      WHERE organization_id = @org AND recipe_id = @id
      ORDER BY position;
      """, ("@org", orgId), ("@id", recipeId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        builder.Steps.Add(new RecipeStepDto(
          reader.GetString(0),
          reader.GetUInt32(1),
          ReadJson<List<List<RecipeStepSegmentDto>>>(reader.GetString(2)) ?? []
        ));
      }
    }

    return builder.Build();
  }

  private static async Task LockShoppingListAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong listId,
    uint revision,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT revision, action_key FROM shopping_lists
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", listId));
    uint current;
    string actionKey;
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "SHOPPING_LIST_NOT_FOUND", "Die Einkaufsliste wurde nicht gefunden.");
      current = reader.GetUInt32(0);
      actionKey = reader.GetString(1);
    }
    await ActionAccess.RequireForKeyAsync(c, t, actorId, orgId, actionKey, ct);
    if (current != revision)
      throw new AppException(409, "SHOPPING_LIST_REVISION_CONFLICT", "Die Einkaufsliste wurde zwischenzeitlich geändert. Lade sie erneut.");
  }

  private static async Task ReplaceShoppingListItemsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong listId,
    ShoppingListWriteValues values,
    CancellationToken ct
  )
  {
    await using (var del = Command(c, t,
      "DELETE FROM shopping_list_items WHERE organization_id = @org AND shopping_list_id = @listId;",
      ("@org", orgId), ("@listId", listId)))
      await del.ExecuteNonQueryAsync(ct);

    var checkedSet = new HashSet<string>(values.CheckedIngredientKeys, StringComparer.Ordinal);
    var insertedKeys = new HashSet<string>(StringComparer.Ordinal);

    for (var i = 0; i < values.CustomItems.Count; i++)
    {
      var item = values.CustomItems[i];
      var isChecked = item.IsChecked || checkedSet.Contains(item.ItemKey);
      insertedKeys.Add(item.ItemKey);
      await using var cmd = Command(c, t, """
        INSERT INTO shopping_list_items
          (organization_id, shopping_list_id, item_key, is_custom, name, amount, category, is_checked, position, checked_by, checked_at)
        VALUES
          (@org, @listId, @itemKey, TRUE, @name, @amount, @category, @checked, @pos, @actor, CASE WHEN @checked THEN UTC_TIMESTAMP(6) ELSE NULL END);
        """,
        ("@org", orgId),
        ("@listId", listId),
        ("@itemKey", item.ItemKey),
        ("@name", item.Name),
        ("@amount", item.Amount),
        ("@category", item.Category),
        ("@checked", isChecked),
        ("@pos", i),
        ("@actor", isChecked ? (object)actorId : DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);
    }

    var position = 0;
    foreach (var checkedKey in values.CheckedIngredientKeys)
    {
      if (!insertedKeys.Add(checkedKey)) continue;
      await using var cmd = Command(c, t, """
        INSERT INTO shopping_list_items
          (organization_id, shopping_list_id, item_key, is_custom, name, amount, category, is_checked, position, checked_by, checked_at)
        VALUES
          (@org, @listId, @itemKey, FALSE, '', '', '', TRUE, @pos, @actor, UTC_TIMESTAMP(6));
        """,
        ("@org", orgId),
        ("@listId", listId),
        ("@itemKey", checkedKey),
        ("@pos", position++),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task<ShoppingListDto> ReadShoppingListByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong listId,
    CancellationToken ct
  )
  {
    var org = orgId.ToString(CultureInfo.InvariantCulture);
    ShoppingListBuilder builder;
    await using (var cmd = Command(c, t, """
      SELECT id, action_key, recipe_entry_keys_json, portion_overrides_json,
             hidden_ingredient_keys_json, revision, created_at, updated_at
      FROM shopping_lists
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", listId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "SHOPPING_LIST_NOT_FOUND", "Die Einkaufsliste wurde nicht gefunden.");
      builder = new ShoppingListBuilder(
        reader.GetUInt64(0),
        org,
        reader.GetString(1),
        ReadJson<List<string>>(reader.GetString(2)) ?? [],
        ReadJson<Dictionary<string, uint>>(reader.GetString(3)) ?? new Dictionary<string, uint>(StringComparer.Ordinal),
        ReadJson<List<string>>(reader.GetString(4)) ?? [],
        reader.GetUInt32(5),
        FormatDate(reader.GetDateTime(6)),
        FormatDate(reader.GetDateTime(7))
      );
    }

    await using (var cmd = Command(c, t, """
      SELECT id, item_key, is_custom, name, amount, category, is_checked, position
      FROM shopping_list_items
      WHERE organization_id = @org AND shopping_list_id = @id
      ORDER BY is_custom DESC, position ASC, id ASC;
      """, ("@org", orgId), ("@id", listId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        builder.Items.Add(new ShoppingListItemDto(
          reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
          reader.GetString(1),
          reader.GetBoolean(2),
          reader.GetString(3),
          reader.GetString(4),
          reader.GetString(5),
          reader.GetBoolean(6),
          reader.GetUInt32(7)
        ));
      }
    }

    return builder.Build();
  }

  private static async Task<HashSet<string>> GetTableColumnsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    string tableName,
    CancellationToken ct
  )
  {
    var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    await using var cmd = Command(c, t, """
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = @tableName;
      """, ("@tableName", tableName));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      cols.Add(reader.GetString(0));
    return cols;
  }

  private static async Task AuditAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    string action,
    string targetType,
    string targetId,
    object details,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, @targetType, @targetId, @details);
      """,
      ("@org", orgId),
      ("@actor", actorId),
      ("@action", action),
      ("@targetType", targetType),
      ("@targetId", targetId),
      ("@details", JsonSerializer.Serialize(details, JsonOptions)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static MySqlCommand Command(
    MySqlConnection c,
    MySqlTransaction t,
    string sql,
    params (string Name, object Value)[] parameters
  )
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters)
      command.Parameters.AddWithValue(name, value);
    return command;
  }

  private static T? ReadJson<T>(string json)
  {
    try
    {
      return JsonSerializer.Deserialize<T>(json, JsonOptions);
    }
    catch (JsonException)
    {
      return default;
    }
  }

  private static string FormatDate(DateTime value) =>
    value.ToString(DateFormat, CultureInfo.InvariantCulture);

  private sealed class RecipeBuilder(
    ulong id,
    string orgId,
    string name,
    string category,
    string dietForm,
    List<string> tags,
    uint portions,
    string? imageDataUrl,
    uint revision,
    string createdAt,
    string updatedAt,
    string? createdByName,
    bool canEdit,
    bool canDelete
  )
  {
    public ulong Id { get; } = id;
    public List<RecipeIngredientDto> Ingredients { get; } = [];
    public List<RecipeStepDto> Steps { get; } = [];

    public RecipeDto Build() => new(
      Id.ToString(CultureInfo.InvariantCulture),
      orgId,
      name,
      category,
      dietForm,
      tags,
      imageDataUrl,
      portions,
      revision,
      Ingredients,
      Steps,
      createdAt,
      updatedAt,
      createdByName,
      canEdit,
      canDelete
    );
  }

  private sealed class ShoppingListBuilder(
    ulong id,
    string orgId,
    string actionKey,
    List<string> recipeEntryKeys,
    Dictionary<string, uint> portionOverrides,
    List<string> hiddenIngredientKeys,
    uint revision,
    string createdAt,
    string updatedAt
  )
  {
    public ulong Id { get; } = id;
    public string ActionKey { get; } = actionKey;
    public List<ShoppingListItemDto> Items { get; } = [];

    public ShoppingListDto Build() => new(
      Id.ToString(CultureInfo.InvariantCulture),
      orgId,
      ActionKey,
      recipeEntryKeys,
      portionOverrides,
      hiddenIngredientKeys,
      Items,
      revision,
      createdAt,
      updatedAt
    );
  }
}
