using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class ActionRepository(
  DatabaseService databaseService
)
{
  private const string DateTimeFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";
  private const string DateFormat = "yyyy-MM-dd";
  private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

  // --------------------------------------------------
  // Shared organization lock + membership or temporary access + module gate
  // --------------------------------------------------

  private async Task<T> ExecuteAuthorizedAsync<T>(
    ulong actorId,
    ulong orgId,
    Func<MySqlConnection, MySqlTransaction, Task<T>> operation,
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
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & OrganizationModulePolicy.Actions) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Das Modul Aktionen ist für diese Organisation nicht aktiviert.");
    }

    await using (var cmd = Command(c, t, $"SELECT {OrganizationAccess.MayEnter};", ("@org", orgId), ("@actor", actorId)))
    {
      if (!Convert.ToBoolean(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine aktive Mitgliedschaft in dieser Organisation.");
    }

    var result = await operation(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  // Wie ExecuteAuthorizedAsync, aber nur für Personen, die Zugang zu dieser Aktion haben.
  private Task<T> ExecuteForActionAsync<T>(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    Func<MySqlConnection, MySqlTransaction, Task<T>> operation,
    CancellationToken ct
  ) => ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
  {
    await ActionAccess.RequireAsync(c, t, actorId, orgId, actionId, ct);
    return await operation(c, t);
  }, ct);

  // Auch ohne Zugang lesbar. canAccess false: Der Aufrufer gibt nur heraus, was alle lesen dürfen.
  private Task<T> ExecuteForReadingAsync<T>(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    Func<MySqlConnection, MySqlTransaction, bool, Task<T>> operation,
    CancellationToken ct
  ) => ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    await operation(c, t, await ActionAccess.RequireReadableAsync(c, t, actorId, orgId, actionId, ct)), ct);

  private static MySqlCommand Command(
    MySqlConnection c,
    MySqlTransaction t,
    string sql,
    params (string Name, object Value)[] parameters
  )
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

  private static string FormatWallClock(DateTime value) =>
    value.ToString(DateTimeFormat, CultureInfo.InvariantCulture);

  private static string FormatDate(DateOnly value) =>
    value.ToString(DateFormat, CultureInfo.InvariantCulture);

  private static DateOnly ReadDateOnly(MySqlDataReader reader, int ordinal)
  {
    var value = reader.GetValue(ordinal);
    return value switch
    {
      DateOnly d => d,
      DateTime dt => DateOnly.FromDateTime(dt),
      _ => DateOnly.ParseExact(reader.GetString(ordinal), DateFormat, CultureInfo.InvariantCulture),
    };
  }

  private static async Task AuditActionAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong actionId,
    string action,
    object? details,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'action', @target, @details);
      """,
      ("@org", orgId),
      ("@actor", actorId),
      ("@action", action),
      ("@target", IdText(actionId)),
      ("@details", details is null ? (object)DBNull.Value : JsonSerializer.Serialize(details, JsonOptions)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static async Task EnsureActiveActionAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM actions
      WHERE organization_id = @org AND id = @action AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
  }

  private static async Task ValidateOrgMembersExistAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    IReadOnlyCollection<ulong> userIds,
    CancellationToken ct
  )
  {
    if (userIds.Count == 0) return;
    var distinct = userIds.Distinct().ToList();
    var parameters = distinct.Select((id, i) => ($"@u{i}", (object)id)).ToList();
    var placeholders = string.Join(",", parameters.Select(p => p.Item1));
    parameters.Add(("@org", orgId));

    await using var cmd = Command(c, t, $"""
      SELECT COUNT(*) FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org AND m.status = 'active' AND m.user_id IN ({placeholders});
      """, parameters.ToArray());

    var count = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
    if (count != distinct.Count)
      throw new AppException(400, "INVALID_ORGANIZATION_MEMBER", "Mindestens eine ausgewählte Person ist kein aktives Mitglied dieser Organisation.");
  }

  private static List<ActionStickerDto> ReadStickers(string? json)
  {
    if (string.IsNullOrWhiteSpace(json)) return [];
    try
    {
      return JsonSerializer.Deserialize<List<ActionStickerDto>>(json, JsonOptions) ?? [];
    }
    catch (JsonException)
    {
      return [];
    }
  }

  private static List<ActionParticipantMemberDto> ReadParticipantMembers(string? json)
  {
    if (string.IsNullOrWhiteSpace(json)) return [];
    try
    {
      return JsonSerializer.Deserialize<List<ActionParticipantMemberDto>>(json, JsonOptions) ?? [];
    }
    catch (JsonException)
    {
      return [];
    }
  }

  private static ActionModules ReadModules(MySqlDataReader reader, int ordinal) =>
    new(reader.GetBoolean(ordinal), reader.GetBoolean(ordinal + 1), reader.GetBoolean(ordinal + 2));

  private static bool IsActorAssigned(
    ulong actorId,
    ulong? createdByUserId,
    IReadOnlyList<ActionParticipantMemberDto> participantMembers,
    bool inWorkgroup
  )
  {
    if (inWorkgroup) return true;
    if (createdByUserId.HasValue && createdByUserId.Value == actorId) return true;
    var actorText = IdText(actorId);
    return participantMembers.Any(m => string.Equals(m.UserId, actorText, StringComparison.Ordinal));
  }

  // --------------------------------------------------
  // Actions CRUD
  // --------------------------------------------------

  public Task<List<ActionSummaryDto>> GetAllAsync(ulong actorId, ulong orgId, CancellationToken ct = default) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var orgText = IdText(orgId);
      var readyIds = await LoadReadyActionIdsAsync(c, t, actorId, orgId, null, ct);
      await using var cmd = Command(c, t, $"""
        SELECT
          a.id, a.title, a.start_date, a.end_date, a.scope, a.icon, a.color, a.stickers_json,
          a.location_name, a.location_address, a.location_lat, a.location_lon,
          a.participants_count, a.helpers_count, a.participants_label, a.revision,
          a.created_at, a.updated_at,
          (
            EXISTS (SELECT 1 FROM action_workgroups w WHERE w.organization_id = a.organization_id AND w.action_id = a.id AND w.archived_at IS NULL AND w.kind = 'custom')
            OR EXISTS (SELECT 1 FROM action_tasks tk WHERE tk.organization_id = a.organization_id AND tk.action_id = a.id AND tk.archived_at IS NULL)
            OR EXISTS (SELECT 1 FROM action_notes n WHERE n.organization_id = a.organization_id AND n.action_id = a.id AND n.archived_at IS NULL)
            OR EXISTS (SELECT 1 FROM action_attachments att WHERE att.organization_id = a.organization_id AND att.action_id = a.id AND att.archived_at IS NULL)
            OR EXISTS (SELECT 1 FROM action_material_items mi WHERE mi.organization_id = a.organization_id AND mi.action_id = a.id AND mi.archived_at IS NULL)
          ) AS has_content,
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
          ) AS in_workgroup,
          {ActionAccess.Predicate} AS can_access,
          a.module_planner, a.module_shopping, a.module_material
        FROM actions a
        WHERE a.organization_id = @org AND a.archived_at IS NULL
        ORDER BY a.start_date ASC, a.id ASC;
        """, ("@org", orgId), ("@actor", actorId));

      var items = new List<ActionSummaryDto>();
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        var createdByUserId = reader.IsDBNull(19) ? (ulong?)null : reader.GetUInt64(19);
        var participantMembers = ReadParticipantMembers(reader.IsDBNull(20) ? null : reader.GetString(20));
        var inWorkgroup = Convert.ToBoolean(reader.GetValue(21), CultureInfo.InvariantCulture);
        // Ohne Zugang gibt es nur, was die Karte zeigt.
        var canAccess = Convert.ToBoolean(reader.GetValue(22), CultureInfo.InvariantCulture);

        items.Add(new ActionSummaryDto(
          IdText(reader.GetUInt64(0)),
          orgText,
          reader.GetString(1),
          FormatDate(ReadDateOnly(reader, 2)),
          FormatDate(ReadDateOnly(reader, 3)),
          reader.GetString(4),
          reader.GetString(5),
          reader.GetString(6),
          ReadStickers(reader.IsDBNull(7) ? null : reader.GetString(7)),
          reader.GetString(8),
          canAccess ? reader.GetString(9) : "",
          !canAccess || reader.IsDBNull(10) ? null : Convert.ToDouble(reader.GetDecimal(10), CultureInfo.InvariantCulture),
          !canAccess || reader.IsDBNull(11) ? null : Convert.ToDouble(reader.GetDecimal(11), CultureInfo.InvariantCulture),
          reader.IsDBNull(12) ? null : reader.GetUInt32(12),
          reader.IsDBNull(13) ? null : reader.GetUInt32(13),
          reader.GetString(14),
          Convert.ToBoolean(reader.GetValue(18), CultureInfo.InvariantCulture),
          reader.GetUInt32(15),
          FormatWallClock(reader.GetDateTime(16)),
          FormatWallClock(reader.GetDateTime(17)),
          ReadModules(reader, 23).ToKeys(),
          IsActorAssigned(actorId, createdByUserId, participantMembers, inWorkgroup),
          canAccess,
          readyIds.Contains(reader.GetUInt64(0))
        ));
      }
      return items;
    }, ct);

  public Task<ActionDetailDto> GetByIdAsync(ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default) =>
    ExecuteForReadingAsync(actorId, orgId, actionId, async (c, t, canAccess) =>
    {
      var detail = await ReadDetailAsync(c, t, actorId, orgId, actionId, ct);
      return canAccess ? detail : LimitToReading(detail, (await ReadJoinRequestUserIdsAsync(c, t, orgId, actionId, ct)).Contains(IdText(actorId)));
    }, ct);

  // Was die Karte nicht zeigt und was Personen betrifft, bleibt ohne Zugang auf dem Server.
  private static ActionDetailDto LimitToReading(ActionDetailDto detail, bool hasJoinRequest)
  {
    var visibleIds = detail.Workgroups.SelectMany(w => w.MemberIds)
      .Concat(detail.Tasks.Select(task => task.AssignedUserId).OfType<string>())
      .ToHashSet(StringComparer.Ordinal);
    return detail with
    {
      LocationAddress = "", LocationLat = null, LocationLon = null,
      ParticipantMembers = [], Notes = [], Attachments = [],
      OrganizationMembers = detail.OrganizationMembers
        .Where(m => visibleIds.Contains(m.Id)).Select(m => m with { Email = "" }).ToList(),
      CanArchive = false, CanManagePeople = false, CreatedByUserId = null,
      CanAccess = false, HasJoinRequest = hasJoinRequest, JoinRequestUserIds = [],
    };
  }

  public Task<ActionDetailDto> CreateAsync(ulong actorId, ulong orgId, ActionWriteValues values, CancellationToken ct = default) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var participantUserIds = values.ParticipantMembers
        .Where(m => !string.IsNullOrEmpty(m.UserId))
        .Select(m => ulong.Parse(m.UserId!, CultureInfo.InvariantCulture))
        .ToList();
      await ValidateOrgMembersExistAsync(c, t, orgId, participantUserIds, ct);

      await using var cmd = Command(c, t, """
        INSERT INTO actions (
          organization_id, title, start_date, end_date, scope, icon, color, stickers_json,
          location_name, location_address, location_lat, location_lon,
          participants_count, helpers_count, participants_label, participants_json,
          module_planner, module_shopping, module_material,
          created_by_user_id, revision
        ) VALUES (
          @org, @title, @startDate, @endDate, @scope, @icon, @color, @stickersJson,
          @locationName, @locationAddress, @locationLat, @locationLon,
          @participantsCount, @helpersCount, @participantsLabel, @participantsJson,
          @modulePlanner, @moduleShopping, @moduleMaterial,
          @actor, 1
        );
        """,
        ("@org", orgId),
        ("@title", values.Title),
        ("@startDate", FormatDate(values.StartDate)),
        ("@endDate", FormatDate(values.EndDate)),
        ("@scope", values.Scope),
        ("@icon", values.Icon),
        ("@color", values.Color),
        ("@stickersJson", JsonSerializer.Serialize(values.Stickers, JsonOptions)),
        ("@locationName", values.LocationName),
        ("@locationAddress", values.LocationAddress),
        ("@locationLat", values.LocationLat.HasValue ? (object)Math.Round(values.LocationLat.Value, 6) : DBNull.Value),
        ("@locationLon", values.LocationLon.HasValue ? (object)Math.Round(values.LocationLon.Value, 6) : DBNull.Value),
        ("@participantsCount", values.ParticipantsCount.HasValue ? (object)values.ParticipantsCount.Value : DBNull.Value),
        ("@helpersCount", values.HelpersCount.HasValue ? (object)values.HelpersCount.Value : DBNull.Value),
        ("@participantsLabel", values.ParticipantsLabel),
        ("@participantsJson", JsonSerializer.Serialize(values.ParticipantMembers, JsonOptions)),
        ("@modulePlanner", (values.Modules ?? ActionModules.All).Planner),
        ("@moduleShopping", (values.Modules ?? ActionModules.All).Shopping),
        ("@moduleMaterial", (values.Modules ?? ActionModules.All).Material),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);

      var actionId = checked((ulong)cmd.LastInsertedId);
      await CreateLeadWorkgroupAsync(c, t, orgId, actionId, actorId, ct);
      foreach (var (index, workgroup) in values.Workgroups.Index())
        await InsertWorkgroupAsync(c, t, orgId, actionId, workgroup, (uint)index + 1, ct);
      await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.create", new { title = values.Title, startDate = FormatDate(values.StartDate), endDate = FormatDate(values.EndDate), scope = values.Scope,
        addedUserIds = IdTexts(participantUserIds.Concat(values.Workgroups.SelectMany(w => w.MemberIds ?? []))) }, ct);
      return await ReadDetailAsync(c, t, actorId, orgId, actionId, ct);
    }, ct);

  public Task<ActionDetailDto> UpdateAsync(ulong actorId, ulong orgId, ulong actionId, ActionWriteValues values, CancellationToken ct = default) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await LockActionRevisionAsync(c, t, orgId, actionId, values.Revision!.Value, ct);
      if (!await CanManagePeopleAsync(c, t, actorId, orgId, actionId, ct))
        values = await KeepStoredParticipantsAsync(c, t, orgId, actionId, values, ct);
      var before = await ReadAuditStateAsync(c, t, orgId, actionId, ct);
      var participantUserIds = values.ParticipantMembers
        .Where(m => !string.IsNullOrEmpty(m.UserId))
        .Select(m => ulong.Parse(m.UserId!, CultureInfo.InvariantCulture))
        .ToList();
      await ValidateOrgMembersExistAsync(c, t, orgId, participantUserIds, ct);

      await using var cmd = Command(c, t, """
        UPDATE actions SET
          title = @title,
          start_date = @startDate,
          end_date = @endDate,
          scope = @scope,
          icon = @icon,
          color = @color,
          stickers_json = @stickersJson,
          location_name = @locationName,
          location_address = @locationAddress,
          location_lat = @locationLat,
          location_lon = @locationLon,
          participants_count = @participantsCount,
          helpers_count = @helpersCount,
          participants_label = @participantsLabel,
          participants_json = @participantsJson,
          module_planner = COALESCE(@modulePlanner, module_planner),
          module_shopping = COALESCE(@moduleShopping, module_shopping),
          module_material = COALESCE(@moduleMaterial, module_material),
          revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", actionId),
        ("@title", values.Title),
        ("@startDate", FormatDate(values.StartDate)),
        ("@endDate", FormatDate(values.EndDate)),
        ("@scope", values.Scope),
        ("@icon", values.Icon),
        ("@color", values.Color),
        ("@stickersJson", JsonSerializer.Serialize(values.Stickers, JsonOptions)),
        ("@locationName", values.LocationName),
        ("@locationAddress", values.LocationAddress),
        ("@locationLat", values.LocationLat.HasValue ? (object)Math.Round(values.LocationLat.Value, 6) : DBNull.Value),
        ("@locationLon", values.LocationLon.HasValue ? (object)Math.Round(values.LocationLon.Value, 6) : DBNull.Value),
        ("@participantsCount", values.ParticipantsCount.HasValue ? (object)values.ParticipantsCount.Value : DBNull.Value),
        ("@helpersCount", values.HelpersCount.HasValue ? (object)values.HelpersCount.Value : DBNull.Value),
        ("@participantsLabel", values.ParticipantsLabel),
        ("@participantsJson", JsonSerializer.Serialize(values.ParticipantMembers, JsonOptions)),
        ("@modulePlanner", (object?)values.Modules?.Planner ?? DBNull.Value),
        ("@moduleShopping", (object?)values.Modules?.Shopping ?? DBNull.Value),
        ("@moduleMaterial", (object?)values.Modules?.Material ?? DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);

      await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.edit", new
      {
        title = values.Title,
        startDate = FormatDate(values.StartDate),
        endDate = FormatDate(values.EndDate),
        locationName = values.LocationName,
        datesChanged = before.StartDate != values.StartDate || before.EndDate != values.EndDate,
        locationChanged = before.LocationName != values.LocationName || before.LocationAddress != values.LocationAddress,
        addedUserIds = IdTexts(participantUserIds.Except(before.ParticipantIds)),
      }, ct);
      await ClearJoinRequestsAsync(c, t, orgId, actionId, participantUserIds, ct);
      return await ReadDetailAsync(c, t, actorId, orgId, actionId, ct);
    }, ct);

  public Task ArchiveAsync(ulong actorId, ulong orgId, ulong actionId, uint revision, CancellationToken ct = default) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
      if (!await CanArchiveAsync(c, t, actorId, orgId, actionId, ct))
        throw new AppException(403, "ACCESS_DENIED", "Nur wer die Aktion erstellt hat oder Administratoren dürfen sie archivieren.");
      await LockActionRevisionAsync(c, t, orgId, actionId, revision, ct);
      await using var cmd = Command(c, t, """
        UPDATE actions
        SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", actionId));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.archive", null, ct);
      return true;
    }, ct);

  // --------------------------------------------------
  // Workgroups & members
  // --------------------------------------------------

  public Task<ActionWorkgroupDto> CreateWorkgroupAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionWorkgroupWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    if (values.Kind == "lead")
      throw new AppException(400, "ACTION_LEAD_WORKGROUP_FIXED", "Die AK-Leitung ist in jeder Aktion fest vorhanden und kann nicht zusätzlich angelegt werden.");
    var memberIds = values.MemberIds ?? [];
    await ValidateOrgMembersExistAsync(c, t, orgId, memberIds, ct);

    var position = values.Position ?? await NextPositionAsync(c, t, "action_workgroups", orgId, actionId, ct);
    var workgroupId = await InsertWorkgroupAsync(c, t, orgId, actionId, values, position, ct);
    await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, workgroupId, memberIds, ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.workgroup.create", new { workgroupId = IdText(workgroupId), name = values.Name, addedUserIds = IdTexts(memberIds) }, ct);
    return await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
  }, ct);

  public Task<ActionWorkgroupDto> UpdateWorkgroupAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong workgroupId, ActionWorkgroupWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_workgroups", orgId, actionId, workgroupId, values.Revision!.Value,
      "ACTION_WORKGROUP_NOT_FOUND", "Der Arbeitskreis wurde nicht gefunden.",
      "ACTION_WORKGROUP_CONFLICT", "Der Arbeitskreis wurde zwischenzeitlich geändert.", ct);

    var current = await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
    if (current.IsProtected && (current.Name != values.Name || current.Icon != values.Icon))
      throw new AppException(400, "ACTION_WORKGROUP_PROTECTED", "Dieser Arbeitskreis ist fest vorgegeben und kann nicht umbenannt werden.");
    if (values.MemberIds is not null)
      await ValidateMemberChangeAsync(c, t, orgId, current, values.MemberIds, ct);

    await using var cmd = Command(c, t, """
      UPDATE action_workgroups
      SET name = @name, icon = @icon, responsibility = @responsibility, position = COALESCE(@position, position), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """,
      ("@org", orgId), ("@action", actionId), ("@id", workgroupId),
      ("@name", values.Name), ("@icon", values.Icon),
      ("@responsibility", (object?)values.ResolveResponsibility(current.Kind, current.Name, current.Responsibility) ?? DBNull.Value),
      ("@position", values.Position.HasValue ? (object)values.Position.Value : DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);

    if (values.MemberIds is not null)
      await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, workgroupId, values.MemberIds, ct);

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.workgroup.edit", new { workgroupId = IdText(workgroupId), name = values.Name, addedUserIds = AddedMembers(current, values.MemberIds) }, ct);
    return await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
  }, ct);

  public Task<ActionWorkgroupDto> ReplaceWorkgroupMembersAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong workgroupId, ActionWorkgroupMembersValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_workgroups", orgId, actionId, workgroupId, values.Revision,
      "ACTION_WORKGROUP_NOT_FOUND", "Der Arbeitskreis wurde nicht gefunden.",
      "ACTION_WORKGROUP_CONFLICT", "Der Arbeitskreis wurde zwischenzeitlich geändert.", ct);
    var current = await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
    await ValidateMemberChangeAsync(c, t, orgId, current, values.MemberIds, ct);

    await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, workgroupId, values.MemberIds, ct);
    await using var cmd = Command(c, t, """
      UPDATE action_workgroups SET revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId));
    await cmd.ExecuteNonQueryAsync(ct);

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.workgroup.members", new { workgroupId = IdText(workgroupId), name = current.Name, count = values.MemberIds.Count, addedUserIds = AddedMembers(current, values.MemberIds) }, ct);
    return await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
  }, ct);

  public Task ArchiveWorkgroupAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong workgroupId, uint revision, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    await using (var check = Command(c, t, """
      SELECT is_protected, revision FROM action_workgroups
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId)))
    await using (var reader = await check.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "ACTION_WORKGROUP_NOT_FOUND", "Der Arbeitskreis wurde nicht gefunden.");
      if (reader.GetBoolean(0))
        throw new AppException(400, "ACTION_WORKGROUP_PROTECTED", "Dieser Arbeitskreis ist geschützt und kann nicht gelöscht werden.");
      if (reader.GetUInt32(1) != revision)
        throw new AppException(409, "ACTION_WORKGROUP_CONFLICT", "Der Arbeitskreis wurde zwischenzeitlich geändert.");
    }

    await using var cmd = Command(c, t, """
      UPDATE action_workgroups SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId));
    await cmd.ExecuteNonQueryAsync(ct);

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.workgroup.archive", new { workgroupId = IdText(workgroupId) }, ct);
    return true;
  }, ct);

  // --------------------------------------------------
  // Tasks
  // --------------------------------------------------

  public Task<ActionTaskDto> CreateTaskAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionTaskWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    if (values.AssignedUserId.HasValue)
      await ValidateOrgMembersExistAsync(c, t, orgId, [values.AssignedUserId.Value], ct);
    if (values.WorkgroupId.HasValue)
      await ValidateTaskWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId.Value, ct);

    var position = values.Position ?? await NextPositionAsync(c, t, "action_tasks", orgId, actionId, ct);
    await using var cmd = Command(c, t, """
      INSERT INTO action_tasks (
        organization_id, action_id, title, is_done, due_date, assigned_user_id, workgroup_id, position, revision, created_by_user_id
      ) VALUES (
        @org, @action, @title, @done, @dueDate, @assignee, @workgroup, @position, 1, @actor
      );
      """,
      ("@org", orgId), ("@action", actionId), ("@title", values.Title),
      ("@done", values.IsDone),
      ("@dueDate", values.DueDate.HasValue ? (object)FormatDate(values.DueDate.Value) : DBNull.Value),
      ("@assignee", values.AssignedUserId.HasValue ? (object)values.AssignedUserId.Value : DBNull.Value),
      ("@workgroup", (object?)values.WorkgroupId ?? DBNull.Value),
      ("@position", position), ("@actor", actorId));
    await cmd.ExecuteNonQueryAsync(ct);

    var taskId = checked((ulong)cmd.LastInsertedId);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.task.create", new { taskId = IdText(taskId), title = values.Title, assignedUserId = AssigneeText(values.AssignedUserId), isDone = values.IsDone }, ct);
    return await ReadTaskByIdAsync(c, t, orgId, actionId, taskId, ct);
  }, ct);

  public Task<ActionTaskDto> UpdateTaskAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong taskId, ActionTaskWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_tasks", orgId, actionId, taskId, values.Revision!.Value,
      "ACTION_TASK_NOT_FOUND", "Die Aufgabe wurde nicht gefunden.",
      "ACTION_TASK_CONFLICT", "Die Aufgabe wurde zwischenzeitlich geändert.", ct);
    var before = await ReadTaskByIdAsync(c, t, orgId, actionId, taskId, ct);
    if (values.AssignedUserId.HasValue)
      await ValidateOrgMembersExistAsync(c, t, orgId, [values.AssignedUserId.Value], ct);
    if (values.WorkgroupId.HasValue)
      await ValidateTaskWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId.Value, ct);

    await using var cmd = Command(c, t, """
      UPDATE action_tasks SET
        title = @title,
        is_done = @done,
        due_date = @dueDate,
        assigned_user_id = @assignee,
        workgroup_id = IF(@hasWorkgroup, @workgroup, workgroup_id),
        position = COALESCE(@position, position),
        revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """,
      ("@org", orgId), ("@action", actionId), ("@id", taskId),
      ("@title", values.Title), ("@done", values.IsDone),
      ("@dueDate", values.DueDate.HasValue ? (object)FormatDate(values.DueDate.Value) : DBNull.Value),
      ("@assignee", values.AssignedUserId.HasValue ? (object)values.AssignedUserId.Value : DBNull.Value),
      ("@hasWorkgroup", values.HasWorkgroupId), ("@workgroup", (object?)values.WorkgroupId ?? DBNull.Value),
      ("@position", values.Position.HasValue ? (object)values.Position.Value : DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.task.edit", new
    {
      taskId = IdText(taskId),
      title = values.Title,
      isDone = values.IsDone,
      doneChanged = before.IsDone != values.IsDone,
      assignedUserId = AssigneeText(values.AssignedUserId),
      assigneeChanged = before.AssignedUserId != AssigneeText(values.AssignedUserId),
    }, ct);
    return await ReadTaskByIdAsync(c, t, orgId, actionId, taskId, ct);
  }, ct);

  public Task ArchiveTaskAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong taskId, uint revision, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_tasks", orgId, actionId, taskId, revision,
      "ACTION_TASK_NOT_FOUND", "Die Aufgabe wurde nicht gefunden.",
      "ACTION_TASK_CONFLICT", "Die Aufgabe wurde zwischenzeitlich geändert.", ct);
    await RequireTaskDeleteAsync(c, t, actorId, orgId, actionId, taskId, ct);
    await using var cmd = Command(c, t, """
      UPDATE action_tasks SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", taskId));
    await cmd.ExecuteNonQueryAsync(ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.task.archive", new { taskId = IdText(taskId) }, ct);
    return true;
  }, ct);

  // --------------------------------------------------
  // Notes
  // --------------------------------------------------

  public Task<ActionNoteDto> CreateNoteAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionNoteWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await using var cmd = Command(c, t, """
      INSERT INTO action_notes (organization_id, action_id, author_user_id, title, body, is_pinned, revision)
      VALUES (@org, @action, @actor, @title, @body, @pinned, 1);
      """,
      ("@org", orgId), ("@action", actionId), ("@actor", actorId),
      ("@title", values.Title), ("@body", values.Body), ("@pinned", values.IsPinned));
    await cmd.ExecuteNonQueryAsync(ct);

    var noteId = checked((ulong)cmd.LastInsertedId);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.note.create", new { noteId = IdText(noteId), isPinned = values.IsPinned }, ct);
    return await ReadNoteByIdAsync(c, t, orgId, actionId, noteId, ct);
  }, ct);

  public Task<ActionNoteDto> UpdateNoteAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong noteId, ActionNoteWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_notes", orgId, actionId, noteId, values.Revision!.Value,
      "ACTION_NOTE_NOT_FOUND", "Die Notiz wurde nicht gefunden.",
      "ACTION_NOTE_CONFLICT", "Die Notiz wurde zwischenzeitlich geändert.", ct);
    await using var cmd = Command(c, t, """
      UPDATE action_notes SET title = @title, body = @body, is_pinned = @pinned, revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """,
      ("@org", orgId), ("@action", actionId), ("@id", noteId),
      ("@title", values.Title), ("@body", values.Body), ("@pinned", values.IsPinned));
    await cmd.ExecuteNonQueryAsync(ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.note.edit", new { noteId = IdText(noteId) }, ct);
    return await ReadNoteByIdAsync(c, t, orgId, actionId, noteId, ct);
  }, ct);

  public Task ArchiveNoteAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong noteId, uint revision, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await LockChildRevisionAsync(c, t, "action_notes", orgId, actionId, noteId, revision,
      "ACTION_NOTE_NOT_FOUND", "Die Notiz wurde nicht gefunden.",
      "ACTION_NOTE_CONFLICT", "Die Notiz wurde zwischenzeitlich geändert.", ct);
    await using var cmd = Command(c, t, """
      UPDATE action_notes SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", noteId));
    await cmd.ExecuteNonQueryAsync(ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.note.archive", new { noteId = IdText(noteId) }, ct);
    return true;
  }, ct);

  // --------------------------------------------------
  // Attachments (validated binary in DB, max 5 MB, or external links)
  // --------------------------------------------------

  private static async Task EnsureAttachmentScopeAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong? blockId, CancellationToken ct
  )
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    if (blockId is null) return;
    await using var cmd = Command(c, t, """
      SELECT 1 FROM action_planner_blocks
      WHERE organization_id = @org AND action_id = @action AND id = @block AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@block", blockId.Value));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
  }

  public Task<List<ActionAttachmentMetaDto>> GetAttachmentsAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong? blockId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureAttachmentScopeAsync(c, t, orgId, actionId, blockId, ct);
    return await ReadAttachmentsMetaAsync(c, t, orgId, actionId, ct, blockId);
  }, ct);

  public Task<ActionAttachmentMetaDto> CreateAttachmentAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionAttachmentUploadValues values, CancellationToken ct = default, ulong? blockId = null
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureAttachmentScopeAsync(c, t, orgId, actionId, blockId, ct);
    await EnsureAttachmentLimitAsync(c, t, orgId, actionId, ct);

    await using var cmd = Command(c, t, """
      INSERT INTO action_attachments (
        organization_id, action_id, planner_block_id, uploaded_by_user_id, kind, file_name, content_type, byte_size, sha256_hex, content, revision
      ) VALUES (
        @org, @action, @block, @actor, 'file', @fileName, @contentType, @byteSize, @sha256, @content, 1
      );
      """,
      ("@org", orgId), ("@action", actionId), ("@actor", actorId), ("@block", (object?)blockId ?? DBNull.Value),
      ("@fileName", values.FileName), ("@contentType", values.ContentType),
      ("@byteSize", (uint)values.Content.Length), ("@sha256", values.Sha256Hex),
      ("@content", values.Content));
    await cmd.ExecuteNonQueryAsync(ct);

    var attachmentId = checked((ulong)cmd.LastInsertedId);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.attachment.upload",
      new { attachmentId = IdText(attachmentId), fileName = values.FileName, contentType = values.ContentType, byteSize = values.Content.Length }, ct);
    return await ReadAttachmentMetaByIdAsync(c, t, orgId, actionId, attachmentId, ct, blockId);
  }, ct);

  public Task<ActionAttachmentMetaDto> CreateLinkAttachmentAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionAttachmentLinkCreateValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await EnsureAttachmentLimitAsync(c, t, orgId, actionId, ct);

    await using var cmd = Command(c, t, """
      INSERT INTO action_attachments (
        organization_id, action_id, uploaded_by_user_id, kind, file_name, content_type, byte_size, sha256_hex, external_url, thumbnail_url, content, revision
      ) VALUES (
        @org, @action, @actor, 'link', @fileName, 'text/uri-list', NULL, NULL, @externalUrl, @thumbnailUrl, NULL, 1
      );
      """,
      ("@org", orgId), ("@action", actionId), ("@actor", actorId),
      ("@fileName", values.Name),
      ("@externalUrl", values.Url),
      ("@thumbnailUrl", values.ThumbnailUrl is null ? (object)DBNull.Value : values.ThumbnailUrl));
    await cmd.ExecuteNonQueryAsync(ct);

    var attachmentId = checked((ulong)cmd.LastInsertedId);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.attachment.link",
      new { attachmentId = IdText(attachmentId), fileName = values.Name, externalUrl = values.Url }, ct);
    return await ReadAttachmentMetaByIdAsync(c, t, orgId, actionId, attachmentId, ct);
  }, ct);

  private static async Task EnsureAttachmentLimitAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var countCmd = Command(c, t, """
      SELECT COUNT(*) FROM action_attachments
      WHERE organization_id = @org AND action_id = @action AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId));
    if (Convert.ToInt32(await countCmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) >= 50)
      throw new AppException(400, "ATTACHMENT_LIMIT_REACHED", "Maximal 50 Anhänge pro Aktion sind erlaubt.");
  }

  public Task<ActionAttachmentDownloadDto> DownloadAttachmentAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong attachmentId, CancellationToken ct = default, ulong? blockId = null
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureAttachmentScopeAsync(c, t, orgId, actionId, blockId, ct);
    await using var cmd = Command(c, t, """
      SELECT kind, file_name, content_type, content FROM action_attachments
      WHERE organization_id = @org AND action_id = @action AND id = @id AND planner_block_id <=> @block AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", attachmentId), ("@block", (object?)blockId ?? DBNull.Value));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ACTION_ATTACHMENT_NOT_FOUND", "Der Anhang wurde nicht gefunden.");
    var kind = reader.GetString(0);
    if (kind != "file" || reader.IsDBNull(3))
      throw new AppException(404, "ACTION_ATTACHMENT_NOT_DOWNLOADABLE", "Dieser Anhang ist ein externer Link und kann nicht heruntergeladen werden.");
    var fileName = reader.GetString(1);
    var contentType = reader.GetString(2);
    var content = (byte[])reader.GetValue(3);
    return new ActionAttachmentDownloadDto(fileName, contentType, content);
  }, ct);

  public Task ArchiveAttachmentAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong attachmentId, uint revision, CancellationToken ct = default, ulong? blockId = null
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureAttachmentScopeAsync(c, t, orgId, actionId, blockId, ct);
    await ReadAttachmentMetaByIdAsync(c, t, orgId, actionId, attachmentId, ct, blockId);
    await LockChildRevisionAsync(c, t, "action_attachments", orgId, actionId, attachmentId, revision,
      "ACTION_ATTACHMENT_NOT_FOUND", "Der Anhang wurde nicht gefunden.",
      "ACTION_ATTACHMENT_CONFLICT", "Der Anhang wurde zwischenzeitlich geändert.", ct);
    await using var cmd = Command(c, t, """
      UPDATE action_attachments SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND planner_block_id <=> @block AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", attachmentId), ("@block", (object?)blockId ?? DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.attachment.delete", new { attachmentId = IdText(attachmentId) }, ct);
    return true;
  }, ct);

  // --------------------------------------------------
  // Material items (link action <-> material_id OR group_id)
  // --------------------------------------------------

  public Task<ActionMaterialItemDto> CreateMaterialItemAsync(
    ulong actorId, ulong orgId, ulong actionId, ActionMaterialItemWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await EnsureMaterialOrGroupExistsAsync(c, t, orgId, values.MaterialId, values.GroupId, requireActive: true, ct);

    var position = values.Position ?? await NextPositionAsync(c, t, "action_material_items", orgId, actionId, ct);
    await using var cmd = Command(c, t, """
      INSERT INTO action_material_items (
        organization_id, action_id, material_id, group_id, quantity, note, position, revision
      ) VALUES (
        @org, @action, @materialId, @groupId, @quantity, @note, @position, 1
      );
      """,
      ("@org", orgId), ("@action", actionId),
      ("@materialId", values.MaterialId.HasValue ? (object)values.MaterialId.Value : DBNull.Value),
      ("@groupId", values.GroupId.HasValue ? (object)values.GroupId.Value : DBNull.Value),
      ("@quantity", values.Quantity), ("@note", values.Note), ("@position", position));
    await cmd.ExecuteNonQueryAsync(ct);

    var itemId = checked((ulong)cmd.LastInsertedId);
    var actionSummary = await MaterialBookingLog.ReadActionSummaryAsync(c, t, orgId, actionId, ct);
    await MaterialBookingLog.WriteActionItemInfoAsync(
      c, t, orgId, values.MaterialId, values.GroupId, actorId, actionId,
      actionSummary.Title, actionSummary.DateRange, values.Quantity, added: true, ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.material.create",
      new { itemId = IdText(itemId), materialId = values.MaterialId, groupId = values.GroupId, quantity = values.Quantity }, ct);
    return await ReadMaterialItemByIdAsync(c, t, orgId, actionId, itemId, ct);
  }, ct);

  public Task<ActionMaterialItemDto> UpdateMaterialItemAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong itemId, ActionMaterialItemWriteValues values, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    uint? existingMaterialId = null;
    uint? existingGroupId = null;
    uint existingQuantity = 0;
    await using (var check = Command(c, t, """
      SELECT material_id, group_id, quantity, revision FROM action_material_items
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@id", itemId)))
    await using (var reader = await check.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "ACTION_MATERIAL_NOT_FOUND", "Der Materialeintrag wurde nicht gefunden.");
      if (reader.GetUInt32(3) != values.Revision!.Value)
        throw new AppException(409, "ACTION_MATERIAL_CONFLICT", "Der Materialeintrag wurde zwischenzeitlich geändert.");
      existingMaterialId = reader.IsDBNull(0) ? null : reader.GetUInt32(0);
      existingGroupId = reader.IsDBNull(1) ? null : reader.GetUInt32(1);
      existingQuantity = reader.GetUInt32(2);
    }

    var targetChanged = existingMaterialId != values.MaterialId || existingGroupId != values.GroupId;
    await EnsureMaterialOrGroupExistsAsync(c, t, orgId, values.MaterialId, values.GroupId, requireActive: targetChanged, ct);

    await using var cmd = Command(c, t, """
      UPDATE action_material_items SET
        material_id = @materialId,
        group_id = @groupId,
        quantity = @quantity,
        note = @note,
        position = COALESCE(@position, position),
        revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """,
      ("@org", orgId), ("@action", actionId), ("@id", itemId),
      ("@materialId", values.MaterialId.HasValue ? (object)values.MaterialId.Value : DBNull.Value),
      ("@groupId", values.GroupId.HasValue ? (object)values.GroupId.Value : DBNull.Value),
      ("@quantity", values.Quantity), ("@note", values.Note),
      ("@position", values.Position.HasValue ? (object)values.Position.Value : DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);

    if (targetChanged)
    {
      var actionSummary = await MaterialBookingLog.ReadActionSummaryAsync(c, t, orgId, actionId, ct);
      await MaterialBookingLog.WriteActionItemInfoAsync(
        c, t, orgId, existingMaterialId, existingGroupId, actorId, actionId,
        actionSummary.Title, actionSummary.DateRange, existingQuantity, added: false, ct);
      await MaterialBookingLog.WriteActionItemInfoAsync(
        c, t, orgId, values.MaterialId, values.GroupId, actorId, actionId,
        actionSummary.Title, actionSummary.DateRange, values.Quantity, added: true, ct);
    }

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.material.edit",
      new { itemId = IdText(itemId), materialId = values.MaterialId, groupId = values.GroupId, quantity = values.Quantity }, ct);
    return await ReadMaterialItemByIdAsync(c, t, orgId, actionId, itemId, ct);
  }, ct);

  public Task ArchiveMaterialItemAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong itemId, uint revision, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    uint? existingMaterialId = null;
    uint? existingGroupId = null;
    uint existingQuantity = 0;
    await using (var check = Command(c, t, """
      SELECT material_id, group_id, quantity, revision FROM action_material_items
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@id", itemId)))
    await using (var reader = await check.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "ACTION_MATERIAL_NOT_FOUND", "Der Materialeintrag wurde nicht gefunden.");
      if (reader.GetUInt32(3) != revision)
        throw new AppException(409, "ACTION_MATERIAL_CONFLICT", "Der Materialeintrag wurde zwischenzeitlich geändert.");
      existingMaterialId = reader.IsDBNull(0) ? null : reader.GetUInt32(0);
      existingGroupId = reader.IsDBNull(1) ? null : reader.GetUInt32(1);
      existingQuantity = reader.GetUInt32(2);
    }

    await using var cmd = Command(c, t, """
      UPDATE action_material_items SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", itemId));
    await cmd.ExecuteNonQueryAsync(ct);

    var actionSummary = await MaterialBookingLog.ReadActionSummaryAsync(c, t, orgId, actionId, ct);
    await MaterialBookingLog.WriteActionItemInfoAsync(
      c, t, orgId, existingMaterialId, existingGroupId, actorId, actionId,
      actionSummary.Title, actionSummary.DateRange, existingQuantity, added: false, ct);

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.material.archive", new { itemId = IdText(itemId) }, ct);
    return true;
  }, ct);

  // --------------------------------------------------
  // Internal helpers
  // --------------------------------------------------

  // Ersteller sowie Organisations- und Plattformadministratoren.
  // Mitgliedschaft oder temporären Zugriff prüft bereits ExecuteAuthorizedAsync.
  private static async Task<bool> CanArchiveAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT
        EXISTS (
          SELECT 1 FROM actions
          WHERE organization_id = @org AND id = @action AND created_by_user_id = @actor
        )
        OR EXISTS (
          SELECT 1 FROM organization_member_roles mr
          JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
          WHERE mr.organization_id = @org AND mr.user_id = @actor
            AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
        )
        OR EXISTS (
          SELECT 1 FROM user_platform_roles pr
          JOIN platform_roles r ON r.id = pr.role_id
          WHERE pr.user_id = @actor AND r.role_key = 'PlatformAdmin' AND r.is_system = 1
        );
      """, ("@org", orgId), ("@action", actionId), ("@actor", actorId));
    return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) == 1;
  }

  // Personen und Teilnehmendenliste verwaltet nur die AK-Leitung. Hat sie kein aktives
  // Mitglied (mehr), springen Administratoren ein, damit die Aktion nicht verwaist.
  internal static async Task<bool> CanManagePeopleAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var leadIds = new HashSet<ulong>();
    await using (var cmd = Command(c, t, """
      SELECT wm.user_id
      FROM action_workgroup_members wm
      JOIN action_workgroups w ON w.organization_id = wm.organization_id
        AND w.action_id = wm.action_id AND w.id = wm.workgroup_id
        AND w.kind = 'lead' AND w.archived_at IS NULL
      JOIN organization_members m ON m.organization_id = wm.organization_id
        AND m.user_id = wm.user_id AND m.status = 'active'
      JOIN users u ON u.id = wm.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE wm.organization_id = @org AND wm.action_id = @action;
      """, ("@org", orgId), ("@action", actionId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) leadIds.Add(reader.GetUInt64(0));
    }
    return leadIds.Count > 0
      ? leadIds.Contains(actorId)
      : await IsAdministratorAsync(c, t, actorId, orgId, ct);
  }

  private static async Task<bool> IsAdministratorAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT
        EXISTS (
          SELECT 1 FROM organization_member_roles mr
          JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
          WHERE mr.organization_id = @org AND mr.user_id = @actor
            AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
        )
        OR EXISTS (
          SELECT 1 FROM user_platform_roles pr
          JOIN platform_roles r ON r.id = pr.role_id
          WHERE pr.user_id = @actor AND r.role_key = 'PlatformAdmin' AND r.is_system = 1
        );
      """, ("@org", orgId), ("@actor", actorId));
    return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) == 1;
  }

  private static async Task RequirePeopleManagerAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    if (!await CanManagePeopleAsync(c, t, actorId, orgId, actionId, ct))
      throw new AppException(403, "ACTION_LEAD_REQUIRED", "Nur die AK-Leitung darf Arbeitskreise und Personen dieser Aktion verwalten.");
  }

  private static async Task RequireTaskDeleteAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, ulong taskId, CancellationToken ct
  )
  {
    bool isCreator, isInWorkgroup;
    await using (var cmd = Command(c, t, """
      SELECT COALESCE(tk.created_by_user_id = @actor, 0),
        EXISTS (
          SELECT 1 FROM action_workgroup_members wm
          JOIN action_workgroups w ON w.organization_id = wm.organization_id
            AND w.action_id = wm.action_id AND w.id = wm.workgroup_id AND w.archived_at IS NULL
          WHERE wm.organization_id = tk.organization_id AND wm.action_id = tk.action_id
            AND wm.workgroup_id = tk.workgroup_id AND wm.user_id = @actor
        )
      FROM action_tasks tk
      WHERE tk.organization_id = @org AND tk.action_id = @action AND tk.id = @id;
      """, ("@org", orgId), ("@action", actionId), ("@id", taskId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      await reader.ReadAsync(ct);
      isCreator = Convert.ToBoolean(reader.GetValue(0), CultureInfo.InvariantCulture);
      isInWorkgroup = Convert.ToBoolean(reader.GetValue(1), CultureInfo.InvariantCulture);
    }
    var managesAction = await CanManagePeopleAsync(c, t, actorId, orgId, actionId, ct);
    if (!ActionTaskRules.CanDelete(isCreator, isInWorkgroup, managesAction))
      throw new AppException(403, "ACTION_TASK_DELETE_FORBIDDEN",
        "Diese Aufgabe können nur der zuständige AK, die AK-Leitung oder die Person löschen, die sie angelegt hat.");
  }

  private static async Task ValidateTaskWorkgroupAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong workgroupId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM action_workgroups
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(400, "INVALID_TASK_WORKGROUP", "Der ausgewählte Arbeitskreis gehört nicht zu dieser Aktion.");
  }

  private static async Task<ulong> InsertWorkgroupAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ActionWorkgroupWriteValues values, uint position, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO action_workgroups (organization_id, action_id, name, icon, kind, responsibility, is_protected, position, revision)
      VALUES (@org, @action, @name, @icon, @kind, @responsibility, @protected, @position, 1);
      """,
      ("@org", orgId), ("@action", actionId), ("@name", values.Name),
      ("@icon", values.Icon), ("@kind", values.Kind),
      ("@responsibility", (object?)values.ResolveResponsibility(values.Kind, null, null) ?? DBNull.Value),
      ("@protected", values.Kind == "other"), ("@position", position));
    await cmd.ExecuteNonQueryAsync(ct);
    return checked((ulong)cmd.LastInsertedId);
  }

  private static async Task CreateLeadWorkgroupAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong creatorId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO action_workgroups (organization_id, action_id, name, icon, kind, is_protected, position, revision)
      VALUES (@org, @action, 'AK Leitung', 'shield', 'lead', 1, 0, 1);
      """, ("@org", orgId), ("@action", actionId));
    await cmd.ExecuteNonQueryAsync(ct);
    // Mit temporärem Zugriff bleibt die AK-Leitung leer, bis die Organisation sie besetzt.
    if (await OrganizationAccess.IsMemberAsync(c, t, creatorId, orgId, ct))
      await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, checked((ulong)cmd.LastInsertedId), [creatorId], ct);
  }

  // Neu hinzugefügte Personen müssen aktiv sein. Inzwischen deaktivierte dürfen stehen bleiben,
  // sonst ließe sich der Arbeitskreis nicht mehr ändern. Die AK-Leitung braucht immer ein aktives Mitglied.
  private static async Task ValidateMemberChangeAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ActionWorkgroupDto current,
    IReadOnlyList<ulong> nextMemberIds, CancellationToken ct
  )
  {
    var added = nextMemberIds.Where(id => !current.MemberIds.Contains(IdText(id), StringComparer.Ordinal)).ToList();
    await ValidateOrgMembersExistAsync(c, t, orgId, added, ct);
    if (current.Kind != "lead" || added.Count > 0) return;

    var active = await ReadOrganizationMembersAsync(c, t, orgId, true, ct);
    if (!active.Any(m => nextMemberIds.Contains(ulong.Parse(m.Id, CultureInfo.InvariantCulture))))
      throw new AppException(409, "ACTION_LEAD_REQUIRES_MEMBER", "Die AK-Leitung braucht mindestens eine Person. Füge zuerst eine weitere Person zur AK-Leitung hinzu.");
  }

  // Ohne AK-Leitung bleiben Zahlen, Label und Teilnehmendenliste unverändert. Der Client schickt
  // seinen gekürzten Stand mit zurück; jede echte Änderung daran wird abgelehnt.
  private static async Task<ActionWriteValues> KeepStoredParticipantsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ActionWriteValues values, CancellationToken ct
  )
  {
    uint? participantsCount, helpersCount;
    string label;
    List<ActionParticipantMemberDto> members;
    await using (var cmd = Command(c, t, """
      SELECT participants_count, helpers_count, participants_label, participants_json
      FROM actions WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", actionId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
      participantsCount = reader.IsDBNull(0) ? null : reader.GetUInt32(0);
      helpersCount = reader.IsDBNull(1) ? null : reader.GetUInt32(1);
      label = reader.GetString(2);
      members = ReadParticipantMembers(reader.IsDBNull(3) ? null : reader.GetString(3));
    }

    if (values.ParticipantsCount != participantsCount
      || values.HelpersCount != helpersCount
      || values.ParticipantsLabel != label
      || !values.ParticipantMembers.SequenceEqual(RedactParticipantMembers(members)))
      throw new AppException(403, "ACTION_LEAD_REQUIRED", "Nur die AK-Leitung darf die Teilnehmendenliste ändern.");

    return values with { ParticipantMembers = members };
  }

  // Ausschnitt für alle außerhalb der AK-Leitung: nur die Namen.
  private static List<ActionParticipantMemberDto> RedactParticipantMembers(IEnumerable<ActionParticipantMemberDto> members) =>
    members.Select(m => new ActionParticipantMemberDto(null, m.Name, "")).ToList();

  // Stand vor dem Speichern, damit das Protokoll festhält, was sich geändert hat.
  private sealed record ActionAuditState(
    DateOnly StartDate, DateOnly EndDate, string LocationName, string LocationAddress, IReadOnlyList<ulong> ParticipantIds
  );

  private static async Task<ActionAuditState> ReadAuditStateAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT start_date, end_date, COALESCE(location_name, ''), COALESCE(location_address, ''), participants_json
      FROM actions WHERE organization_id = @org AND id = @id;
      """, ("@org", orgId), ("@id", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
    return new ActionAuditState(
      DateOnly.FromDateTime(reader.GetDateTime(0)), DateOnly.FromDateTime(reader.GetDateTime(1)),
      reader.GetString(2), reader.GetString(3),
      ReadParticipantMembers(reader.IsDBNull(4) ? null : reader.GetString(4))
        .Select(m => ulong.TryParse(m.UserId, out var id) ? id : 0).Where(id => id != 0).ToList());
  }

  private static string[] IdTexts(IEnumerable<ulong> ids) => ids.Distinct().Select(IdText).ToArray();

  private static string[] AddedMembers(ActionWorkgroupDto current, IReadOnlyList<ulong>? memberIds) =>
    (memberIds ?? []).Select(IdText).Except(current.MemberIds, StringComparer.Ordinal).ToArray();

  private static string? AssigneeText(ulong? userId) => userId.HasValue ? IdText(userId.Value) : null;

  private static async Task LockActionRevisionAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, uint revision, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT revision FROM actions
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", actionId));
    var current = await cmd.ExecuteScalarAsync(ct);
    if (current is null || current is DBNull)
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
    if (Convert.ToUInt32(current, CultureInfo.InvariantCulture) != revision)
      throw new AppException(409, "ACTION_REVISION_CONFLICT", "Die Aktion wurde zwischenzeitlich geändert. Bitte lade sie erneut.");
  }

  private static async Task LockChildRevisionAsync(
    MySqlConnection c, MySqlTransaction t, string tableName, ulong orgId, ulong actionId, ulong id, uint revision,
    string notFoundCode, string notFoundMessage, string conflictCode, string conflictMessage, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, $"""
      SELECT revision FROM {tableName}
      WHERE organization_id = @org AND action_id = @action AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@id", id));
    var current = await cmd.ExecuteScalarAsync(ct);
    if (current is null || current is DBNull)
      throw new AppException(404, notFoundCode, notFoundMessage);
    if (Convert.ToUInt32(current, CultureInfo.InvariantCulture) != revision)
      throw new AppException(409, conflictCode, conflictMessage);
  }

  private static async Task<uint> NextPositionAsync(
    MySqlConnection c, MySqlTransaction t, string tableName, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, $"""
      SELECT COALESCE(MAX(position) + 1, 0) FROM {tableName}
      WHERE organization_id = @org AND action_id = @action AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId));
    return Convert.ToUInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }

  private static async Task ReplaceWorkgroupMembersAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong workgroupId,
    IReadOnlyList<ulong> memberIds, CancellationToken ct
  )
  {
    await using (var del = Command(c, t, """
      DELETE FROM action_workgroup_members
      WHERE organization_id = @org AND action_id = @action AND workgroup_id = @wg;
      """, ("@org", orgId), ("@action", actionId), ("@wg", workgroupId)))
      await del.ExecuteNonQueryAsync(ct);

    foreach (var userId in memberIds.Distinct())
    {
      await using var ins = Command(c, t, """
        INSERT INTO action_workgroup_members (organization_id, action_id, workgroup_id, user_id)
        VALUES (@org, @action, @wg, @user);
        """, ("@org", orgId), ("@action", actionId), ("@wg", workgroupId), ("@user", userId));
      await ins.ExecuteNonQueryAsync(ct);
    }
    await ClearJoinRequestsAsync(c, t, orgId, actionId, memberIds, ct);
  }

  private static async Task EnsureMaterialOrGroupExistsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, uint? materialId, uint? groupId,
    bool requireActive, CancellationToken ct
  )
  {
    if (materialId.HasValue)
    {
      var sql = requireActive
        ? "SELECT 1 FROM materials WHERE organization_id = @org AND id = @id AND archived_at IS NULL LIMIT 1;"
        : "SELECT 1 FROM materials WHERE organization_id = @org AND id = @id LIMIT 1;";
      await using var cmd = Command(c, t, sql, ("@org", orgId), ("@id", materialId.Value));
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(400, "INVALID_ACTION_MATERIAL", "Das ausgewählte Material existiert in dieser Organisation nicht oder wurde archiviert.");
    }
    else if (groupId.HasValue)
    {
      var sql = requireActive
        ? "SELECT 1 FROM material_groups WHERE organization_id = @org AND id = @id AND archived_at IS NULL LIMIT 1;"
        : "SELECT 1 FROM material_groups WHERE organization_id = @org AND id = @id LIMIT 1;";
      await using var cmd = Command(c, t, sql, ("@org", orgId), ("@id", groupId.Value));
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(400, "INVALID_ACTION_MATERIAL", "Die ausgewählte Materialgruppe existiert in dieser Organisation nicht oder wurde archiviert.");
    }
  }

  private static async Task<ActionDetailDto> ReadDetailAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);

    string title, startDate, endDate, scope, icon, color, locationName, locationAddress, participantsLabel, createdAt, updatedAt;
    List<ActionStickerDto> stickers;
    List<ActionParticipantMemberDto> participantMembers;
    double? locationLat, locationLon;
    uint? participantsCount, helpersCount;
    uint revision;
    ulong? createdByUserId;
    ActionModules modules;

    await using (var cmd = Command(c, t, """
      SELECT
        title, start_date, end_date, scope, icon, color, stickers_json,
        location_name, location_address, location_lat, location_lon,
        participants_count, helpers_count, participants_label, participants_json,
        revision, created_at, updated_at, created_by_user_id,
        module_planner, module_shopping, module_material
      FROM actions
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", actionId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
      title = reader.GetString(0);
      startDate = FormatDate(ReadDateOnly(reader, 1));
      endDate = FormatDate(ReadDateOnly(reader, 2));
      scope = reader.GetString(3);
      icon = reader.GetString(4);
      color = reader.GetString(5);
      stickers = ReadStickers(reader.IsDBNull(6) ? null : reader.GetString(6));
      locationName = reader.GetString(7);
      locationAddress = reader.GetString(8);
      locationLat = reader.IsDBNull(9) ? null : Convert.ToDouble(reader.GetDecimal(9), CultureInfo.InvariantCulture);
      locationLon = reader.IsDBNull(10) ? null : Convert.ToDouble(reader.GetDecimal(10), CultureInfo.InvariantCulture);
      participantsCount = reader.IsDBNull(11) ? null : reader.GetUInt32(11);
      helpersCount = reader.IsDBNull(12) ? null : reader.GetUInt32(12);
      participantsLabel = reader.GetString(13);
      participantMembers = ReadParticipantMembers(reader.IsDBNull(14) ? null : reader.GetString(14));
      revision = reader.GetUInt32(15);
      createdAt = FormatWallClock(reader.GetDateTime(16));
      updatedAt = FormatWallClock(reader.GetDateTime(17));
      createdByUserId = reader.IsDBNull(18) ? null : reader.GetUInt64(18);
      modules = ReadModules(reader, 19);
    }

    var workgroups = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    var tasks = await ReadTasksAsync(c, t, orgId, actionId, ct);
    var notes = await ReadNotesAsync(c, t, orgId, actionId, ct);
    var attachments = await ReadAttachmentsMetaAsync(c, t, orgId, actionId, ct);
    var materialItems = await ReadMaterialItemsAsync(c, t, orgId, actionId, ct);
    var canManagePeople = await CanManagePeopleAsync(c, t, actorId, orgId, actionId, ct);
    var orgMembers = await ReadOrganizationMembersAsync(c, t, orgId, canManagePeople, ct);

    var canArchive = await CanArchiveAsync(c, t, actorId, orgId, actionId, ct);
    var actorText = IdText(actorId);
    var inWorkgroup = workgroups.Any(w => w.MemberIds.Contains(actorText, StringComparer.Ordinal));
    var isAssigned = IsActorAssigned(actorId, createdByUserId, participantMembers, inWorkgroup);

    // Feste Gruppen (AK-Leitung, Nicht zugeteilt) gelten nicht als Inhalt.
    var hasContent = workgroups.Any(w => w.Kind == "custom") || tasks.Count > 0 || notes.Count > 0 || attachments.Count > 0 || materialItems.Count > 0;

    var isReady = (await LoadReadyActionIdsAsync(c, t, actorId, orgId, actionId, ct)).Contains(actionId);

    return new ActionDetailDto(
      actionText, orgText, title, startDate, endDate, scope, icon, color, stickers,
      locationName, locationAddress, locationLat, locationLon,
      participantsCount, helpersCount, participantsLabel,
      canManagePeople ? participantMembers : RedactParticipantMembers(participantMembers),
      hasContent, revision, createdAt, updatedAt, modules.ToKeys(),
      workgroups, tasks, notes, attachments, materialItems, orgMembers, canArchive, canManagePeople, isAssigned,
      createdByUserId.HasValue ? IdText(createdByUserId.Value) : null, isReady,
      JoinRequestUserIds: canManagePeople ? await ReadJoinRequestUserIdsAsync(c, t, orgId, actionId, ct) : []
    );
  }

  private static async Task<List<ActionWorkgroupDto>> ReadWorkgroupsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    var memberMap = new Dictionary<ulong, List<string>>();

    await using (var cmd = Command(c, t, """
      SELECT workgroup_id, user_id FROM action_workgroup_members
      WHERE organization_id = @org AND action_id = @action
      ORDER BY workgroup_id, id;
      """, ("@org", orgId), ("@action", actionId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var wgId = reader.GetUInt64(0);
        if (!memberMap.TryGetValue(wgId, out var list))
        {
          list = [];
          memberMap[wgId] = list;
        }
        list.Add(IdText(reader.GetUInt64(1)));
      }
    }

    var listResult = new List<ActionWorkgroupDto>();
    await using (var cmd = Command(c, t, """
      SELECT id, name, icon, kind, is_protected, position, revision, created_at, updated_at, responsibility
      FROM action_workgroups
      WHERE organization_id = @org AND action_id = @action AND archived_at IS NULL
      ORDER BY kind = 'lead' DESC, position ASC, id ASC;
      """, ("@org", orgId), ("@action", actionId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var id = reader.GetUInt64(0);
        listResult.Add(new ActionWorkgroupDto(
          IdText(id), orgText, actionText, reader.GetString(1), reader.GetString(2), reader.GetString(3),
          reader.IsDBNull(9) ? null : reader.GetString(9), reader.GetBoolean(4), reader.GetUInt32(5), reader.GetUInt32(6),
          memberMap.TryGetValue(id, out var members) ? members : [],
          FormatWallClock(reader.GetDateTime(7)), FormatWallClock(reader.GetDateTime(8))
        ));
      }
    }
    return listResult;
  }

  private static async Task<ActionWorkgroupDto> ReadWorkgroupByIdAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong workgroupId, CancellationToken ct
  )
  {
    var all = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    return all.FirstOrDefault(w => w.Id == IdText(workgroupId))
      ?? throw new AppException(404, "ACTION_WORKGROUP_NOT_FOUND", "Der Arbeitskreis wurde nicht gefunden.");
  }

  private static async Task<List<ActionTaskDto>> ReadTasksAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    var result = new List<ActionTaskDto>();
    await using var cmd = Command(c, t, """
      SELECT
        tk.id, tk.title, tk.is_done, tk.due_date, tk.assigned_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname),
        tk.position, tk.revision, tk.created_at, tk.updated_at, w.id
      FROM action_tasks tk
      LEFT JOIN users u ON u.id = tk.assigned_user_id
      LEFT JOIN action_workgroups w ON w.id = tk.workgroup_id AND w.archived_at IS NULL
      WHERE tk.organization_id = @org AND tk.action_id = @action AND tk.archived_at IS NULL
      ORDER BY tk.position ASC, tk.id ASC;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var assignedId = reader.IsDBNull(4) ? null : IdText(reader.GetUInt64(4));
      var assignedName = reader.IsDBNull(5) ? null : reader.GetString(5).Trim();
      result.Add(new ActionTaskDto(
        IdText(reader.GetUInt64(0)), orgText, actionText, reader.GetString(1), reader.GetBoolean(2),
        reader.IsDBNull(3) ? null : FormatDate(ReadDateOnly(reader, 3)),
        assignedId, string.IsNullOrEmpty(assignedName) ? null : assignedName,
        reader.IsDBNull(10) ? null : IdText(reader.GetUInt64(10)),
        reader.GetUInt32(6), reader.GetUInt32(7),
        FormatWallClock(reader.GetDateTime(8)), FormatWallClock(reader.GetDateTime(9))
      ));
    }
    return result;
  }

  private static async Task<ActionTaskDto> ReadTaskByIdAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong taskId, CancellationToken ct
  )
  {
    var all = await ReadTasksAsync(c, t, orgId, actionId, ct);
    return all.FirstOrDefault(tk => tk.Id == IdText(taskId))
      ?? throw new AppException(404, "ACTION_TASK_NOT_FOUND", "Die Aufgabe wurde nicht gefunden.");
  }

  private static async Task<List<ActionNoteDto>> ReadNotesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    var result = new List<ActionNoteDto>();
    await using var cmd = Command(c, t, """
      SELECT
        n.id, n.author_user_id, CONCAT_WS(' ', u.firstname, u.lastname),
        n.title, n.body, n.is_pinned, n.revision, n.created_at, n.updated_at
      FROM action_notes n
      LEFT JOIN users u ON u.id = n.author_user_id
      WHERE n.organization_id = @org AND n.action_id = @action AND n.archived_at IS NULL
      ORDER BY n.is_pinned DESC, n.id DESC;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var authorId = reader.IsDBNull(1) ? null : IdText(reader.GetUInt64(1));
      var authorName = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
      result.Add(new ActionNoteDto(
        IdText(reader.GetUInt64(0)), orgText, actionText,
        authorId, authorName.Length == 0 ? "Unbekannt" : authorName,
        reader.GetString(3), reader.GetString(4), reader.GetBoolean(5),
        reader.GetUInt32(6), FormatWallClock(reader.GetDateTime(7)), FormatWallClock(reader.GetDateTime(8))
      ));
    }
    return result;
  }

  private static async Task<ActionNoteDto> ReadNoteByIdAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong noteId, CancellationToken ct
  )
  {
    var all = await ReadNotesAsync(c, t, orgId, actionId, ct);
    return all.FirstOrDefault(n => n.Id == IdText(noteId))
      ?? throw new AppException(404, "ACTION_NOTE_NOT_FOUND", "Die Notiz wurde nicht gefunden.");
  }

  private static async Task<List<ActionAttachmentMetaDto>> ReadAttachmentsMetaAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct, ulong? blockId = null
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    var result = new List<ActionAttachmentMetaDto>();
    await using var cmd = Command(c, t, """
      SELECT
        a.id, a.uploaded_by_user_id, CONCAT_WS(' ', u.firstname, u.lastname),
        a.file_name, a.content_type, a.byte_size, a.sha256_hex, a.revision, a.created_at,
        a.kind, a.external_url, a.thumbnail_url
      FROM action_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by_user_id
      WHERE a.organization_id = @org AND a.action_id = @action AND a.planner_block_id <=> @block AND a.archived_at IS NULL
      ORDER BY a.id DESC;
      """, ("@org", orgId), ("@action", actionId), ("@block", (object?)blockId ?? DBNull.Value));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var uploaderId = reader.IsDBNull(1) ? null : IdText(reader.GetUInt64(1));
      var uploaderName = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
      result.Add(new ActionAttachmentMetaDto(
        IdText(reader.GetUInt64(0)), orgText, actionText,
        uploaderId, uploaderName.Length == 0 ? "Unbekannt" : uploaderName,
        reader.GetString(3), reader.GetString(4),
        reader.IsDBNull(5) ? null : reader.GetUInt32(5),
        reader.IsDBNull(6) ? null : reader.GetString(6),
        reader.GetUInt32(7), FormatWallClock(reader.GetDateTime(8)),
        reader.GetString(9),
        reader.IsDBNull(10) ? null : reader.GetString(10),
        reader.IsDBNull(11) ? null : reader.GetString(11)
      ));
    }
    return result;
  }

  private static async Task<ActionAttachmentMetaDto> ReadAttachmentMetaByIdAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong attachmentId, CancellationToken ct, ulong? blockId = null
  )
  {
    var all = await ReadAttachmentsMetaAsync(c, t, orgId, actionId, ct, blockId);
    return all.FirstOrDefault(a => a.Id == IdText(attachmentId))
      ?? throw new AppException(404, "ACTION_ATTACHMENT_NOT_FOUND", "Der Anhang wurde nicht gefunden.");
  }

  private static async Task<List<ActionMaterialItemDto>> ReadMaterialItemsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    var result = new List<ActionMaterialItemDto>();
    await using var cmd = Command(c, t, """
      SELECT
        i.id, i.material_id, i.group_id,
        COALESCE(m.name, g.name, 'Unbekannt') AS item_name,
        COALESCE(m.category, g.category, 'sonstiges') AS item_category,
        CASE WHEN i.material_id IS NOT NULL THEN m.archived_at IS NOT NULL ELSE g.archived_at IS NOT NULL END AS is_archived,
        i.quantity, i.note, i.position, i.revision, i.created_at, i.updated_at
      FROM action_material_items i
      LEFT JOIN materials m ON m.organization_id = i.organization_id AND m.id = i.material_id
      LEFT JOIN material_groups g ON g.organization_id = i.organization_id AND g.id = i.group_id
      WHERE i.organization_id = @org AND i.action_id = @action AND i.archived_at IS NULL
      ORDER BY i.position ASC, i.id ASC;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var materialId = reader.IsDBNull(1) ? (uint?)null : reader.GetUInt32(1);
      var groupId = reader.IsDBNull(2) ? (uint?)null : reader.GetUInt32(2);
      result.Add(new ActionMaterialItemDto(
        IdText(reader.GetUInt64(0)), orgText, actionText,
        materialId, groupId, reader.GetString(3),
        materialId.HasValue ? "material" : "group",
        reader.GetString(4),
        !reader.IsDBNull(5) && Convert.ToBoolean(reader.GetValue(5), CultureInfo.InvariantCulture),
        reader.GetUInt32(6), reader.GetString(7), reader.GetUInt32(8), reader.GetUInt32(9),
        FormatWallClock(reader.GetDateTime(10)), FormatWallClock(reader.GetDateTime(11))
      ));
    }
    return result;
  }

  private static async Task<ActionMaterialItemDto> ReadMaterialItemByIdAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ulong itemId, CancellationToken ct
  )
  {
    var all = await ReadMaterialItemsAsync(c, t, orgId, actionId, ct);
    return all.FirstOrDefault(i => i.Id == IdText(itemId))
      ?? throw new AppException(404, "ACTION_MATERIAL_NOT_FOUND", "Der Materialeintrag wurde nicht gefunden.");
  }

  private static async Task<List<ActionOrganizationMemberDto>> ReadOrganizationMembersAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, bool includeEmail, CancellationToken ct
  )
  {
    var result = new List<ActionOrganizationMemberDto>();
    await using var cmd = Command(c, t, """
      SELECT u.id, u.firstname, u.lastname, u.email, u.avatar_key
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org AND m.status = 'active'
      ORDER BY u.firstname ASC, u.lastname ASC, u.id ASC;
      """, ("@org", orgId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var first = reader.GetString(1);
      var last = reader.GetString(2);
      var display = $"{first} {last}".Trim();
      result.Add(new ActionOrganizationMemberDto(
        IdText(reader.GetUInt64(0)), first, last,
        display.Length > 0 ? display : includeEmail ? reader.GetString(3) : "Unbekannt",
        includeEmail ? reader.GetString(3) : "",
        reader.IsDBNull(4) ? null : reader.GetString(4)
      ));
    }
    return result;
  }
}
