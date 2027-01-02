using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.News;
using Backend.DTOs.Organization;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

// Neuigkeiten aus dem Protokoll: was andere getan haben und was die Person wissen sollte.
// „personal“ betrifft sie selbst, „action“ ihre Aktionen und „organization“ den ganzen Stamm.
public sealed class NewsRepository(DatabaseService databaseService)
{
  private const string UtcFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'";
  private const int MaxAgeDays = 30;
  // So viele Einträge lassen sich auch auf einmal löschen.
  private const int MaxRows = NewsDismissRequest.MaxIds;
  private static readonly TimeSpan MergeWindow = TimeSpan.FromHours(12);
  // Mehr gelesene Zugriffe zeigt nur die Historie.
  private const int MaxSeenAccess = 30;
  // Auf weitere ungelesene Zugriffe weist ein eigener Eintrag hin.
  private const int MaxUnseenAccess = 100;
  private const string AccessLink = "/admin?tab=zugriffe";

  private static readonly (string Action, int Module)[] Sources =
  [
    ("Cookbook.recipe.create", OrganizationModulePolicy.Cookbook),
    ("Cookbook.shopping_list.create", OrganizationModulePolicy.Cookbook),
    ("Action.create", OrganizationModulePolicy.Actions),
    ("Action.edit", OrganizationModulePolicy.Actions),
    ("Action.archive", OrganizationModulePolicy.Actions),
    ("Action.join", OrganizationModulePolicy.Actions),
    ("Action.join_request.create", OrganizationModulePolicy.Actions),
    ("Action.join_request.decline", OrganizationModulePolicy.Actions),
    ("Action.person.set", OrganizationModulePolicy.Actions),
    ("Action.workgroup.create", OrganizationModulePolicy.Actions),
    ("Action.workgroup.edit", OrganizationModulePolicy.Actions),
    ("Action.workgroup.members", OrganizationModulePolicy.Actions),
    ("Action.task.create", OrganizationModulePolicy.Actions),
    ("Action.task.edit", OrganizationModulePolicy.Actions),
    ("Action.material.create", OrganizationModulePolicy.Actions),
    ("Damage.create", OrganizationModulePolicy.Damages),
  ];

  private sealed record AuditRow(
    ulong Id, string Action, string? TargetId, string? Details, DateTime CreatedAtUtc, ulong? ActorId, string Actor,
    string? ActionTitle, string ItemName, string PersonName
  );

  private sealed record Permissions(bool Cookbook, bool HandlesDamages);

  // Text bekommt die Anzahl zusammengefasster Einträge.
  private sealed record Entry(string Kind, string Scope, Func<int, string> Text, string Subject, string? Link)
  {
    // Ohne Namen, wenn der Satz für sich steht („Sommerlager verschoben“).
    public bool HasActor { get; init; } = true;
    public bool CanMerge { get; init; }
  }

