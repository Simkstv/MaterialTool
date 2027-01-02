using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

// Aufgaben über alle Aktionen: die automatischen rechnet ActionTaskRules aus, gespeichert wird nur,
// was jemand von Hand gesetzt hat. Jede Abfrage lädt ihre Daten für alle Aktionen auf einmal.
public sealed partial class ActionRepository
{
  private const string UtcFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'";

  private sealed record TaskAction(
    ulong Id, string Title, DateOnly StartDate, DateOnly EndDate, bool HasLocation, bool HasParticipantsCount, ActionModules Modules
  );

  private sealed record CustomTaskRow(
    ulong Id, ulong ActionId, string Title, bool IsDone, DateOnly? DueDate, ulong? AssignedUserId, ulong? WorkgroupId, uint Revision,
    ulong? CreatedByUserId
  );

  private sealed record ShoppingState(int Count, HashSet<string> EntryKeys);

  // Mit actionId die vollständige Liste dieser einen Aktion, auch zum reinen Mitlesen.
  // Sonst, was in allen Aktionen mit Zugang ansteht.
  public async Task<TaskOverviewDto> GetTaskOverviewAsync(
    ulong actorId, ulong orgId, ulong? actionId = null, CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    var disabled = await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
    if ((disabled & OrganizationModulePolicy.Actions) != 0)
      throw new AppException(403, "MODULE_DISABLED", "Das Modul Aktionen ist für diese Organisation nicht aktiviert.");

    var today = ActionTaskRules.Today(DateTimeOffset.UtcNow);
    var actions = await LoadTaskFactsAsync(c, t, actorId, orgId, actionId, today, disabled, onlyAccessible: actionId is null, ct);
    if (actions.Count == 0 && actionId is not null)
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
    var isAdministrator = await IsAdministratorAsync(c, t, actorId, orgId, ct);
    await t.CommitAsync(ct);

    var items = new List<(int Group, TaskItemDto Item)>();
    foreach (var (action, facts, customTasks) in actions)
    {
      items.AddRange(ActionTaskRules.Evaluate(facts, today, wholeAction: actionId is not null).Select(task => ToItem(action, task)));
      var managesAction = ActionTaskRules.ManagesAction(facts.Workgroups, isAdministrator);
      items.AddRange(customTasks.Select(task => ToItem(action, task, facts.Workgroups, actorId, managesAction)));
    }

    return new TaskOverviewDto(IdText(orgId), items
      .OrderBy(i => i.Group)
      .ThenBy(i => i.Item.TargetDate is null)
      .ThenBy(i => i.Item.TargetDate, StringComparer.Ordinal)
      .ThenBy(i => i.Item.ActionTitle, StringComparer.Ordinal)
      .Select(i => i.Item)
      .ToList());
  }

