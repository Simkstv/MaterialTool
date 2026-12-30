using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class ActionPlannerRepository(
  DatabaseService databaseService
)
{
  private const string DateTimeFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";

  public Task<ActionPlannerResponseDto> GetPlannerAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      var blocks = await LoadBlocksAsync(c, t, orgId, actionId, null, ct);

      return new ActionPlannerResponseDto(
        IdText(orgId),
        IdText(actionId),
        metadata.DateRange,
        metadata.ParticipantSummary,
        blocks);
    }, ct);

  public Task<ActionPlannerBlockDto> CreateBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ActionPlannerBlockWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);

      await ValidateWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId, ct);
      await ValidateRecipeAsync(c, t, orgId, values.RecipeId, ct);
      await ValidatePeopleAsync(c, t, orgId, values.PeopleUserIds, ct);
      await ValidateMaterialsAndAvailabilityAsync(
        c, t, orgId, actionId, null, values.BlockDate, values.StartMinutes, values.EndMinutes,
        metadata.DateRange, values.Materials, ct);

      await using var cmd = Command(c, t, """
        INSERT INTO action_planner_blocks (
          organization_id, action_id, block_date, start_minutes, end_minutes,
          title, block_type, workgroup_id, recipe_id, notes_html, preferred_col,
          revision, created_by_user_id, updated_by_user_id
        ) VALUES (
          @org, @action, @date, @start, @end,
          @title, @type, @workgroup, @recipe, @notes, @col,
          1, @actor, @actor
        );
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@date", values.BlockDate.ToDateTime(TimeOnly.MinValue)),
        ("@start", values.StartMinutes),
        ("@end", values.EndMinutes),
        ("@title", values.Title),
        ("@type", values.BlockType),
        ("@workgroup", values.WorkgroupId),
        ("@recipe", values.RecipeId),
        ("@notes", values.NotesHtml),
        ("@col", values.PreferredCol),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);

      var blockId = checked((ulong)cmd.LastInsertedId);
      await ReplaceBlockPeopleAsync(c, t, orgId, blockId, values.PeopleUserIds, ct);
      await ReplaceBlockMaterialsAsync(c, t, orgId, blockId, values.Materials, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.create", new
      {
        actionId = IdText(actionId),
        blockDate = FormatDate(values.BlockDate),
        startMinutes = values.StartMinutes,
        endMinutes = values.EndMinutes,
        blockType = values.BlockType,
        workgroupId = values.WorkgroupId is null ? null : IdText(values.WorkgroupId.Value),
        recipeId = values.RecipeId is null ? null : IdText(values.RecipeId.Value),
        peopleCount = values.PeopleUserIds.Count,
        materialsCount = values.Materials.Count,
      }, ct);

      return await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
    }, ct);

  public Task<ActionPlannerBlockDto> UpdateBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ActionPlannerBlockWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);
      await LockBlockAsync(c, t, orgId, actionId, blockId, values.Revision, ct);

      await ValidateWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId, ct);
      await ValidateRecipeAsync(c, t, orgId, values.RecipeId, ct);
      await ValidatePeopleAsync(c, t, orgId, values.PeopleUserIds, ct);
      await ValidateMaterialsAndAvailabilityAsync(
        c, t, orgId, actionId, blockId, values.BlockDate, values.StartMinutes, values.EndMinutes,
        metadata.DateRange, values.Materials, ct);

      await using var cmd = Command(c, t, """
        UPDATE action_planner_blocks
        SET block_date = @date,
            start_minutes = @start,
            end_minutes = @end,
            title = @title,
            block_type = @type,
            workgroup_id = @workgroup,
            recipe_id = @recipe,
            notes_html = @notes,
            preferred_col = @col,
            updated_by_user_id = @actor,
            revision = revision + 1
        WHERE organization_id = @org
          AND action_id = @action
          AND id = @block
          AND revision = @revision
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@block", blockId),
        ("@revision", values.Revision),
        ("@date", values.BlockDate.ToDateTime(TimeOnly.MinValue)),
        ("@start", values.StartMinutes),
        ("@end", values.EndMinutes),
        ("@title", values.Title),
        ("@type", values.BlockType),
        ("@workgroup", values.WorkgroupId),
        ("@recipe", values.RecipeId),
        ("@notes", values.NotesHtml),
        ("@col", values.PreferredCol),
        ("@actor", actorId));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw RevisionConflict();

      await ReplaceBlockPeopleAsync(c, t, orgId, blockId, values.PeopleUserIds, ct);
      await ReplaceBlockMaterialsAsync(c, t, orgId, blockId, values.Materials, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.edit", new
      {
        actionId = IdText(actionId),
        blockDate = FormatDate(values.BlockDate),
        startMinutes = values.StartMinutes,
        endMinutes = values.EndMinutes,
        blockType = values.BlockType,
        workgroupId = values.WorkgroupId is null ? null : IdText(values.WorkgroupId.Value),
        recipeId = values.RecipeId is null ? null : IdText(values.RecipeId.Value),
        peopleCount = values.PeopleUserIds.Count,
        materialsCount = values.Materials.Count,
      }, ct);

      return await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
    }, ct);

  public Task<ActionPlannerBlockDto> MoveBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ActionPlannerBlockMoveValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);
      await LockBlockAsync(c, t, orgId, actionId, blockId, values.Revision, ct);

      // Re-validate existing material bookings if the block moved to a date outside
      // the previous range or into another overlapping slot.
      var existingMaterials = new List<ActionPlannerMaterialWriteValues>();
      await using (var matCmd = Command(c, t, """
        SELECT material_id, quantity
        FROM action_planner_block_materials
        WHERE organization_id = @org AND block_id = @block
        ORDER BY position, material_id;
        """, ("@org", orgId), ("@block", blockId)))
      await using (var reader = await matCmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          existingMaterials.Add(new ActionPlannerMaterialWriteValues(reader.GetUInt32(0), reader.GetUInt32(1)));
      }
      if (existingMaterials.Count > 0)
      {
        await ValidateMaterialsAndAvailabilityAsync(
          c, t, orgId, actionId, blockId, values.BlockDate, values.StartMinutes, values.EndMinutes,
          metadata.DateRange, existingMaterials, ct);
      }

      await using var cmd = Command(c, t, """
        UPDATE action_planner_blocks
        SET block_date = @date,
            start_minutes = @start,
            end_minutes = @end,
            preferred_col = @col,
            updated_by_user_id = @actor,
            revision = revision + 1
        WHERE organization_id = @org
          AND action_id = @action
          AND id = @block
          AND revision = @revision
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@block", blockId),
        ("@revision", values.Revision),
        ("@date", values.BlockDate.ToDateTime(TimeOnly.MinValue)),
        ("@start", values.StartMinutes),
        ("@end", values.EndMinutes),
        ("@col", values.PreferredCol),
        ("@actor", actorId));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw RevisionConflict();

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.move", new
      {
        actionId = IdText(actionId),
        blockDate = FormatDate(values.BlockDate),
        startMinutes = values.StartMinutes,
        endMinutes = values.EndMinutes,
        preferredCol = values.PreferredCol,
      }, ct);

      return await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
    }, ct);

  public Task ArchiveBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      await LockBlockAsync(c, t, orgId, actionId, blockId, revision, ct);

      await using var cmd = Command(c, t, """
        UPDATE action_planner_blocks
        SET archived_at = CURRENT_TIMESTAMP(6),
            updated_by_user_id = @actor,
            revision = revision + 1
        WHERE organization_id = @org
          AND action_id = @action
          AND id = @block
          AND revision = @revision
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@block", blockId),
        ("@revision", revision),
        ("@actor", actorId));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw RevisionConflict();

      await using (var attachments = Command(c, t, """
        UPDATE action_attachments SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND action_id = @action AND planner_block_id = @block AND archived_at IS NULL;
        """, ("@org", orgId), ("@action", actionId), ("@block", blockId)))
      {
        await attachments.ExecuteNonQueryAsync(ct);
      }

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.delete", new
      {
        actionId = IdText(actionId),
      }, ct);
      return true;
    }, ct);

  public Task<IReadOnlyList<ActionPlannerPersonOptionDto>> GetPeopleAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync<IReadOnlyList<ActionPlannerPersonOptionDto>>(actorId, orgId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);

      var people = new List<ActionPlannerPersonOptionDto>();
      await using var cmd = Command(c, t, """
        SELECT
          u.id,
          u.firstname,
          u.lastname,
          u.email,
          u.avatar_key,
          (
            SELECT GROUP_CONCAT(r.role_key ORDER BY r.role_key SEPARATOR ', ')
            FROM organization_member_roles mr
            JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
            WHERE mr.organization_id = m.organization_id AND mr.user_id = m.user_id
          ) AS role_label
        FROM organization_members m
        JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
        WHERE m.organization_id = @org
          AND m.status = 'active'
        ORDER BY u.firstname, u.lastname, u.id;
        """, ("@org", orgId));
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        var firstname = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
        var lastname = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
        var email = reader.IsDBNull(3) ? "" : reader.GetString(3).Trim();
        var (fullName, shortName, initials) = FormatPerson(firstname, lastname, email);
        var avatarKey = reader.IsDBNull(4) ? null : reader.GetString(4);
        var roleLabel = reader.IsDBNull(5) ? null : reader.GetString(5);

        people.Add(new ActionPlannerPersonOptionDto(
          IdText(reader.GetUInt64(0)),
          fullName,
          shortName,
          email,
          initials,
          avatarKey,
          string.IsNullOrWhiteSpace(roleLabel) ? null : roleLabel));
      }
      return people;
    }, ct);

  public Task<ActionPlannerAvailabilityResponseDto> GetAvailabilityAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    DateOnly? requestedStart,
    DateOnly? requestedEnd,
    ulong? excludeBlockId,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      DateOnly startDate;
      DateOnly endDate;

      if (requestedStart.HasValue && requestedEnd.HasValue)
      {
        startDate = requestedStart.Value;
        endDate = requestedEnd.Value;
      }
      else if (metadata.DateRange is not null)
      {
        startDate = DateOnly.ParseExact(metadata.DateRange.StartDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        endDate = DateOnly.ParseExact(metadata.DateRange.EndDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
      }
      else
      {
        throw new AppException(400, "INVALID_PLANNER_DATE_RANGE",
          "Bitte gib Start- und Enddatum für die Verfügbarkeitsprüfung an.");
      }

      if (endDate < startDate)
        throw new AppException(400, "INVALID_PLANNER_DATE_RANGE",
          "Das Enddatum darf nicht vor dem Startdatum liegen.");

      var materials = await LoadAvailabilityRowsAsync(c, t, orgId, actionId, startDate, endDate, excludeBlockId, null, ct);
      return new ActionPlannerAvailabilityResponseDto(
        IdText(orgId),
        IdText(actionId),
        FormatDate(startDate),
        FormatDate(endDate),
        materials);
    }, ct);

  // All planner operations share the organization row lock so module gating,
  // active membership checks, conflict detection, and audit writes run atomically.
  private async Task<T> ExecuteAuthorizedAsync<T>(
    ulong actorId,
    ulong orgId,
    Func<MySqlConnection, MySqlTransaction, Task<T>> action,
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
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask, CultureInfo.InvariantCulture) & OrganizationModulePolicy.Actions) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
    }

    await using (var cmd = Command(c, t, """
      SELECT 1
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org
        AND m.user_id = @actor
        AND m.status = 'active';
      """, ("@org", orgId), ("@actor", actorId)))
    {
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für den Aktionsplaner dieser Organisation.");
    }

    var result = await action(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  private sealed record ActionMetadata(
    ActionPlannerDateRangeDto? DateRange,
    ActionPlannerParticipantSummaryDto? ParticipantSummary
  );

  private static async Task<bool> TableExistsAsync(MySqlConnection c, MySqlTransaction t, string tableName, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = @table
      LIMIT 1;
      """, ("@table", tableName));
    return await cmd.ExecuteScalarAsync(ct) is not null;
  }

  private static async Task<HashSet<string>> GetTableColumnsAsync(MySqlConnection c, MySqlTransaction t, string tableName, CancellationToken ct)
  {
    var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    await using var cmd = Command(c, t, """
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = @table;
      """, ("@table", tableName));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) cols.Add(reader.GetString(0));
    return cols;
  }

  private static async Task<ActionMetadata> ReadActionMetadataAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    CancellationToken ct
  )
  {
    if (!await TableExistsAsync(c, t, "actions", ct))
      return new ActionMetadata(null, null);

    var cols = await GetTableColumnsAsync(c, t, "actions", ct);
    var hasArchived = cols.Contains("archived_at");
    var hasStart = cols.Contains("start_date");
    var hasEnd = cols.Contains("end_date");
    var hasParticipants = cols.Contains("participants_count");
    var hasHelpers = cols.Contains("helpers_count");

    var selectStart = hasStart ? "start_date" : "NULL";
    var selectEnd = hasEnd ? "end_date" : "NULL";
    var selectParticipants = hasParticipants ? "participants_count" : "NULL";
    var selectHelpers = hasHelpers ? "helpers_count" : "NULL";
    var archiveFilter = hasArchived ? " AND archived_at IS NULL" : "";

    await using var cmd = Command(c, t, $"""
      SELECT {selectStart}, {selectEnd}, {selectParticipants}, {selectHelpers}
      FROM actions
      WHERE organization_id = @org AND id = @action{archiveFilter};
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");

    ActionPlannerDateRangeDto? dateRange = null;
    if (!reader.IsDBNull(0) && !reader.IsDBNull(1))
    {
      var start = DateOnly.FromDateTime(reader.GetDateTime(0));
      var end = DateOnly.FromDateTime(reader.GetDateTime(1));
      dateRange = new ActionPlannerDateRangeDto(FormatDate(start), FormatDate(end));
    }

    ActionPlannerParticipantSummaryDto? summary = null;
    if (!reader.IsDBNull(2) || !reader.IsDBNull(3))
    {
      int? participants = reader.IsDBNull(2) ? null : reader.GetInt32(2);
      int? helpers = reader.IsDBNull(3) ? null : reader.GetInt32(3);
      var total = Math.Max(0, participants ?? 0) + Math.Max(0, helpers ?? 0);
      summary = new ActionPlannerParticipantSummaryDto(participants, helpers, total);
    }

    return new ActionMetadata(dateRange, summary);
  }

  private static void EnsureBlockDateWithinAction(DateOnly blockDate, ActionPlannerDateRangeDto? range)
  {
    if (range is null) return;
    var start = DateOnly.ParseExact(range.StartDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
    var end = DateOnly.ParseExact(range.EndDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
    if (blockDate < start || blockDate > end)
      throw new AppException(400, "INVALID_PLANNER_DATE",
        $"Das Datum muss im Aktionszeitraum ({range.StartDate} bis {range.EndDate}) liegen.");
  }

  private static async Task ValidateWorkgroupAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong? workgroupId,
    CancellationToken ct
  )
  {
    if (!workgroupId.HasValue) return;
    if (!await TableExistsAsync(c, t, "action_workgroups", ct)) return;

    var cols = await GetTableColumnsAsync(c, t, "action_workgroups", ct);
    var archiveFilter = cols.Contains("archived_at") ? " AND archived_at IS NULL" : "";
    await using var cmd = Command(c, t, $"""
      SELECT 1 FROM action_workgroups
      WHERE organization_id = @org AND action_id = @action AND id = @id{archiveFilter};
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId.Value));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(400, "INVALID_WORKGROUP", "Der ausgewählte Arbeitskreis wurde für diese Aktion nicht gefunden.");
  }

  private static async Task ValidateRecipeAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong? recipeId,
    CancellationToken ct
  )
  {
    if (!recipeId.HasValue) return;
    if (!await TableExistsAsync(c, t, "recipes", ct)) return;

    var cols = await GetTableColumnsAsync(c, t, "recipes", ct);
    var archiveFilter = cols.Contains("archived_at") ? " AND archived_at IS NULL" : "";
    await using var cmd = Command(c, t, $"""
      SELECT 1 FROM recipes
      WHERE organization_id = @org AND id = @id{archiveFilter};
      """, ("@org", orgId), ("@id", recipeId.Value));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(400, "INVALID_RECIPE", "Das verknüpfte Rezept wurde in dieser Organisation nicht gefunden.");
  }

  private static async Task ValidatePeopleAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    IReadOnlyList<ulong> userIds,
    CancellationToken ct
  )
  {
    if (userIds.Count == 0) return;

    var parameters = new List<(string Name, object? Value)>(userIds.Count + 1)
    {
      ("@org", orgId),
    };
    var placeholders = new string[userIds.Count];
    for (var i = 0; i < userIds.Count; i++)
    {
      placeholders[i] = $"@u{i}";
      parameters.Add((placeholders[i], userIds[i]));
    }

    var found = new HashSet<ulong>();
    await using var cmd = Command(c, t, $"""
      SELECT m.user_id
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org
        AND m.status = 'active'
        AND m.user_id IN ({string.Join(",", placeholders)});
      """, parameters.ToArray());
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) found.Add(reader.GetUInt64(0));

    if (found.Count != userIds.Count)
      throw new AppException(400, "INVALID_PLANNER_PEOPLE",
        "Mindestens eine ausgewählte Person ist kein aktives Mitglied dieser Organisation.");
  }

  private static async Task ValidateMaterialsAndAvailabilityAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong? blockId,
    DateOnly blockDate,
    ushort startMinutes,
    ushort endMinutes,
    ActionPlannerDateRangeDto? actionDateRange,
    IReadOnlyList<ActionPlannerMaterialWriteValues> materials,
    CancellationToken ct
  )
  {
    if (materials.Count == 0) return;

    var previous = new Dictionary<uint, uint>();
    if (blockId.HasValue)
    {
      await using var prevCmd = Command(c, t, """
        SELECT material_id, quantity
        FROM action_planner_block_materials
        WHERE organization_id = @org AND block_id = @block;
        """, ("@org", orgId), ("@block", blockId.Value));
      await using var prevReader = await prevCmd.ExecuteReaderAsync(ct);
      while (await prevReader.ReadAsync(ct))
        previous.Add(prevReader.GetUInt32(0), prevReader.GetUInt32(1));
    }

    var parameters = new List<(string Name, object? Value)>(materials.Count + 1)
    {
      ("@org", orgId),
    };
    var placeholders = new string[materials.Count];
    for (var i = 0; i < materials.Count; i++)
    {
      placeholders[i] = $"@m{i}";
      parameters.Add((placeholders[i], materials[i].MaterialId));
    }

    var materialMeta = new Dictionary<uint, (string Name, uint Quantity, bool Archived)>();
    await using (var cmd = Command(c, t, $"""
      SELECT id, name, quantity, archived_at IS NOT NULL
      FROM materials
      WHERE organization_id = @org AND id IN ({string.Join(",", placeholders)});
      """, parameters.ToArray()))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
        materialMeta.Add(reader.GetUInt32(0), (reader.GetString(1), reader.GetUInt32(2), reader.GetBoolean(3)));
    }

    foreach (var item in materials)
    {
      if (!materialMeta.TryGetValue(item.MaterialId, out var meta))
        throw new AppException(400, "INVALID_PLANNER_MATERIAL",
          "Mindestens ein ausgewähltes Material existiert nicht in dieser Organisation.");

      // Existing archived references may stay unchanged or be removed, but not added or modified.
      if (meta.Archived && (!previous.TryGetValue(item.MaterialId, out var prevQty) || prevQty != item.Quantity))
        throw new AppException(400, "INVALID_PLANNER_MATERIAL",
          $"Das Material \"{meta.Name}\" ist archiviert und kann nicht neu gebucht oder verändert werden.");
    }

    // Check overlapping bookings across the action date range (or block date if no action range is available).
    var rangeStart = actionDateRange is not null
      ? DateOnly.ParseExact(actionDateRange.StartDate, "yyyy-MM-dd", CultureInfo.InvariantCulture)
      : blockDate;
    var rangeEnd = actionDateRange is not null
      ? DateOnly.ParseExact(actionDateRange.EndDate, "yyyy-MM-dd", CultureInfo.InvariantCulture)
      : blockDate;

    var availability = await LoadAvailabilityRowsAsync(
      c, t, orgId, actionId, rangeStart, rangeEnd, blockId,
      materials.Select(m => m.MaterialId).ToHashSet(), ct);
    var availById = availability.ToDictionary(row => row.MaterialId);

    foreach (var item in materials)
    {
      if (materialMeta[item.MaterialId].Archived) continue;
      if (!availById.TryGetValue(item.MaterialId, out var row)) continue;

      // Compute peak simultaneous usage including this candidate block.
      var bookings = row.Bookings
        .Concat([new ActionPlannerMaterialBookingConflictDto(
          "candidate", IdText(actionId), "", FormatDate(blockDate), startMinutes, endMinutes, item.Quantity, true)])
        .ToList();
      var peakBooked = ComputePeakBookedQuantity(bookings, actionId);
      if (peakBooked > row.TotalStock)
      {
        throw new AppException(409, "MATERIAL_OVERBOOKED",
          $"Nicht genügend Bestand für \"{row.Name}\" im Zeitraum {FormatDate(rangeStart)} bis {FormatDate(rangeEnd)} " +
          $"(verfügbar: {row.AvailableQuantity}, benötigt: {item.Quantity}, Bestand: {row.TotalStock}).");
      }
    }
  }

  private static async Task<List<ActionPlannerMaterialAvailabilityDto>> LoadAvailabilityRowsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    DateOnly startDate,
    DateOnly endDate,
    ulong? excludeBlockId,
    HashSet<uint>? filterMaterialIds,
    CancellationToken ct
  )
  {
    var materialMap = new Dictionary<uint, (string Name, string Category, uint Stock, bool Archived)>();
    var matSql = """
      SELECT m.id, m.name, m.category, m.quantity, m.archived_at IS NOT NULL
      FROM materials m
      WHERE m.organization_id = @org
        AND (m.archived_at IS NULL OR EXISTS (
          SELECT 1 FROM action_planner_block_materials bm
          JOIN action_planner_blocks b ON b.organization_id = bm.organization_id AND b.id = bm.block_id
          WHERE bm.organization_id = m.organization_id
            AND bm.material_id = m.id
            AND b.archived_at IS NULL
            AND b.block_date BETWEEN @start AND @end
        ))
      ORDER BY m.name, m.id;
      """;
    var matParams = new List<(string Name, object? Value)>
    {
      ("@org", orgId),
      ("@start", startDate.ToDateTime(TimeOnly.MinValue)),
      ("@end", endDate.ToDateTime(TimeOnly.MinValue)),
    };

    if (filterMaterialIds is { Count: > 0 })
    {
      var ids = filterMaterialIds.ToList();
      var placeholders = new string[ids.Count];
      for (var i = 0; i < ids.Count; i++)
      {
        placeholders[i] = $"@fm{i}";
        matParams.Add((placeholders[i], ids[i]));
      }
      matSql = $"""
        SELECT id, name, category, quantity, archived_at IS NOT NULL
        FROM materials
        WHERE organization_id = @org AND id IN ({string.Join(",", placeholders)})
        ORDER BY name, id;
        """;
    }

    await using (var cmd = Command(c, t, matSql, matParams.ToArray()))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
        materialMap.Add(reader.GetUInt32(0), (reader.GetString(1), reader.GetString(2), reader.GetUInt32(3), reader.GetBoolean(4)));
    }

    if (materialMap.Count == 0) return [];

    var bookingsByMaterial = materialMap.Keys.ToDictionary(id => id, _ => new List<ActionPlannerMaterialBookingConflictDto>());
    var bookParams = new List<(string Name, object? Value)>
    {
      ("@org", orgId),
      ("@start", startDate.ToDateTime(TimeOnly.MinValue)),
      ("@end", endDate.ToDateTime(TimeOnly.MinValue)),
      ("@excludeBlock", excludeBlockId),
    };
    var extraFilter = "";
    if (filterMaterialIds is { Count: > 0 })
    {
      var ids = filterMaterialIds.ToList();
      var placeholders = new string[ids.Count];
      for (var i = 0; i < ids.Count; i++)
      {
        placeholders[i] = $"@bm{i}";
        bookParams.Add((placeholders[i], ids[i]));
      }
      extraFilter = $" AND bm.material_id IN ({string.Join(",", placeholders)})";
    }

    await using (var cmd = Command(c, t, $"""
      SELECT bm.material_id, b.id, b.action_id, b.title, b.block_date, b.start_minutes, b.end_minutes, bm.quantity
      FROM action_planner_block_materials bm
      JOIN action_planner_blocks b
        ON b.organization_id = bm.organization_id AND b.id = bm.block_id
      WHERE bm.organization_id = @org
        AND b.archived_at IS NULL
        AND b.block_date BETWEEN @start AND @end
        AND (@excludeBlock IS NULL OR b.id <> @excludeBlock){extraFilter}
      ORDER BY b.block_date, b.start_minutes, b.id;
      """, bookParams.ToArray()))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var materialId = reader.GetUInt32(0);
        if (!bookingsByMaterial.TryGetValue(materialId, out var list)) continue;
        var bookingActionId = reader.GetUInt64(2);
        list.Add(new ActionPlannerMaterialBookingConflictDto(
          IdText(reader.GetUInt64(1)),
          IdText(bookingActionId),
          reader.GetString(3),
          FormatDate(DateOnly.FromDateTime(reader.GetDateTime(4))),
          reader.GetUInt16(5),
          reader.GetUInt16(6),
          reader.GetUInt32(7),
          bookingActionId == actionId));
      }
    }

    var result = new List<ActionPlannerMaterialAvailabilityDto>(materialMap.Count);
    foreach (var (materialId, meta) in materialMap)
    {
      var bookings = bookingsByMaterial[materialId];
      var booked = ComputePeakBookedQuantity(bookings, actionId);
      var available = meta.Stock > booked ? meta.Stock - (uint)booked : 0u;
      var bookedClamped = booked > uint.MaxValue ? uint.MaxValue : (uint)booked;
      result.Add(new ActionPlannerMaterialAvailabilityDto(
        materialId,
        meta.Name,
        meta.Category,
        meta.Stock,
        bookedClamped,
        available,
        booked > meta.Stock,
        meta.Archived,
        bookings));
    }

    return result;
  }

  // Other actions overlapping the queried window reserve their peak simultaneous
  // demand across the whole window (equipment leaves the warehouse for that action).
  // Bookings within the same action combine only when their time windows overlap.
  private static ulong ComputePeakBookedQuantity(
    IReadOnlyList<ActionPlannerMaterialBookingConflictDto> bookings,
    ulong currentActionId
  )
  {
    if (bookings.Count == 0) return 0;

    var currentActionText = IdText(currentActionId);
    ulong otherActionsReserved = 0;

    foreach (var group in bookings.Where(b => b.ActionId != currentActionText).GroupBy(b => b.ActionId))
      otherActionsReserved += PeakConcurrentWithinBookings(group);

    var sameActionPeak = PeakConcurrentWithinBookings(bookings.Where(b => b.ActionId == currentActionText));
    return otherActionsReserved + sameActionPeak;
  }

  private static ulong PeakConcurrentWithinBookings(IEnumerable<ActionPlannerMaterialBookingConflictDto> bookings)
  {
    ulong maxPeak = 0;
    foreach (var dayGroup in bookings.GroupBy(b => b.BlockDate))
    {
      var events = new List<(int Minute, int Kind, ulong Delta)>();
      foreach (var b in dayGroup)
      {
        // End events (-1) are processed before start events (+1) so touching blocks don't double-count.
        events.Add((b.StartMinutes, 1, b.Quantity));
        events.Add((b.EndMinutes, -1, b.Quantity));
      }
      events.Sort((a, b) => a.Minute != b.Minute ? a.Minute.CompareTo(b.Minute) : a.Kind.CompareTo(b.Kind));

      long running = 0;
      foreach (var (_, kind, delta) in events)
      {
        running += kind > 0 ? (long)delta : -(long)delta;
        if (running > 0 && (ulong)running > maxPeak) maxPeak = (ulong)running;
      }
    }
    return maxPeak;
  }

  private static async Task LockBlockAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    uint revision,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT revision FROM action_planner_blocks
      WHERE organization_id = @org AND action_id = @action AND id = @block AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@block", blockId));
    var current = await cmd.ExecuteScalarAsync(ct);
    if (current is null || current is DBNull)
      throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
    if (Convert.ToUInt32(current, CultureInfo.InvariantCulture) != revision)
      throw RevisionConflict();
  }

  private static async Task ReplaceBlockPeopleAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    IReadOnlyList<ulong> userIds,
    CancellationToken ct
  )
  {
    await using (var del = Command(c, t, """
      DELETE FROM action_planner_block_people
      WHERE organization_id = @org AND block_id = @block;
      """, ("@org", orgId), ("@block", blockId)))
    {
      await del.ExecuteNonQueryAsync(ct);
    }

    for (var i = 0; i < userIds.Count; i++)
    {
      await using var ins = Command(c, t, """
        INSERT INTO action_planner_block_people (organization_id, block_id, user_id, position)
        VALUES (@org, @block, @user, @position);
        """, ("@org", orgId), ("@block", blockId), ("@user", userIds[i]), ("@position", (uint)i));
      await ins.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task ReplaceBlockMaterialsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    IReadOnlyList<ActionPlannerMaterialWriteValues> materials,
    CancellationToken ct
  )
  {
    await using (var del = Command(c, t, """
      DELETE FROM action_planner_block_materials
      WHERE organization_id = @org AND block_id = @block;
      """, ("@org", orgId), ("@block", blockId)))
    {
      await del.ExecuteNonQueryAsync(ct);
    }

    for (var i = 0; i < materials.Count; i++)
    {
      await using var ins = Command(c, t, """
        INSERT INTO action_planner_block_materials (organization_id, block_id, material_id, quantity, position)
        VALUES (@org, @block, @material, @quantity, @position);
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@material", materials[i].MaterialId),
        ("@quantity", materials[i].Quantity),
        ("@position", (uint)i));
      await ins.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task<ActionPlannerBlockDto> LoadSingleBlockAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    CancellationToken ct
  )
  {
    var blocks = await LoadBlocksAsync(c, t, orgId, actionId, blockId, ct);
    if (blocks.Count == 0)
      throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
    return blocks[0];
  }

  private static async Task<List<ActionPlannerBlockDto>> LoadBlocksAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong? onlyBlockId,
    CancellationToken ct
  )
  {
    var hasRecipesTable = await TableExistsAsync(c, t, "recipes", ct);
    var recipeNameExpr = "NULL";
    var recipeJoin = "";
    if (hasRecipesTable)
    {
      var recipeCols = await GetTableColumnsAsync(c, t, "recipes", ct);
      var nameCol = recipeCols.Contains("title") ? "r.title" : recipeCols.Contains("name") ? "r.name" : null;
      if (nameCol is not null && recipeCols.Contains("organization_id") && recipeCols.Contains("id"))
      {
        recipeNameExpr = nameCol;
        recipeJoin = "LEFT JOIN recipes r ON r.organization_id = b.organization_id AND r.id = b.recipe_id";
      }
    }

    var blockFilter = onlyBlockId.HasValue ? " AND b.id = @blockId" : "";
    var rawBlocks = new List<BlockRow>();
    await using (var cmd = Command(c, t, $"""
      SELECT
        b.id,
        b.block_date,
        b.start_minutes,
        b.end_minutes,
        b.title,
        b.block_type,
        b.workgroup_id,
        b.recipe_id,
        {recipeNameExpr} AS recipe_name,
        b.notes_html,
        b.preferred_col,
        b.revision,
        b.created_at,
        b.updated_at
      FROM action_planner_blocks b
      {recipeJoin}
      WHERE b.organization_id = @org
        AND b.action_id = @action
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY b.block_date, b.start_minutes, b.id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        rawBlocks.Add(new BlockRow(
          reader.GetUInt64(0),
          DateOnly.FromDateTime(reader.GetDateTime(1)),
          reader.GetUInt16(2),
          reader.GetUInt16(3),
          reader.GetString(4),
          reader.GetString(5),
          reader.IsDBNull(6) ? null : reader.GetUInt64(6),
          reader.IsDBNull(7) ? null : reader.GetUInt64(7),
          reader.IsDBNull(8) ? null : reader.GetString(8),
          reader.IsDBNull(9) ? null : reader.GetString(9),
          reader.IsDBNull(10) ? null : reader.GetInt32(10),
          reader.GetUInt32(11),
          reader.GetDateTime(12),
          reader.GetDateTime(13)));
      }
    }

    if (rawBlocks.Count == 0) return [];

    var peopleByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockPersonDto>());
    var materialsByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockMaterialDto>());

    await using (var cmd = Command(c, t, $"""
      SELECT bp.block_id, u.id, u.firstname, u.lastname, u.email, u.avatar_key
      FROM action_planner_block_people bp
      JOIN action_planner_blocks b
        ON b.organization_id = bp.organization_id AND b.id = bp.block_id
      JOIN users u ON u.id = bp.user_id
      WHERE bp.organization_id = @org
        AND b.action_id = @action
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY bp.block_id, bp.position, u.id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var bid = reader.GetUInt64(0);
        if (!peopleByBlock.TryGetValue(bid, out var list)) continue;
        var firstname = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
        var lastname = reader.IsDBNull(3) ? "" : reader.GetString(3).Trim();
        var email = reader.IsDBNull(4) ? "" : reader.GetString(4).Trim();
        var (fullName, shortName, initials) = FormatPerson(firstname, lastname, email);
        list.Add(new ActionPlannerBlockPersonDto(
          IdText(reader.GetUInt64(1)),
          fullName,
          shortName,
          initials,
          reader.IsDBNull(5) ? null : reader.GetString(5)));
      }
    }

    await using (var cmd = Command(c, t, $"""
      SELECT bm.block_id, m.id, m.name, m.category, bm.quantity, m.quantity, m.archived_at IS NOT NULL
      FROM action_planner_block_materials bm
      JOIN action_planner_blocks b
        ON b.organization_id = bm.organization_id AND b.id = bm.block_id
      JOIN materials m
        ON m.organization_id = bm.organization_id AND m.id = bm.material_id
      WHERE bm.organization_id = @org
        AND b.action_id = @action
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY bm.block_id, bm.position, m.id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var bid = reader.GetUInt64(0);
        if (!materialsByBlock.TryGetValue(bid, out var list)) continue;
        list.Add(new ActionPlannerBlockMaterialDto(
          reader.GetUInt32(1),
          reader.GetString(2),
          reader.GetString(3),
          reader.GetUInt32(4),
          reader.GetUInt32(5),
          reader.GetBoolean(6)));
      }
    }

    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    return rawBlocks.Select(row => new ActionPlannerBlockDto(
      IdText(row.Id),
      orgText,
      actionText,
      FormatDate(row.BlockDate),
      row.StartMinutes,
      row.EndMinutes,
      row.Title,
      row.BlockType,
      row.WorkgroupId is null ? null : IdText(row.WorkgroupId.Value),
      row.RecipeId is null ? null : IdText(row.RecipeId.Value),
      row.RecipeName,
      row.NotesHtml,
      row.PreferredCol,
      row.Revision,
      row.CreatedAt.ToString(DateTimeFormat, CultureInfo.InvariantCulture),
      row.UpdatedAt.ToString(DateTimeFormat, CultureInfo.InvariantCulture),
      peopleByBlock[row.Id],
      materialsByBlock[row.Id])).ToList();
  }

  private sealed record BlockRow(
    ulong Id,
    DateOnly BlockDate,
    ushort StartMinutes,
    ushort EndMinutes,
    string Title,
    string BlockType,
    ulong? WorkgroupId,
    ulong? RecipeId,
    string? RecipeName,
    string? NotesHtml,
    int? PreferredCol,
    uint Revision,
    DateTime CreatedAt,
    DateTime UpdatedAt
  );

  private static async Task AuditBlockAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong blockId,
    string action,
    object details,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'action_planner_block', @targetId, @details);
      """,
      ("@org", orgId),
      ("@actor", actorId),
      ("@action", action),
      ("@targetId", IdText(blockId)),
      ("@details", JsonSerializer.Serialize(details)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static (string FullName, string ShortName, string Initials) FormatPerson(
    string firstname,
    string lastname,
    string email
  )
  {
    var fullName = string.Join(' ', new[] { firstname, lastname }.Where(part => part.Length > 0));
    if (fullName.Length == 0) fullName = email.Length > 0 ? email : "Unbekannt";
    var shortName = firstname.Length > 0 ? firstname : fullName;

    var initials = "";
    if (firstname.Length > 0) initials += char.ToUpperInvariant(firstname[0]);
    if (lastname.Length > 0) initials += char.ToUpperInvariant(lastname[0]);
    if (initials.Length == 0)
    {
      initials = fullName.Length >= 2
        ? fullName[..2].ToUpperInvariant()
        : fullName[..1].ToUpperInvariant();
    }

    return (fullName, shortName, initials);
  }

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

  private static string FormatDate(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

  private static AppException RevisionConflict() =>
    new(409, "PLANNER_BLOCK_REVISION_CONFLICT",
      "Der Planerblock wurde zwischenzeitlich geändert. Bitte lade den Planer erneut.");

  private static MySqlCommand Command(
    MySqlConnection c,
    MySqlTransaction t,
    string sql,
    params (string Name, object? Value)[] parameters
  )
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters)
      command.Parameters.AddWithValue(name, value ?? DBNull.Value);
    return command;
  }
}