  private sealed class Draft(AuditRow newest, Entry entry)
  {
    public AuditRow Newest { get; } = newest;
    public Entry Entry { get; } = entry;
    public DateTime OldestUtc { get; set; } = newest.CreatedAtUtc;
    public List<string> SourceIds { get; } = [IdText(newest.Id)];
    public List<string> Subjects { get; } = entry.Subject.Length > 0 ? [entry.Subject] : [];
  }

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
      MergeItems(access, BuildItems(rows, IdText(actorId), permissions, lastSeen)));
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

  public async Task DismissAsync(ulong actorId, ulong orgId, IReadOnlyList<ulong> ids, CancellationToken ct = default)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
    // Ältere Einträge tauchen ohnehin nicht mehr auf.
    await using (var cleanup = Command(c, t, $"""
      DELETE FROM organization_news_dismissals
      WHERE user_id = @actor AND organization_id = @org
        AND dismissed_at < CURRENT_TIMESTAMP(6) - INTERVAL {MaxAgeDays + 1} DAY;
      """, ("@org", orgId), ("@actor", actorId)))
      await cleanup.ExecuteNonQueryAsync(ct);
    await using var cmd = Command(c, t, $"""
      INSERT IGNORE INTO organization_news_dismissals (user_id, organization_id, audit_log_id)
      SELECT @actor, l.organization_id, l.id FROM audit_logs l
      WHERE l.organization_id = @org AND l.id IN ({string.Join(", ", ids)});
      """, ("@org", orgId), ("@actor", actorId));
    await cmd.ExecuteNonQueryAsync(ct);
    await t.CommitAsync(ct);
  }

  public async Task RestoreAsync(ulong actorId, ulong orgId, IReadOnlyList<ulong> ids, CancellationToken ct = default)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await OrganizationAccess.RequireMemberAsync(c, t, actorId, orgId, ct);
    await using var cmd = Command(c, t, $"""
      DELETE FROM organization_news_dismissals
      WHERE user_id = @actor AND organization_id = @org AND audit_log_id IN ({string.Join(", ", ids)});
      """, ("@org", orgId), ("@actor", actorId));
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
    return new Permissions(
      granted.Contains("Cookbook.view") || granted.Contains("Cookbook.all"),
      granted.Contains("Damage.edit") || granted.Contains("Damage.resolve") || granted.Contains("Damage.all"));
  }

  private static async Task<List<AuditRow>> LoadRowsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, int disabledModules, CancellationToken ct
  )
  {
    var actions = Sources.Where(s => (disabledModules & s.Module) == 0).Select(s => s.Action).ToList();
    if (actions.Count == 0) return [];

    // Was in einer Aktion passiert, sehen nur Beteiligte. Dass es die Aktion gibt, sehen alle.
    // created_at steht in der Zeitzone der Datenbanksitzung.
    var rows = new List<AuditRow>();
    await using var cmd = Command(c, t, $"""
      SELECT l.id, l.action, l.target_id, l.details,
        CONVERT_TZ(l.created_at, @@session.time_zone, '+00:00'), l.actor_user_id, u.firstname, a.title,
        COALESCE(m.name, g.name, ''), CASE l.action
          WHEN 'Action.join_request.create' THEN CONCAT_WS(' ', u.firstname, u.lastname)
          ELSE COALESCE(p.firstname, '') END
      FROM audit_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      LEFT JOIN actions a ON l.target_type = 'action'
        AND a.organization_id = l.organization_id AND a.id = CAST(l.target_id AS UNSIGNED)
      LEFT JOIN materials m ON l.action IN ('Action.material.create', 'Damage.create')
        AND m.organization_id = l.organization_id AND m.id = CAST(JSON_VALUE(l.details, '$.materialId') AS UNSIGNED)
      LEFT JOIN material_groups g ON l.action = 'Action.material.create'
        AND g.organization_id = l.organization_id AND g.id = CAST(JSON_VALUE(l.details, '$.groupId') AS UNSIGNED)
      LEFT JOIN users p ON l.action = 'Action.person.set'
        AND p.id = CAST(JSON_VALUE(l.details, '$.userId') AS UNSIGNED)
      WHERE l.organization_id = @org
        AND l.created_at >= CURRENT_TIMESTAMP(6) - INTERVAL {MaxAgeDays} DAY
        AND NOT (l.actor_user_id <=> @actor)
        AND l.action IN ({string.Join(", ", actions.Select((_, i) => $"@a{i}"))})
        AND NOT EXISTS (
          SELECT 1 FROM organization_news_dismissals x
          WHERE x.user_id = @actor AND x.organization_id = l.organization_id AND x.audit_log_id = l.id
        )
        AND (
          l.action NOT LIKE 'Action.%'
          OR (a.id IS NOT NULL
            AND (a.archived_at IS NULL OR l.action = 'Action.archive')
            AND CASE l.action
              WHEN 'Action.create' THEN 1
              -- Offene Anfragen sieht nur die AK-Leitung, eine Ablehnung nur die Person selbst.
              WHEN 'Action.join_request.create' THEN EXISTS (
                SELECT 1 FROM action_join_requests r
                JOIN action_workgroups w ON w.organization_id = r.organization_id AND w.action_id = r.action_id
                  AND w.kind = 'lead' AND w.archived_at IS NULL
                JOIN action_workgroup_members wm ON wm.organization_id = w.organization_id
                  AND wm.action_id = w.action_id AND wm.workgroup_id = w.id AND wm.user_id = @actor
                WHERE r.organization_id = l.organization_id AND r.action_id = a.id AND r.user_id = l.actor_user_id
              )
              WHEN 'Action.join_request.decline' THEN JSON_VALUE(l.details, '$.userId') = CAST(@actor AS CHAR)
              ELSE {ActionAccess.InvolvedPredicate} END)
        )
        AND (l.action <> 'Damage.create' OR EXISTS (
          SELECT 1 FROM damage_reports d
          WHERE d.organization_id = l.organization_id AND d.id = CAST(l.target_id AS UNSIGNED)
            AND d.archived_at IS NULL AND d.repair_status <> 'resolved'
        ))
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
        reader.IsDBNull(7) ? null : reader.GetString(7),
        reader.GetString(8), reader.GetString(9).Trim()));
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
    var (seen, _) = await LoadGrantsAsync(c, t, actorId, orgId, lastSeen, "g.created_at <= @seen", MaxSeenAccess, false, ct);
    var more = total - unseen.Count;
    if (more == 0) return [.. unseen, .. seen];
    var hint = AccessItem(
      "access:more", "",
      more == 1 ? "Es gibt 1 weiteren Zugriff auf eure Organisation" : $"Es gibt {more} weitere Zugriffe auf eure Organisation",
      "", unseen[^1].CreatedAt, true);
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
      items.Add(AccessItem(
        $"access:{IdText(reader.GetUInt64(0))}", reader.GetString(1),
        "hat Zugriff auf eure Organisation gestartet", reader.GetString(2),
        reader.GetDateTime(3).ToString(UtcFormat, CultureInfo.InvariantCulture), isNew));
    }
    return (items, total);
  }

  // Ohne SourceIds: Zugriffe sind ein Sicherheitshinweis und lassen sich nicht löschen.
  private static NewsItemDto AccessItem(string id, string actor, string text, string subject, string createdAt, bool isNew) =>
    new(id, [], "access", "personal", null, null, actor, text, subject, createdAt, AccessLink, isNew);

  // Ungelesene Zugriffe stehen immer oben, gelesene reihen sich nach der Zeit ein.
  private static List<NewsItemDto> MergeItems(List<NewsItemDto> access, List<NewsItemDto> others) =>
  [
    .. access.Where(item => item.IsNew),
    .. access.Where(item => !item.IsNew).Concat(others)
      .OrderByDescending(item => item.CreatedAt, StringComparer.Ordinal),
  ];

  private static List<NewsItemDto> BuildItems(List<AuditRow> rows, string actorId, Permissions permissions, DateTime? lastSeen)
  {
    var drafts = new List<Draft>();
    var mergeable = new Dictionary<string, Draft>(StringComparer.Ordinal);
    foreach (var row in rows)
    {
      var entry = Describe(row, actorId, permissions);
      if (entry is null) continue;
      var key = $"{row.Action}|{entry.Scope}|{row.TargetId}|{row.ActorId}";
      if (entry.CanMerge && mergeable.TryGetValue(key, out var draft) && draft.OldestUtc - row.CreatedAtUtc <= MergeWindow)
      {
        draft.SourceIds.Add(IdText(row.Id));
        draft.OldestUtc = row.CreatedAtUtc;
        if (entry.Subject.Length > 0 && !draft.Subjects.Contains(entry.Subject)) draft.Subjects.Add(entry.Subject);
        continue;
      }
      draft = new Draft(row, entry);
      drafts.Add(draft);
      if (entry.CanMerge) mergeable[key] = draft;
    }

    return drafts.Select(draft =>
    {
      var (row, entry) = (draft.Newest, draft.Entry);
      var inAction = entry.Scope == "action";
      return new NewsItemDto(
        IdText(row.Id), draft.SourceIds, entry.Kind, entry.Scope,
        inAction ? row.TargetId : null, inAction ? row.ActionTitle : null,
        entry.HasActor ? row.Actor : "", entry.Text(draft.SourceIds.Count), JoinSubjects(draft.Subjects),
        row.CreatedAtUtc.ToString(UtcFormat, CultureInfo.InvariantCulture), entry.Link,
        lastSeen is not null && row.CreatedAtUtc > lastSeen);
    }).ToList();
  }

  private static string JoinSubjects(List<string> subjects) => subjects.Count <= 3
    ? string.Join(", ", subjects)
    : $"{string.Join(", ", subjects.Take(2))} und {subjects.Count - 2} weitere";

  // null: nicht wichtig genug für die Neuigkeiten.
  private static Entry? Describe(AuditRow row, string actorId, Permissions may)
  {
    var details = new AuditDetails(row.Details);
    var title = row.ActionTitle ?? "";
    var action = string.IsNullOrEmpty(row.TargetId) ? "/actions" : $"/actions/{row.TargetId}";
    var cookbook = may.Cookbook ? "/cookbook" : null;
    var addedIds = details.Texts("addedUserIds");
    var addedMe = addedIds.Contains(actorId, StringComparer.Ordinal);

    switch (row.Action)
    {
      case "Cookbook.recipe.create":
        return new("recipe", "organization", _ => "hat ein Rezept angelegt", details.Name, cookbook);
      case "Cookbook.shopping_list.create":
        return new("shopping", "organization", _ => "hat eine Einkaufsliste erstellt", details.Name, cookbook);

      case "Action.create":
        return addedMe
          ? new("membership", "personal", _ => "hat dich in eine neue Aktion aufgenommen", title, action)
          : new("action", "organization", _ => "hat eine Aktion erstellt", title, action);
      case "Action.edit":
        if (addedMe) return new("membership", "personal", _ => "hat dich aufgenommen", title, action);
        var (dates, location) = (details.Flag("datesChanged"), details.Flag("locationChanged"));
        if (!dates && !location) return null;
        var period = FormatPeriod(details.Text("startDate"), details.Text("endDate"));
        var place = details.Text("locationName") is { Length: > 0 } name ? name : "Ort noch offen";
        return new("schedule", "personal",
          _ => dates && location ? $"{title}: Termin und Ort neu" : dates ? $"{title} verschoben" : $"{title}: neuer Ort",
          dates && location ? $"{period}, {place}" : dates ? $"Jetzt {period}" : place, action) { HasActor = false };
      case "Action.archive":
        return new("archive", "personal", _ => $"{title} wurde archiviert", $"Von {row.Actor}", null) { HasActor = false };

      case "Action.join":
        return new("team", "action", _ => "ist jetzt dabei", "Mit Einladungscode", $"{action}?tab=teilnehmer");
      case "Action.join_request.create":
        return new("membership", "personal", _ => $"{row.PersonName} möchte mitmachen", title, action) { HasActor = false };
      case "Action.join_request.decline":
        return new("membership", "personal", _ => "Deine Anfrage wurde abgelehnt", title, action) { HasActor = false };
      case "Action.person.set":
        var lead = details.Flag("lead");
        if (!lead && !details.Flag("added")) return null;
        if (details.Text("userId") == actorId)
          return new("membership", "personal", _ => lead ? "hat dich zur AK-Leitung gemacht" : "hat dich aufgenommen", title, action);
        var person = row.PersonName.Length > 0 ? row.PersonName : "jemanden";
        return new("team", "action",
          _ => lead ? $"hat {person} zur AK-Leitung gemacht" : $"hat {person} aufgenommen", "", $"{action}?tab=teilnehmer");
      case "Action.workgroup.create" or "Action.workgroup.edit" or "Action.workgroup.members":
        if (addedMe) return new("membership", "personal", _ => $"hat dich zu {details.Name} hinzugefügt", title, action);
        if (addedIds.Count == 0) return null;
        return new("team", "action",
          _ => addedIds.Count == 1 ? "hat eine Person hinzugefügt" : $"hat {addedIds.Count} Personen hinzugefügt",
          details.Name, $"{action}?tab=teilnehmer");

      case "Action.task.create" or "Action.task.edit":
        var isDone = details.Flag("isDone");
        var isEdit = row.Action == "Action.task.edit";
        if (!isDone && details.Text("assignedUserId") == actorId && (!isEdit || details.Flag("assigneeChanged")))
          return new("task", "personal", _ => "hat dir eine Aufgabe gegeben", details.Name, action);
        if (!isEdit)
          return new("task", "action", n => n == 1 ? "hat eine Aufgabe erstellt" : $"hat {n} Aufgaben erstellt", details.Name, action) { CanMerge = true };
        // Ältere Einträge halten nicht fest, ob sich der Haken geändert hat.
        if (!isDone || !(details.Flag("doneChanged") || !details.Has("doneChanged"))) return null;
        return new("task", "action", n => n == 1 ? "hat eine Aufgabe erledigt" : $"hat {n} Aufgaben erledigt", details.Name, action) { CanMerge = true };

      case "Action.material.create":
        return new("material", "action",
          n => n == 1 ? "hat ein Ding zur Packliste ergänzt" : $"hat {n} Dinge zur Packliste ergänzt",
          row.ItemName, $"{action}?tab=materiallist") { CanMerge = true };
      case "Damage.create":
        return may.HandlesDamages
          ? new("damage", "personal", _ => "hat einen Schaden gemeldet", row.ItemName, "/damages")
          : null;
      default:
        return null;
    }
  }

  private static readonly string[] Months =
    ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  // „12.–14. März“, „30. April – 2. Mai“ oder „12. März“
  private static string FormatPeriod(string? start, string? end)
  {
    if (!TryDate(start, out var from) || !TryDate(end, out var to)) return "";
    if (from == to) return Day(to);
    return from.Year == to.Year && from.Month == to.Month ? $"{from.Day}.–{Day(to)}" : $"{Day(from)} – {Day(to)}";

    static string Day(DateOnly date) => $"{date.Day}. {Months[date.Month - 1]}";
    static bool TryDate(string? value, out DateOnly date) =>
      DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
  }

  private sealed class AuditDetails
  {
    private readonly JsonElement root;

    public AuditDetails(string? json)
    {
      if (string.IsNullOrWhiteSpace(json)) return;
      try
      {
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind == JsonValueKind.Object) root = doc.RootElement.Clone();
      }
      catch (JsonException) { }
    }

    public string Name => Text("title") ?? Text("name") ?? "";

    public bool Has(string key) => Find(key) is not null;

    public bool Flag(string key) => Find(key)?.ValueKind == JsonValueKind.True;

    public string? Text(string key) =>
      Find(key) is { ValueKind: JsonValueKind.String } value ? value.GetString()?.Trim() : null;

    public List<string> Texts(string key) =>
      Find(key) is { ValueKind: JsonValueKind.Array } list
        ? list.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!).ToList()
        : [];

    private JsonElement? Find(string key) =>
      root.ValueKind == JsonValueKind.Object && root.TryGetProperty(key, out var value) ? value : null;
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
