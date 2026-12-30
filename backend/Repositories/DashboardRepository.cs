using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Dashboard;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class DashboardRepository(
  DatabaseService databaseService
)
{
  private const string DateTimeFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'";
  private const string DateFormat = "yyyy-MM-dd";

  private static readonly string[] RelevantAuditActions =
  [
    "Cookbook.recipe.create",
    "Cookbook.recipe.edit",
    "Cookbook.shopping_list.create",
    "Action.create",
    "Action.edit",
    "Action.task.create",
    "Action.task.edit",
    "Action.material.create",
    "Damage.create",
    "MaterialLog.create",
  ];

  public async Task<DashboardSummaryDto> GetSummaryAsync(
    ulong actorId,
    ulong orgId,
    CancellationToken ct
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    int disabledModules;
    await using (var cmd = Command(c, t, """
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active'
      LIMIT 1;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull)
        throw new AppException(404, "ORGANIZATION_NOT_FOUND", "Die Organisation wurde nicht gefunden.");
      disabledModules = Convert.ToInt32(mask, CultureInfo.InvariantCulture);
    }

    await using (var cmd = Command(c, t, """
      SELECT 1 FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org AND m.user_id = @actor AND m.status = 'active'
      LIMIT 1;
      """, ("@org", orgId), ("@actor", actorId)))
    {
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine aktive Mitgliedschaft in dieser Organisation.");
    }

    var actionsEnabled = (disabledModules & OrganizationModulePolicy.Actions) == 0;
    var cookbookEnabled = (disabledModules & OrganizationModulePolicy.Cookbook) == 0;
    var materialEnabled = (disabledModules & OrganizationModulePolicy.Material) == 0;
    var damagesEnabled = (disabledModules & OrganizationModulePolicy.Damages) == 0;

    var todos = actionsEnabled
      ? await LoadTodosAsync(c, t, actorId, orgId, ct)
      : new DashboardTodosSummaryDto(0, 0, []);

    var news = await LoadNewsAsync(c, t, actorId, orgId, actionsEnabled, cookbookEnabled, materialEnabled, damagesEnabled, ct);

    await t.CommitAsync(ct);
    return new DashboardSummaryDto(todos, news);
  }

  private static async Task<HashSet<ulong>> LoadAssignedActionIdsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    CancellationToken ct
  )
  {
    var actorText = IdText(actorId);
    var assignedIds = new HashSet<ulong>();

    await using var cmd = Command(c, t, """
      SELECT
        a.id,
        a.created_by_user_id,
        a.participants_json,
        EXISTS (
          SELECT 1 FROM action_workgroup_members wm
          JOIN action_workgroups w ON w.organization_id = wm.organization_id
            AND w.action_id = wm.action_id
            AND w.id = wm.workgroup_id
            AND w.archived_at IS NULL
          WHERE wm.organization_id = a.organization_id
            AND wm.action_id = a.id
            AND wm.user_id = @actor
        ) AS in_workgroup
      FROM actions a
      WHERE a.organization_id = @org
        AND a.archived_at IS NULL;
      """, ("@org", orgId), ("@actor", actorId));

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var actionId = reader.GetUInt64(0);
      var createdBy = reader.IsDBNull(1) ? (ulong?)null : reader.GetUInt64(1);
      var participantsRaw = reader.IsDBNull(2) ? null : reader.GetString(2);
      var inWorkgroup = Convert.ToBoolean(reader.GetValue(3), CultureInfo.InvariantCulture);

      if (inWorkgroup || (createdBy.HasValue && createdBy.Value == actorId))
      {
        assignedIds.Add(actionId);
        continue;
      }

      if (!string.IsNullOrWhiteSpace(participantsRaw))
      {
        try
        {
          using var doc = JsonDocument.Parse(participantsRaw);
          if (doc.RootElement.ValueKind == JsonValueKind.Array)
          {
            foreach (var item in doc.RootElement.EnumerateArray())
            {
              if (item.ValueKind == JsonValueKind.Object &&
                  item.TryGetProperty("userId", out var uidProp) &&
                  uidProp.ValueKind == JsonValueKind.String &&
                  string.Equals(uidProp.GetString(), actorText, StringComparison.Ordinal))
              {
                assignedIds.Add(actionId);
                break;
              }
            }
          }
        }
        catch
        {
          // Ignore malformed historical participants JSON
        }
      }
    }

    return assignedIds;
  }

  private static async Task<DashboardTodosSummaryDto> LoadTodosAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    CancellationToken ct
  )
  {
    var assignedActionIds = await LoadAssignedActionIdsAsync(c, t, actorId, orgId, ct);
    if (assignedActionIds.Count == 0)
      return new DashboardTodosSummaryDto(0, 0, []);

    var idParams = new List<(string Name, object Value)> { ("@org", orgId) };
    var idPlaceholders = new List<string>(assignedActionIds.Count);
    var idx = 0;
    foreach (var actionId in assignedActionIds)
    {
      var name = $"@aid{idx++}";
      idPlaceholders.Add(name);
      idParams.Add((name, actionId));
    }
    var actionFilter = $"AND tk.action_id IN ({string.Join(", ", idPlaceholders)})";

    int totalCount = 0;
    int doneCount = 0;

    await using (var cmd = Command(c, t, $"""
      SELECT
        COUNT(*) AS total_count,
        COALESCE(SUM(CASE WHEN tk.is_done = 1 THEN 1 ELSE 0 END), 0) AS done_count
      FROM action_tasks tk
      JOIN actions a ON a.id = tk.action_id AND a.organization_id = tk.organization_id
      WHERE tk.organization_id = @org
        AND tk.archived_at IS NULL
        AND a.archived_at IS NULL
        {actionFilter};
      """, [.. idParams]))
    {
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      if (await reader.ReadAsync(ct))
      {
        totalCount = Convert.ToInt32(reader.GetValue(0), CultureInfo.InvariantCulture);
        doneCount = Convert.ToInt32(reader.GetValue(1), CultureInfo.InvariantCulture);
      }
    }

    var openTodos = new List<DashboardTodoDto>();
    await using (var cmd = Command(c, t, $"""
      SELECT
        tk.id,
        tk.action_id,
        a.title,
        tk.title,
        tk.is_done,
        tk.due_date,
        tk.assigned_user_id,
        tk.position,
        tk.revision
      FROM action_tasks tk
      JOIN actions a ON a.id = tk.action_id AND a.organization_id = tk.organization_id
      WHERE tk.organization_id = @org
        AND tk.archived_at IS NULL
        AND a.archived_at IS NULL
        AND tk.is_done = 0
        {actionFilter}
      ORDER BY tk.due_date IS NULL, tk.due_date ASC, tk.position ASC, tk.id ASC
      LIMIT 50;
      """, [.. idParams]))
    {
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        string? dueDate = null;
        if (!reader.IsDBNull(5))
        {
          var val = reader.GetValue(5);
          dueDate = val switch
          {
            DateOnly d => d.ToString(DateFormat, CultureInfo.InvariantCulture),
            DateTime dt => DateOnly.FromDateTime(dt).ToString(DateFormat, CultureInfo.InvariantCulture),
            _ => reader.GetString(5),
          };
        }

        openTodos.Add(new DashboardTodoDto(
          Id: IdText(reader.GetUInt64(0)),
          ActionId: IdText(reader.GetUInt64(1)),
          ActionTitle: reader.GetString(2),
          Title: reader.GetString(3),
          Done: reader.GetBoolean(4),
          DueDate: dueDate,
          AssignedUserId: reader.IsDBNull(6) ? null : IdText(reader.GetUInt64(6)),
          Position: reader.GetUInt32(7),
          Revision: reader.GetUInt32(8)
        ));
      }
    }

    return new DashboardTodosSummaryDto(totalCount, doneCount, openTodos);
  }

  private static async Task<IReadOnlyList<DashboardNewsItemDto>> LoadNewsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    bool actionsEnabled,
    bool cookbookEnabled,
    bool materialEnabled,
    bool damagesEnabled,
    CancellationToken ct
  )
  {
    var allowedActions = new List<string>(RelevantAuditActions.Length);
    foreach (var action in RelevantAuditActions)
    {
      if (action.StartsWith("Cookbook.", StringComparison.Ordinal) && !cookbookEnabled) continue;
      if (action.StartsWith("Action.", StringComparison.Ordinal) && !actionsEnabled) continue;
      if (action.StartsWith("Damage.", StringComparison.Ordinal) && !damagesEnabled) continue;
      if (action.StartsWith("MaterialLog.", StringComparison.Ordinal) && !materialEnabled) continue;
      allowedActions.Add(action);
    }

    if (allowedActions.Count == 0)
      return [];

    var paramNames = new string[allowedActions.Count];
    var parameters = new List<(string Name, object Value)> { ("@org", orgId), ("@actor", actorId) };
    for (var i = 0; i < allowedActions.Count; i++)
    {
      paramNames[i] = $"@a{i}";
      parameters.Add((paramNames[i], allowedActions[i]));
    }

    var sql = $"""
      SELECT
        l.id,
        l.action,
        l.target_id,
        l.details,
        l.created_at,
        u.firstname
      FROM audit_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.organization_id = @org
        AND l.action IN ({string.Join(", ", paramNames)})
        AND (
          l.action NOT LIKE 'Action.%'
          OR l.action IN ('Action.create', 'Action.edit')
          OR EXISTS (
            SELECT 1 FROM actions a
            WHERE a.organization_id = l.organization_id
              AND a.id = CAST(l.target_id AS UNSIGNED)
              AND {ActionAccess.Predicate}
          )
        )
      ORDER BY l.id DESC
      LIMIT 30;
      """;

    var items = new List<DashboardNewsItemDto>();
    await using var cmd = Command(c, t, sql, [.. parameters]);
    await using var reader = await cmd.ExecuteReaderAsync(ct);

    while (await reader.ReadAsync(ct) && items.Count < 15)
    {
      var id = IdText(reader.GetUInt64(0));
      var action = reader.GetString(1);
      var targetId = reader.IsDBNull(2) ? null : reader.GetString(2);
      var detailsRaw = reader.IsDBNull(3) ? null : reader.GetString(3);
      var createdAt = reader.GetDateTime(4);
      var actor = reader.IsDBNull(5) || string.IsNullOrWhiteSpace(reader.GetString(5))
        ? "Jemand"
        : reader.GetString(5).Trim();

      var mapped = MapAuditEvent(action, targetId, detailsRaw);
      if (mapped is null) continue;

      items.Add(new DashboardNewsItemDto(
        Id: id,
        Kind: mapped.Value.Kind,
        Actor: actor,
        Verb: mapped.Value.Verb,
        Subject: mapped.Value.Subject,
        AreaLabel: mapped.Value.AreaLabel,
        CreatedAt: createdAt.ToUniversalTime().ToString(DateTimeFormat, CultureInfo.InvariantCulture),
        To: mapped.Value.To
      ));
    }

    return items;
  }

  private static (string Kind, string Verb, string Subject, string AreaLabel, string? To)? MapAuditEvent(
    string action,
    string? targetId,
    string? detailsRaw
  )
  {
    string? title = null;
    bool? isDone = null;

    if (!string.IsNullOrWhiteSpace(detailsRaw))
    {
      try
      {
        using var doc = JsonDocument.Parse(detailsRaw);
        if (doc.RootElement.ValueKind == JsonValueKind.Object)
        {
          if (doc.RootElement.TryGetProperty("title", out var tProp) && tProp.ValueKind == JsonValueKind.String)
            title = tProp.GetString()?.Trim();
          else if (doc.RootElement.TryGetProperty("name", out var nProp) && nProp.ValueKind == JsonValueKind.String)
            title = nProp.GetString()?.Trim();

          if (doc.RootElement.TryGetProperty("isDone", out var dProp) &&
              (dProp.ValueKind == JsonValueKind.True || dProp.ValueKind == JsonValueKind.False))
            isDone = dProp.GetBoolean();
        }
      }
      catch
      {
        // Ignore malformed historical audit JSON
      }
    }

    var actionLink = !string.IsNullOrWhiteSpace(targetId) ? $"/actions/{targetId}" : "/actions";

    return action switch
    {
      "Cookbook.recipe.create" => ("recipe", title is { Length: > 0 } ? "hat ein Rezept angelegt:" : "hat ein Rezept angelegt", title ?? string.Empty, "Kochbuch", "/cookbook"),
      "Cookbook.recipe.edit" => ("recipe", title is { Length: > 0 } ? "hat ein Rezept bearbeitet:" : "hat ein Rezept bearbeitet", title ?? string.Empty, "Kochbuch", "/cookbook"),
      "Cookbook.shopping_list.create" => ("recipe", title is { Length: > 0 } ? "hat eine Einkaufsliste erstellt:" : "hat eine Einkaufsliste erstellt", title ?? string.Empty, "Einkauf", "/cookbook"),
      "Action.create" => ("action", title is { Length: > 0 } ? "hat eine Aktion erstellt:" : "hat eine Aktion erstellt", title ?? string.Empty, "Aktionen", actionLink),
      "Action.edit" => ("action", title is { Length: > 0 } ? "hat eine Aktion angepasst:" : "hat eine Aktion angepasst", title ?? string.Empty, "Aktionen", actionLink),
      "Action.task.create" => ("todo", title is { Length: > 0 } ? "hat ein To-Do erstellt:" : "hat ein To-Do erstellt", title ?? string.Empty, "To-Do", actionLink),
      "Action.task.edit" when isDone == true => ("todo", title is { Length: > 0 } ? "hat ein To-Do erledigt:" : "hat ein To-Do erledigt", title ?? string.Empty, "To-Do", actionLink),
      "Action.material.create" => ("material", "hat die Packliste ergänzt", string.Empty, "Material", actionLink),
      "Damage.create" => ("material", "hat einen Schaden gemeldet", string.Empty, "Schäden", "/material"),
      "MaterialLog.create" => ("material", "hat einen Materialeintrag erstellt", string.Empty, "Material", "/material"),
      _ => null,
    };
  }

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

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
}
