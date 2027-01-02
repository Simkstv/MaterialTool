using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.News;
using Backend.DTOs.Organization;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

// Neuigkeiten aus dem Protokoll: was andere in der Organisation angelegt oder geändert haben.
public sealed class NewsRepository(DatabaseService databaseService)
{
  private const string UtcFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'";
  private const int MaxItems = 30;
  // Reserve, weil Packlisten-Einträge zusammengefasst und manche Einträge ausgelassen werden.
  private const int MaxRows = 300;
  // Ungelesene Zugriffe zählen nicht zu MaxItems. Auf weitere weist ein eigener Eintrag hin.
  private const int MaxUnseenAccess = 100;
  private const string AccessLink = "/admin?tab=zugriffe";

  private static readonly (string Action, int Module)[] Sources =
  [
    ("Cookbook.recipe.create", OrganizationModulePolicy.Cookbook),
    ("Cookbook.recipe.edit", OrganizationModulePolicy.Cookbook),
    ("Cookbook.shopping_list.create", OrganizationModulePolicy.Cookbook),
    ("Action.create", OrganizationModulePolicy.Actions),
    ("Action.edit", OrganizationModulePolicy.Actions),
    ("Action.task.create", OrganizationModulePolicy.Actions),
    ("Action.task.edit", OrganizationModulePolicy.Actions),
    ("Action.material.create", OrganizationModulePolicy.Actions),
    ("Damage.create", OrganizationModulePolicy.Damages),
    ("MaterialLog.create", OrganizationModulePolicy.Material),
  ];

  private sealed record AuditRow(
    ulong Id, string Action, string? TargetId, string? Details, DateTime CreatedAtUtc, ulong? ActorId, string Actor, string? ActionTitle
  );

  private sealed record Permissions(bool Cookbook, bool Material, bool Damages);