  // Startklare Aktionen gelten nicht mehr als „In Planung“. Das sieht man auch auf Karten ohne Zugang.
  private static async Task<HashSet<ulong>> LoadReadyActionIdsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong? actionId, CancellationToken ct
  )
  {
    var today = ActionTaskRules.Today(DateTimeOffset.UtcNow);
    var disabled = await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
    var actions = await LoadTaskFactsAsync(c, t, actorId, orgId, actionId, today, disabled, onlyAccessible: false, ct);
    return actions
      .Where(a => ActionTaskRules.IsReady(a.Facts, a.CustomTasks.Any(task => !task.IsDone), today))
      .Select(a => a.Action.Id)
      .ToHashSet();
  }

  private static async Task<List<(TaskAction Action, ActionTaskFacts Facts, List<CustomTaskRow> CustomTasks)>> LoadTaskFactsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong? actionId, DateOnly today,
    int disabledModules, bool onlyAccessible, CancellationToken ct
  )
  {
    var materialEnabled = (disabledModules & OrganizationModulePolicy.Material) == 0;
    var cookbookEnabled = (disabledModules & OrganizationModulePolicy.Cookbook) == 0;
    var actions = await LoadTaskActionsAsync(c, t, actorId, orgId, actionId, today, materialEnabled, onlyAccessible, ct);
    if (actions.Count == 0) return [];

    var workgroups = await LoadTaskWorkgroupsAsync(c, t, actorId, orgId, ct);
    var states = await LoadTaskStatesAsync(c, t, orgId, ct);
    var customTasks = await LoadCustomTasksAsync(c, t, orgId, actionId, today, ct);
    var blocks = await LoadTaskBlocksAsync(c, t, orgId, actionId, today, ct);
    var dayStates = await LoadDayStatesAsync(c, t, orgId, actionId, today, ct);
    var recipes = await LoadPlannedRecipesAsync(c, t, orgId, actionId, actionId is null ? today : null, ct);
    var shopping = cookbookEnabled ? await LoadShoppingStatesAsync(c, t, orgId, actionId, today, ct) : [];

    return actions.Select(action =>
    {
      var lists = shopping.GetValueOrDefault(action.Id);
      var facts = new ActionTaskFacts
      {
        StartDate = action.StartDate,
        EndDate = action.EndDate,
        HasLocation = action.HasLocation,
        HasParticipantsCount = action.HasParticipantsCount,
        PlannerEnabled = action.Modules.Planner,
        ShoppingEnabled = action.Modules.Shopping,
        MaterialEnabled = action.Modules.Material && materialEnabled,
        CookbookEnabled = cookbookEnabled,
        Workgroups = workgroups[action.Id].ToList(),
        Blocks = blocks[action.Id].ToList(),
        DayStates = dayStates[action.Id].ToDictionary(d => d.Date, d => d.IsDone),
        Recipes = recipes[action.Id].ToList(),
        ShoppingListCount = lists?.Count ?? 0,
        ShoppingEntryKeys = lists?.EntryKeys ?? [],
        States = states[action.Id].ToDictionary(s => s.Key, s => s.State, StringComparer.Ordinal),
      };
      return (action, facts, customTasks[action.Id].ToList());
    }).ToList();
  }

  private static (int Group, TaskItemDto Item) ToItem(TaskAction action, AutoTask task)
  {
    var group = task.Status switch { ActionTaskRules.Now => 0, ActionTaskRules.Later => 2, _ => 3 };
    var link = $"/actions/{IdText(action.Id)}" + (task.Tab is null ? "" : $"?tab={task.Tab}");
    return (group, new TaskItemDto(
      $"auto:{IdText(action.Id)}:{task.Key}", "auto", task.Key, task.Title, IdText(action.Id), action.Title,
      task.Workgroup is null ? null : IdText(task.Workgroup.Id), task.Workgroup?.Name, task.Workgroup?.HasActor ?? false,
      task.Status, FormatDate(task.TargetDate),
      task.Progress is null ? null : new TaskProgressDto(task.Progress.Current, task.Progress.Total), task.ProgressLabel,
      task.CompletedAtUtc?.ToString(UtcFormat, CultureInfo.InvariantCulture),
      link, null, ActionTaskRules.CanSetDone(task.Key), false, task.IsManual));
  }

  private static (int Group, TaskItemDto Item) ToItem(
    TaskAction action, CustomTaskRow task, IReadOnlyList<TaskWorkgroup> workgroups, ulong actorId, bool managesAction
  )
  {
    // Ein archivierter Arbeitskreis taucht in der Liste nicht mehr auf und zählt nicht.
    var workgroup = task.WorkgroupId is null ? null : workgroups.FirstOrDefault(w => w.Id == task.WorkgroupId);
    return (task.IsDone ? 3 : 1, new TaskItemDto(
      $"custom:{IdText(task.Id)}", "custom", null, task.Title, IdText(action.Id), action.Title,
      workgroup is null ? null : IdText(workgroup.Id), workgroup?.Name,
      task.AssignedUserId == actorId || workgroup?.HasActor == true,
      task.IsDone ? ActionTaskRules.Done : ActionTaskRules.Now,
      task.DueDate is null ? null : FormatDate(task.DueDate.Value), null, null, null,
      $"/actions/{IdText(action.Id)}", task.Revision, true,
      ActionTaskRules.CanDelete(task.CreatedByUserId == actorId, workgroup?.HasActor == true, managesAction), false));
  }

  // Laufende und kommende Aktionen; vergangene nur, solange noch Material zurückkommen kann.
  private static async Task<List<TaskAction>> LoadTaskActionsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong? actionId, DateOnly today, bool materialEnabled,
    bool onlyAccessible, CancellationToken ct
  )
  {
    var result = new List<TaskAction>();
    await using var cmd = Command(c, t, $"""
      SELECT a.id, a.title, a.start_date, a.end_date,
        (a.location_name <> '' OR a.location_address <> ''), COALESCE(a.participants_count, 0) > 0,
        a.module_planner, a.module_shopping, a.module_material
      FROM actions a
      WHERE a.organization_id = @org AND a.archived_at IS NULL
        AND (a.id = @action OR (@action IS NULL
          AND (a.end_date >= @today OR (a.module_material = 1 AND @material = 1))))
        AND (@onlyAccessible = 0 OR {ActionAccess.Predicate});
      """, ("@org", orgId), ("@actor", actorId), ("@action", (object?)actionId ?? DBNull.Value), ("@today", FormatDate(today)), ("@material", materialEnabled),
      ("@onlyAccessible", onlyAccessible));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      result.Add(new TaskAction(
        reader.GetUInt64(0), reader.GetString(1), ReadDateOnly(reader, 2), ReadDateOnly(reader, 3),
        Convert.ToBoolean(reader.GetValue(4), CultureInfo.InvariantCulture),
        Convert.ToBoolean(reader.GetValue(5), CultureInfo.InvariantCulture),
        ReadModules(reader, 6)));
    return result;
  }

  private static async Task<ILookup<ulong, TaskWorkgroup>> LoadTaskWorkgroupsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    var rows = new List<(ulong ActionId, TaskWorkgroup Workgroup)>();
    await using var cmd = Command(c, t, """
      SELECT w.action_id, w.id, w.name, w.kind, w.responsibility,
        COUNT(u.id), COALESCE(MAX(u.id = @actor), 0)
      FROM action_workgroups w
      JOIN actions a ON a.organization_id = w.organization_id AND a.id = w.action_id AND a.archived_at IS NULL
      LEFT JOIN action_workgroup_members wm ON wm.organization_id = w.organization_id
        AND wm.action_id = w.action_id AND wm.workgroup_id = w.id
      LEFT JOIN organization_members m ON m.organization_id = wm.organization_id
        AND m.user_id = wm.user_id AND m.status = 'active'
      LEFT JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE w.organization_id = @org AND w.archived_at IS NULL
      GROUP BY w.action_id, w.id, w.name, w.kind, w.responsibility, w.position
      ORDER BY w.position, w.id;
      """, ("@org", orgId), ("@actor", actorId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add((reader.GetUInt64(0), new TaskWorkgroup(
        reader.GetUInt64(1), reader.GetString(2), reader.GetString(3),
        reader.IsDBNull(4) ? null : reader.GetString(4),
        Convert.ToInt32(reader.GetValue(5), CultureInfo.InvariantCulture),
        Convert.ToBoolean(reader.GetValue(6), CultureInfo.InvariantCulture))));
    return rows.ToLookup(r => r.ActionId, r => r.Workgroup);
  }

  private static async Task<ILookup<ulong, (string Key, TaskState State)>> LoadTaskStatesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, CancellationToken ct
  )
  {
    var rows = new List<(ulong ActionId, (string, TaskState) State)>();
    await using var cmd = Command(c, t, """
      SELECT action_id, task_key, status, fingerprint, set_at
      FROM action_task_states WHERE organization_id = @org;
      """, ("@org", orgId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add((reader.GetUInt64(0), (reader.GetString(1), new TaskState(
        reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetString(3), reader.GetDateTime(4)))));
    return rows.ToLookup(r => r.ActionId, r => r.State);
  }

  private static async Task<ILookup<ulong, CustomTaskRow>> LoadCustomTasksAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? actionId, DateOnly today, CancellationToken ct
  )
  {
    var rows = new List<CustomTaskRow>();
    await using var cmd = Command(c, t, """
      SELECT tk.id, tk.action_id, tk.title, tk.is_done, tk.due_date, tk.assigned_user_id, tk.workgroup_id, tk.revision, tk.created_by_user_id
      FROM action_tasks tk
      JOIN actions a ON a.organization_id = tk.organization_id AND a.id = tk.action_id
        AND a.archived_at IS NULL AND (a.id = @action OR (@action IS NULL AND a.end_date >= @today))
      WHERE tk.organization_id = @org AND tk.archived_at IS NULL
      ORDER BY tk.position, tk.id;
      """, ("@org", orgId), ("@action", (object?)actionId ?? DBNull.Value), ("@today", FormatDate(today)));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add(new CustomTaskRow(
        reader.GetUInt64(0), reader.GetUInt64(1), reader.GetString(2), reader.GetBoolean(3),
        reader.IsDBNull(4) ? null : ReadDateOnly(reader, 4),
        reader.IsDBNull(5) ? null : reader.GetUInt64(5),
        reader.IsDBNull(6) ? null : reader.GetUInt64(6),
        reader.GetUInt32(7),
        reader.IsDBNull(8) ? null : reader.GetUInt64(8)));
    return rows.ToLookup(r => r.ActionId);
  }

  private static async Task<ILookup<ulong, TaskPlannerBlock>> LoadTaskBlocksAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? actionId, DateOnly today, CancellationToken ct
  )
  {
    var rows = new List<(ulong ActionId, TaskPlannerBlock Block)>();
    await using var cmd = Command(c, t, """
      SELECT b.action_id, b.id, b.block_date, b.start_minutes, b.end_minutes, b.block_type = 'Essen', b.no_recipe
      FROM action_planner_blocks b
      JOIN actions a ON a.organization_id = b.organization_id AND a.id = b.action_id
        AND a.archived_at IS NULL AND (a.id = @action OR (@action IS NULL AND a.start_date > @today))
      WHERE b.organization_id = @org AND b.archived_at IS NULL;
      """, ("@org", orgId), ("@action", (object?)actionId ?? DBNull.Value), ("@today", FormatDate(today)));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add((reader.GetUInt64(0), new TaskPlannerBlock(
        reader.GetUInt64(1), ReadDateOnly(reader, 2), reader.GetUInt16(3), reader.GetUInt16(4),
        Convert.ToBoolean(reader.GetValue(5), CultureInfo.InvariantCulture), reader.GetBoolean(6))));
    return rows.ToLookup(r => r.ActionId, r => r.Block);
  }

  private static async Task<ILookup<ulong, (DateOnly Date, bool IsDone)>> LoadDayStatesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? actionId, DateOnly today, CancellationToken ct
  )
  {
    var rows = new List<(ulong ActionId, (DateOnly, bool) State)>();
    await using var cmd = Command(c, t, """
      SELECT d.action_id, d.day_date, d.is_done
      FROM action_planner_day_states d
      JOIN actions a ON a.organization_id = d.organization_id AND a.id = d.action_id
        AND a.archived_at IS NULL AND (a.id = @action OR (@action IS NULL AND a.start_date > @today))
      WHERE d.organization_id = @org;
      """, ("@org", orgId), ("@action", (object?)actionId ?? DBNull.Value), ("@today", FormatDate(today)));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add((reader.GetUInt64(0), (ReadDateOnly(reader, 1), reader.GetBoolean(2))));
    return rows.ToLookup(r => r.ActionId, r => r.State);
  }

  // Archivierte Rezepte kann niemand mehr einkaufen oder drucken, sie zählen nicht.
  // Mit actionId nur diese eine Aktion, sonst alle, die nach after beginnen.
  private static async Task<ILookup<ulong, TaskPlannedRecipe>> LoadPlannedRecipesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? actionId, DateOnly? after, CancellationToken ct
  )
  {
    var rows = new List<(ulong ActionId, TaskPlannedRecipe Recipe)>();
    await using var cmd = Command(c, t, $"""
      SELECT p.action_id, p.block_id, r.id, r.revision
      FROM ({PlannedRecipes.Sql}) p
      JOIN actions a ON a.organization_id = @org AND a.id = p.action_id AND a.archived_at IS NULL
      JOIN recipes r ON r.id = p.recipe_id AND r.archived_at IS NULL
      WHERE (@action IS NULL OR a.id = @action) AND (@after IS NULL OR a.start_date > @after);
      """,
      ("@org", orgId),
      ("@action", (object?)actionId ?? DBNull.Value),
      ("@after", after is null ? DBNull.Value : FormatDate(after.Value)));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add((reader.GetUInt64(0), new TaskPlannedRecipe(reader.GetUInt64(1), reader.GetUInt64(2), reader.GetUInt32(3))));
    return rows.ToLookup(r => r.ActionId, r => r.Recipe);
  }

  private static async Task<Dictionary<ulong, ShoppingState>> LoadShoppingStatesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? actionId, DateOnly today, CancellationToken ct
  )
  {
    var result = new Dictionary<ulong, ShoppingState>();
    await using var cmd = Command(c, t, """
      SELECT a.id, l.recipe_entry_keys_json
      FROM shopping_lists l
      JOIN actions a ON a.organization_id = l.organization_id
        AND l.action_key = CAST(a.id AS CHAR) COLLATE utf8mb4_unicode_ci
        AND a.archived_at IS NULL AND (a.id = @action OR (@action IS NULL AND a.start_date > @today))
      WHERE l.organization_id = @org AND l.archived_at IS NULL;
      """, ("@org", orgId), ("@action", (object?)actionId ?? DBNull.Value), ("@today", FormatDate(today)));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var id = reader.GetUInt64(0);
      var current = result.GetValueOrDefault(id) ?? new ShoppingState(0, new HashSet<string>(StringComparer.Ordinal));
      try
      {
        current.EntryKeys.UnionWith(JsonSerializer.Deserialize<List<string>>(reader.GetString(1), JsonOptions) ?? []);
      }
      catch (JsonException)
      {
        // Unlesbare Altdaten zählen als Liste ohne Rezepte.
      }
      result[id] = current with { Count = current.Count + 1 };
    }
    return result;
  }

  // status null: wieder offen. „Gedruckt“ gilt nur für die Rezepte in ihrem jetzigen Stand.
  public Task SetAutoTaskAsync(
    ulong actorId, ulong orgId, ulong actionId, string taskKey, string? status, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    if (status is ActionTaskRules.Done or ActionTaskRules.Open)
    {
      var today = ActionTaskRules.Today(DateTimeOffset.UtcNow);
      var disabled = await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
      var actions = await LoadTaskFactsAsync(c, t, actorId, orgId, actionId, today, disabled, onlyAccessible: false, ct);
      if (actions.Count > 0) status = ActionTaskRules.StateToStore(actions[0].Facts, today, taskKey, status);
    }
    if (status is null)
    {
      await using var delete = Command(c, t, """
        DELETE FROM action_task_states
        WHERE organization_id = @org AND action_id = @action AND task_key = @key;
        """, ("@org", orgId), ("@action", actionId), ("@key", taskKey));
      await delete.ExecuteNonQueryAsync(ct);
    }
    else
    {
      var fingerprint = taskKey == "print" && status == ActionTaskRules.Done
        ? ActionTaskRules.RecipeFingerprint((await LoadPlannedRecipesAsync(c, t, orgId, actionId, null, ct))[actionId])
        : null;
      await using var upsert = Command(c, t, """
        INSERT INTO action_task_states (organization_id, action_id, task_key, status, fingerprint, set_by_user_id, set_at)
        VALUES (@org, @action, @key, @status, @fingerprint, @actor, UTC_TIMESTAMP(6))
        ON DUPLICATE KEY UPDATE status = VALUES(status), fingerprint = VALUES(fingerprint),
          set_by_user_id = VALUES(set_by_user_id), set_at = VALUES(set_at);
        """,
        ("@org", orgId), ("@action", actionId), ("@key", taskKey), ("@status", status),
        ("@fingerprint", (object?)fingerprint ?? DBNull.Value), ("@actor", actorId));
      await upsert.ExecuteNonQueryAsync(ct);
    }

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.auto_task.set", new { taskKey, status }, ct);
    return true;
  }, ct);
}