  public async Task<NewsDto> GetAsync(ulong actorId, ulong orgId, CancellationToken ct = default)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    var disabled = await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);

    DateTime loadedAt;
    await using (var cmd = Command(c, t, "SELECT UTC_TIMESTAMP(6);"))
      loadedAt = (DateTime)(await cmd.ExecuteScalarAsync(ct))!;

    DateTime? lastSeen;
    await using (var cmd = Command(c, t, """
      SELECT last_seen_at FROM organization_news_reads WHERE organization_id = @org AND user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId)))
      lastSeen = await cmd.ExecuteScalarAsync(ct) as DateTime?;

    var permissions = await LoadPermissionsAsync(c, t, actorId, orgId, ct);
    var rows = await LoadRowsAsync(c, t, actorId, orgId, disabled, ct);
    var access = await OrganizationAccess.IsAdministratorAsync(c, t, actorId, orgId, ct)
      ? await LoadAccessAsync(c, t, actorId, orgId, lastSeen, ct)
      : [];
    await t.CommitAsync(ct);

    return new NewsDto(
      IdText(orgId),
      lastSeen?.ToString(UtcFormat, CultureInfo.InvariantCulture),
      loadedAt.ToString(UtcFormat, CultureInfo.InvariantCulture),
      MergeItems(access, BuildItems(rows, permissions, lastSeen)));
  }

  // until: Stand der angezeigten Liste. Was danach geschah, bleibt neu.
  public async Task MarkSeenAsync(ulong actorId, ulong orgId, DateTime? until, CancellationToken ct = default)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
    await using var cmd = Command(c, t, """
      INSERT INTO organization_news_reads (organization_id, user_id, last_seen_at)
      VALUES (@org, @actor, LEAST(UTC_TIMESTAMP(6), COALESCE(@until, UTC_TIMESTAMP(6))))
      ON DUPLICATE KEY UPDATE last_seen_at = GREATEST(last_seen_at, VALUES(last_seen_at));
      """, ("@org", orgId), ("@actor", actorId), ("@until", (object?)until ?? DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);
    await t.CommitAsync(ct);
  }

  private static async Task<Permissions> LoadPermissionsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    var granted = new HashSet<string>(StringComparer.Ordinal);
    await using var cmd = Command(c, t, """
      SELECT permission_key FROM effective_organization_permissions
      WHERE organization_id = @org AND user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) granted.Add(reader.GetString(0));
    return new Permissions(May("Cookbook"), May("Material"), May("Damage"));

    bool May(string area) => granted.Contains($"{area}.view") || granted.Contains($"{area}.all");
  }

  private static async Task<List<AuditRow>> LoadRowsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, int disabledModules, CancellationToken ct
  )
  {
    var actions = Sources.Where(s => (disabledModules & s.Module) == 0).Select(s => s.Action).ToList();
    if (actions.Count == 0) return [];

    // Was in einer Aktion passiert, sehen nur Personen mit Zugang. Dass es die Aktion gibt, sehen alle.
    // created_at steht in der Zeitzone der Datenbanksitzung.
    var rows = new List<AuditRow>();
    await using var cmd = Command(c, t, $"""
      SELECT l.id, l.action, l.target_id, l.details,
        CONVERT_TZ(l.created_at, @@session.time_zone, '+00:00'), l.actor_user_id, u.firstname, a.title
      FROM audit_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      LEFT JOIN actions a ON l.target_type = 'action'
        AND a.organization_id = l.organization_id AND a.id = CAST(l.target_id AS UNSIGNED)
      WHERE l.organization_id = @org
        AND NOT (l.actor_user_id <=> @actor)
        AND l.action IN ({string.Join(", ", actions.Select((_, i) => $"@a{i}"))})
        AND (
          l.action NOT LIKE 'Action.%'
          OR l.action IN ('Action.create', 'Action.edit')
          OR (a.id IS NOT NULL AND {ActionAccess.Predicate})
        )
      ORDER BY l.id DESC
      LIMIT {MaxRows};
      """, [("@org", orgId), ("@actor", actorId), .. actions.Select((action, i) => ($"@a{i}", (object)action))]);
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var firstName = reader.IsDBNull(6) ? "" : reader.GetString(6).Trim();
      rows.Add(new AuditRow(
        reader.GetUInt64(0), reader.GetString(1),
        reader.IsDBNull(2) ? null : reader.GetString(2),
        reader.IsDBNull(3) ? null : reader.GetString(3),
        reader.GetDateTime(4),
        reader.IsDBNull(5) ? null : reader.GetUInt64(5),
        firstName.Length == 0 ? "Jemand" : firstName,
        reader.IsDBNull(7) ? null : reader.GetString(7)));
    }
    return rows;
  }

  // Zugriffe von Tool-Admins, nur für Organisations-Admins. Unabhängig von Modulen und Protokollzeilen.
  // Ohne früheren Besuch ist jede noch aufbewahrte Freigabe neu.
  private static async Task<List<NewsItemDto>> LoadAccessAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, DateTime? lastSeen, CancellationToken ct
  )
  {
    var (unseen, total) = await LoadGrantsAsync(
      c, t, actorId, orgId, lastSeen, "(@seen IS NULL OR g.created_at > @seen)", MaxUnseenAccess, true, ct);
    var (seen, _) = await LoadGrantsAsync(c, t, actorId, orgId, lastSeen, "g.created_at <= @seen", MaxItems, false, ct);
    var more = total - unseen.Count;
    if (more == 0) return [.. unseen, .. seen];
    var hint = new NewsItemDto(
      "access:more", "access", "",
      more == 1 ? "Es gibt 1 weiteren Zugriff auf eure Organisation" : $"Es gibt {more} weitere Zugriffe auf eure Organisation",
      "", unseen[^1].CreatedAt, AccessLink, true);
    return [hint, .. unseen, .. seen];
  }

  private static async Task<(List<NewsItemDto> Items, int Total)> LoadGrantsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, DateTime? lastSeen,
    string condition, int limit, bool isNew, CancellationToken ct
  )
  {
    var items = new List<NewsItemDto>();
    var total = 0;
    await using var cmd = Command(c, t, $"""
      SELECT g.id, CONCAT(u.firstname, ' ', u.lastname), g.reason, g.created_at, COUNT(*) OVER ()
      FROM organization_access_grants g
      JOIN users u ON u.id = g.user_id
      WHERE g.organization_id = @org AND g.user_id <> @actor AND {condition}
      ORDER BY g.created_at DESC, g.id DESC
      LIMIT {limit};
      """, ("@org", orgId), ("@actor", actorId), ("@seen", (object?)lastSeen ?? DBNull.Value));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      total = reader.GetInt32(4);
      items.Add(new NewsItemDto(
        $"access:{IdText(reader.GetUInt64(0))}", "access", reader.GetString(1),
        "hat Zugriff auf eure Organisation gestartet", reader.GetString(2),
        reader.GetDateTime(3).ToString(UtcFormat, CultureInfo.InvariantCulture), AccessLink, isNew));
    }
    return (items, total);
  }

  // Ungelesene Zugriffe stehen immer oben, gelesene reihen sich nach der Zeit in die begrenzte Liste ein.
  private static List<NewsItemDto> MergeItems(List<NewsItemDto> access, List<NewsItemDto> others) =>
  [
    .. access.Where(item => item.IsNew),
    .. access.Where(item => !item.IsNew).Concat(others)
      .OrderByDescending(item => item.CreatedAt, StringComparer.Ordinal).Take(MaxItems),
  ];

  private static List<NewsItemDto> BuildItems(List<AuditRow> rows, Permissions permissions, DateTime? lastSeen)
  {
    var items = new List<NewsItemDto>();
    for (var i = 0; i < rows.Count && items.Count < MaxItems; i++)
    {
      var row = rows[i];
      var packed = 1;
      if (row.Action == "Action.material.create")
        while (i + 1 < rows.Count && rows[i + 1].Action == row.Action
          && rows[i + 1].ActorId == row.ActorId && rows[i + 1].TargetId == row.TargetId)
        {
          packed++;
          i++;
        }

      var mapped = Describe(row, packed, permissions);
      if (mapped is null) continue;
      items.Add(new NewsItemDto(
        IdText(row.Id), mapped.Value.Kind, row.Actor, mapped.Value.Text, mapped.Value.Subject,
        row.CreatedAtUtc.ToString(UtcFormat, CultureInfo.InvariantCulture), mapped.Value.Link,
        lastSeen is not null && row.CreatedAtUtc > lastSeen));
    }
    return items;
  }

  private static (string Kind, string Text, string Subject, string? Link)? Describe(AuditRow row, int packed, Permissions may)
  {
    var (name, isDone) = ReadDetails(row.Details);
    var action = string.IsNullOrEmpty(row.TargetId) ? "/actions" : $"/actions/{row.TargetId}";
    var cookbook = may.Cookbook ? "/cookbook" : null;
    return row.Action switch
    {
      "Cookbook.recipe.create" => ("recipe", "hat ein Rezept angelegt", name, cookbook),
      "Cookbook.recipe.edit" => ("recipe", "hat ein Rezept bearbeitet", name, cookbook),
      "Cookbook.shopping_list.create" => ("recipe", "hat eine Einkaufsliste erstellt", name, cookbook),
      "Action.create" => ("action", "hat eine Aktion erstellt", name, action),
      "Action.edit" => ("action", "hat eine Aktion angepasst", name, action),
      "Action.task.create" => ("task", "hat eine Aufgabe erstellt", name, action),
      "Action.task.edit" when isDone => ("task", "hat eine Aufgabe erledigt", name, action),
      "Action.material.create" => ("material",
        packed == 1 ? "hat ein Ding zur Packliste ergänzt" : $"hat {packed} Dinge zur Packliste ergänzt",
        row.ActionTitle ?? "", $"{action}?tab=materiallist"),
      "Damage.create" => ("damage", "hat einen Schaden gemeldet", "", may.Damages ? "/damages" : null),
      "MaterialLog.create" => ("material", "hat einen Materialeintrag erstellt", "", may.Material ? "/material" : null),
      _ => null,
    };
  }

  private static (string Name, bool IsDone) ReadDetails(string? json)
  {
    if (string.IsNullOrWhiteSpace(json)) return ("", false);
    try
    {
      using var doc = JsonDocument.Parse(json);
      var root = doc.RootElement;
      if (root.ValueKind != JsonValueKind.Object) return ("", false);
      return (
        Text(root, "title") ?? Text(root, "name") ?? "",
        root.TryGetProperty("isDone", out var done) && done.ValueKind == JsonValueKind.True);
    }
    catch (JsonException)
    {
      return ("", false);
    }

    static string? Text(JsonElement root, string key) =>
      root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()?.Trim() : null;
  }

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

  private static MySqlCommand Command(
    MySqlConnection c, MySqlTransaction t, string sql, params (string Name, object Value)[] parameters
  )
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }
}
