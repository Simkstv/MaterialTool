using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class MaterialGroupLogRepository(DatabaseService databaseService)
{
  private const string WallClockFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";
  private const int MaxFeedEntries = 200;

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

  private static MySqlCommand Command(MySqlConnection c, MySqlTransaction t, string sql,
    params (string Name, object? Value)[] parameters)
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
    return command;
  }

  private async Task<T> ExecuteScopedAsync<T>(
    ulong actorId,
    ulong orgId,
    uint groupId,
    bool requireActiveGroup,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> work,
    CancellationToken ct)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await using (var cmd = Command(c, t, """
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active' FOR UPDATE;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & OrganizationModulePolicy.MaterialGroups) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
    }

    var granted = new HashSet<string>(StringComparer.Ordinal);
    await using (var cmd = Command(c, t, """
      SELECT p.permission_key FROM effective_organization_permissions p
      JOIN users u ON u.id = p.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE p.organization_id = @org AND p.user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) granted.Add(reader.GetString(0));
    }

    RequirePermission(granted, "Material.view");
    RequirePermission(granted, "Material.history");

    var groupSql = requireActiveGroup
      ? "SELECT 1 FROM material_groups WHERE organization_id = @org AND id = @group AND archived_at IS NULL LIMIT 1;"
      : "SELECT 1 FROM material_groups WHERE organization_id = @org AND id = @group LIMIT 1;";
    await using (var cmd = Command(c, t, groupSql, ("@org", orgId), ("@group", groupId)))
    {
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(404, "MATERIAL_GROUP_NOT_FOUND", "Die Materialgruppe wurde nicht gefunden.");
    }

    var result = await work(c, t, granted);
    await t.CommitAsync(ct);
    return result;
  }

  private static bool HasPermission(HashSet<string> granted, string permission) =>
    granted.Contains(permission) || granted.Contains("Material.all");

  private static void RequirePermission(HashSet<string> granted, string permission)
  {
    if (!HasPermission(granted, permission))
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");
  }

  private sealed record LockedEntry(ulong? AuthorUserId, string EntryType, bool IsPinned, bool IsResolved, uint Revision);

  private static async Task<LockedEntry> LockGroupEntryAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint groupId,
    ulong entryId,
    uint expectedRevision,
    CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT author_user_id, entry_type, is_pinned, is_resolved, revision
      FROM material_group_log_entries
      WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@group", groupId), ("@id", entryId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "MATERIAL_GROUP_LOG_NOT_FOUND", "Der Gruppen-Logbucheintrag wurde nicht gefunden.");

    var revision = reader.GetUInt32(4);
    if (revision != expectedRevision)
      throw new AppException(409, "MATERIAL_GROUP_LOG_REVISION_CONFLICT",
        "Der Logbucheintrag wurde zwischenzeitlich geändert. Bitte aktualisiere das Gruppenlogbuch.");

    return new LockedEntry(
      reader.IsDBNull(0) ? null : reader.GetUInt64(0),
      reader.GetString(1),
      reader.GetBoolean(2),
      reader.GetBoolean(3),
      revision);
  }

  private static async Task AuditAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong entryId,
    string action,
    object details,
    CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'material_group_log_entry', @target, @details);
      """, ("@org", orgId), ("@actor", actorId), ("@action", action),
      ("@target", IdText(entryId)), ("@details", JsonSerializer.Serialize(details)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static async Task<List<MaterialGroupLogEntryDto>> HideLockedBlockTitlesAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, List<MaterialGroupLogEntryDto> entries, CancellationToken ct
  )
  {
    if (entries.All(entry => entry.ActionId is null)) return entries;
    var lockedIds = await ActionAccess.LoadLockedIdsAsync(c, t, actorId, orgId, ct);
    return entries
      .Select(entry => entry with { Body = MaterialBookingLog.HideBlockTitle(entry.Body, entry.ActionId, lockedIds) })
      .ToList();
  }

  private static MaterialGroupLogEntryDto MapRow(MySqlDataReader reader, string sourceType, ulong orgId, uint groupId)
  {
    var author = reader.IsDBNull(4) ? "" : reader.GetString(4).Trim();
    return new MaterialGroupLogEntryDto(
      sourceType,
      IdText(reader.GetUInt64(0)),
      IdText(orgId),
      groupId,
      reader.IsDBNull(1) ? null : reader.GetUInt32(1),
      reader.IsDBNull(2) ? null : reader.GetString(2),
      reader.IsDBNull(3) ? null : IdText(reader.GetUInt64(3)),
      author.Length == 0 ? "Unbekannt" : author,
      reader.GetString(5),
      reader.GetString(6),
      reader.GetBoolean(7),
      reader.GetBoolean(8),
      reader.IsDBNull(9) ? null : reader.GetDateTime(9).ToString(WallClockFormat, CultureInfo.InvariantCulture),
      reader.GetUInt32(10),
      reader.GetDateTime(11).ToString(WallClockFormat, CultureInfo.InvariantCulture),
      reader.GetDateTime(12).ToString(WallClockFormat, CultureInfo.InvariantCulture),
      ActionId: reader.IsDBNull(13) ? null : IdText(reader.GetUInt64(13)),
      MaterialStatus: reader.IsDBNull(14) ? null : reader.GetString(14));
  }

  private static async Task<MaterialGroupLogEntryDto> ReadGroupEntryByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong entryId,
    CancellationToken ct)
  {
    var actionIdSelect = await MaterialBookingLog.HasActionIdColumnAsync(c, t, "material_group_log_entries", ct)
      ? "e.action_id"
      : "NULL";
    await using var cmd = Command(c, t, $"""
      SELECT e.id, NULL, NULL, e.author_user_id, CONCAT_WS(' ', u.firstname, u.lastname),
             e.entry_type, e.body, e.is_pinned, e.is_resolved, e.resolved_at,
             e.revision, e.created_at, e.updated_at, {actionIdSelect}, NULL
      FROM material_group_log_entries e
      LEFT JOIN users u ON u.id = e.author_user_id
      WHERE e.organization_id = @org AND e.group_id = @group AND e.id = @id;
      """, ("@org", orgId), ("@group", groupId), ("@id", entryId));
    MaterialGroupLogEntryDto entry;
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_GROUP_LOG_NOT_FOUND", "Der Gruppen-Logbucheintrag wurde nicht gefunden.");
      entry = MapRow(reader, "group", orgId, groupId);
    }
    var visible = await HideLockedBlockTitlesAsync(c, t, actorId, orgId, [entry], ct);
    var populated = await PopulateGroupPhotosAsync(c, t, orgId, groupId, visible, ct);
    return populated[0];
  }

  private static async Task InsertGroupPhotoAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong entryId,
    ulong uploaderId,
    ValidatedMaterialLogPhoto photo,
    CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      INSERT INTO material_group_log_photos
        (organization_id, log_entry_id, uploaded_by_user_id, file_name, content_type, byte_size, sha256_hex, content)
      VALUES
        (@org, @entryId, @uploader, @fileName, @contentType, @byteSize, @sha256, @content);
      """,
      ("@org", orgId),
      ("@entryId", entryId),
      ("@uploader", uploaderId),
      ("@fileName", photo.FileName),
      ("@contentType", photo.ContentType),
      ("@byteSize", photo.ByteSize),
      ("@sha256", photo.Sha256Hex),
      ("@content", photo.Content));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static async Task<List<MaterialGroupLogEntryDto>> PopulateGroupPhotosAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint groupId,
    List<MaterialGroupLogEntryDto> entries,
    CancellationToken ct)
  {
    var groupEntries = entries.Where(e => e.SourceType == "group").ToList();
    if (groupEntries.Count == 0) return entries;

    var parameters = new List<(string Name, object? Value)> { ("@org", orgId) };
    var placeholders = new List<string>(groupEntries.Count);
    for (var i = 0; i < groupEntries.Count; i++)
    {
      var name = $"@gid{i}";
      placeholders.Add(name);
      parameters.Add((name, ulong.Parse(groupEntries[i].Id, CultureInfo.InvariantCulture)));
    }

    var sql = $"""
      SELECT p.log_entry_id, p.id, p.file_name
      FROM material_group_log_photos p
      WHERE p.organization_id = @org
        AND p.log_entry_id IN ({string.Join(", ", placeholders)})
      ORDER BY p.id ASC;
      """;

    var map = new Dictionary<string, (string Url, string Name)>(StringComparer.Ordinal);
    await using var cmd = Command(c, t, sql, parameters.ToArray());
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var entryIdText = IdText(reader.GetUInt64(0));
      var photoIdText = IdText(reader.GetUInt64(1));
      var url = $"/api/organizations/{IdText(orgId)}/material-groups/{groupId.ToString(CultureInfo.InvariantCulture)}/logs/photos/{photoIdText}";
      map[entryIdText] = (url, reader.GetString(2));
    }

    if (map.Count == 0) return entries;
    return entries.Select(e =>
      e.SourceType == "group" && map.TryGetValue(e.Id, out var photo)
        ? e with { PhotoUrl = photo.Url, PhotoName = photo.Name }
        : e).ToList();
  }

  private static async Task<List<MaterialGroupLogEntryDto>> PopulateMemberMaterialPhotosAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    List<MaterialGroupLogEntryDto> entries,
    CancellationToken ct)
  {
    var materialEntries = entries.Where(e => e.SourceType == "material" && e.MaterialId.HasValue).ToList();
    if (materialEntries.Count == 0) return entries;

    var parameters = new List<(string Name, object? Value)> { ("@org", orgId) };
    var placeholders = new List<string>(materialEntries.Count);
    for (var i = 0; i < materialEntries.Count; i++)
    {
      var name = $"@mid{i}";
      placeholders.Add(name);
      parameters.Add((name, ulong.Parse(materialEntries[i].Id, CultureInfo.InvariantCulture)));
    }

    var sql = $"""
      SELECT p.log_entry_id, p.id, p.file_name
      FROM material_log_photos p
      WHERE p.organization_id = @org
        AND p.log_entry_id IN ({string.Join(", ", placeholders)})
      ORDER BY p.id ASC;
      """;

    var map = new Dictionary<string, (string PhotoId, string Name)>(StringComparer.Ordinal);
    await using var cmd = Command(c, t, sql, parameters.ToArray());
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      map[IdText(reader.GetUInt64(0))] = (IdText(reader.GetUInt64(1)), reader.GetString(2));
    }

    if (map.Count == 0) return entries;
    return entries.Select(e =>
    {
      if (e.SourceType != "material" || !e.MaterialId.HasValue || !map.TryGetValue(e.Id, out var photo))
        return e;
      var url = $"/api/organizations/{IdText(orgId)}/materials/{e.MaterialId.Value.ToString(CultureInfo.InvariantCulture)}/logs/photos/{photo.PhotoId}";
      return e with { PhotoUrl = url, PhotoName = photo.Name };
    }).ToList();
  }

  // Loads both:
  // 1) group-only entries (material_group_log_entries)
  // 2) live single-material entries (material_log_entries) for materials in this group
  public Task<MaterialGroupLogFeedDto> GetFeedAsync(ulong actorId, ulong orgId, uint groupId, CancellationToken ct) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: false, async (c, t, _) =>
    {
      var entries = new List<MaterialGroupLogEntryDto>();

      var groupActionSelect = await MaterialBookingLog.HasActionIdColumnAsync(c, t, "material_group_log_entries", ct)
        ? "e.action_id"
        : "NULL";
      var materialActionSelect = await MaterialBookingLog.HasActionIdColumnAsync(c, t, "material_log_entries", ct)
        ? "e.action_id"
        : "NULL";
      var materialStatusSelect = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct)
        ? "e.material_status"
        : "NULL";

      await using (var cmd = Command(c, t, $"""
        SELECT e.id, NULL, NULL, e.author_user_id, CONCAT_WS(' ', u.firstname, u.lastname),
               e.entry_type, e.body, e.is_pinned, e.is_resolved, e.resolved_at,
               e.revision, e.created_at, e.updated_at, {groupActionSelect}, NULL
        FROM material_group_log_entries e
        LEFT JOIN users u ON u.id = e.author_user_id
        WHERE e.organization_id = @org AND e.group_id = @group AND e.archived_at IS NULL
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT @limit;
        """, ("@org", orgId), ("@group", groupId), ("@limit", MaxFeedEntries)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          entries.Add(MapRow(reader, "group", orgId, groupId));
      }

      await using (var cmd = Command(c, t, $"""
        SELECT e.id, e.material_id, m.name, e.author_user_id, CONCAT_WS(' ', u.firstname, u.lastname),
               e.entry_type, e.body, e.is_pinned, e.is_resolved, e.resolved_at,
               e.revision, e.created_at, e.updated_at, {materialActionSelect}, {materialStatusSelect}
        FROM material_group_items i
        JOIN materials m ON m.organization_id = i.organization_id AND m.id = i.material_id
        JOIN material_log_entries e ON e.organization_id = i.organization_id AND e.material_id = i.material_id
        LEFT JOIN users u ON u.id = e.author_user_id
        WHERE i.organization_id = @org AND i.group_id = @group AND e.archived_at IS NULL
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT @limit;
        """, ("@org", orgId), ("@group", groupId), ("@limit", MaxFeedEntries)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          entries.Add(MapRow(reader, "material", orgId, groupId));
      }

      var merged = entries
        .OrderByDescending(e => e.CreatedAt, StringComparer.Ordinal)
        .ThenByDescending(e => e.SourceType, StringComparer.Ordinal)
        .ThenByDescending(e => ulong.Parse(e.Id, CultureInfo.InvariantCulture))
        .Take(MaxFeedEntries)
        .ToList();

      merged = await HideLockedBlockTitlesAsync(c, t, actorId, orgId, merged, ct);
      merged = await PopulateGroupPhotosAsync(c, t, orgId, groupId, merged, ct);
      merged = await PopulateMemberMaterialPhotosAsync(c, t, orgId, merged, ct);

      return new MaterialGroupLogFeedDto(IdText(orgId), groupId, merged);
    }, ct);

  public Task<MaterialGroupLogEntryDto> CreateAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    MaterialLogCreateValues values,
    CancellationToken ct) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: true, async (c, t, _) =>
    {
      await using var cmd = Command(c, t, """
        INSERT INTO material_group_log_entries (organization_id, group_id, author_user_id, entry_type, body, is_pinned)
        VALUES (@org, @group, @actor, @type, @body, @pinned);
        """, ("@org", orgId), ("@group", groupId), ("@actor", actorId),
        ("@type", values.EntryType), ("@body", values.Body), ("@pinned", values.IsPinned));
      await cmd.ExecuteNonQueryAsync(ct);
      var entryId = checked((ulong)cmd.LastInsertedId);
      if (values.Photo is not null)
      {
        await InsertGroupPhotoAsync(c, t, orgId, entryId, actorId, values.Photo, ct);
      }
      await AuditAsync(c, t, actorId, orgId, entryId, "MaterialGroupLog.create",
        new { groupId, entryType = values.EntryType, isPinned = values.IsPinned, hasPhoto = values.Photo is not null }, ct);
      return await ReadGroupEntryByIdAsync(c, t, actorId, orgId, groupId, entryId, ct);
    }, ct);

  public Task<MaterialGroupLogEntryDto> UpdateAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong entryId,
    uint revision,
    MaterialLogUpdateValues values,
    CancellationToken ct) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: true, async (c, t, granted) =>
    {
      var existing = await LockGroupEntryAsync(c, t, orgId, groupId, entryId, revision, ct);
      if (existing.EntryType == "info")
        throw new AppException(403, "MATERIAL_GROUP_LOG_READONLY", "Automatische Info-Einträge können nicht bearbeitet werden.");
      var isAuthor = existing.AuthorUserId.HasValue && existing.AuthorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Gruppen-Logbucheinträge bearbeiten.");

      var nextType = values.EntryType ?? existing.EntryType;
      await using var cmd = Command(c, t, """
        UPDATE material_group_log_entries
        SET entry_type = @type, body = @body, revision = revision + 1
        WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@group", groupId), ("@id", entryId),
        ("@type", nextType), ("@body", values.Body));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditAsync(c, t, actorId, orgId, entryId, "MaterialGroupLog.edit",
        new { groupId, entryType = nextType }, ct);
      return await ReadGroupEntryByIdAsync(c, t, actorId, orgId, groupId, entryId, ct);
    }, ct);

  public Task<MaterialGroupLogEntryDto> UpdateFlagsAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong entryId,
    uint revision,
    MaterialLogFlagsValues values,
    CancellationToken ct) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: true, async (c, t, granted) =>
    {
      var existing = await LockGroupEntryAsync(c, t, orgId, groupId, entryId, revision, ct);
      if (!HasPermission(granted, "Material.edit") && !HasPermission(granted, "Material.history"))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Markierung.");

      var nextResolved = values.IsResolved ?? existing.IsResolved;
      var nextPinned = values.IsPinned ?? (values.IsResolved == true ? false : existing.IsPinned);

      await using var cmd = Command(c, t, """
        UPDATE material_group_log_entries
        SET is_pinned = @pinned,
            is_resolved = @resolved,
            resolved_at = CASE
              WHEN @resolved = FALSE THEN NULL
              WHEN is_resolved = TRUE AND resolved_at IS NOT NULL THEN resolved_at
              ELSE UTC_TIMESTAMP(6)
            END,
            revision = revision + 1
        WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@group", groupId), ("@id", entryId),
        ("@pinned", nextPinned), ("@resolved", nextResolved));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditAsync(c, t, actorId, orgId, entryId, "MaterialGroupLog.flags",
        new { groupId, isPinned = nextPinned, isResolved = nextResolved }, ct);
      return await ReadGroupEntryByIdAsync(c, t, actorId, orgId, groupId, entryId, ct);
    }, ct);

  public Task<MaterialGroupLogEntryDto> UploadPhotoAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong entryId,
    ValidatedMaterialLogPhoto photo,
    CancellationToken ct = default) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: true, async (c, t, granted) =>
    {
      ulong? authorUserId;
      await using (var lockCmd = Command(c, t, """
        SELECT author_user_id
        FROM material_group_log_entries
        WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL
        FOR UPDATE;
        """, ("@org", orgId), ("@group", groupId), ("@id", entryId)))
      await using (var reader = await lockCmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw new AppException(404, "MATERIAL_GROUP_LOG_NOT_FOUND", "Der Gruppen-Logbucheintrag wurde nicht gefunden.");
        authorUserId = reader.IsDBNull(0) ? null : reader.GetUInt64(0);
      }

      var isAuthor = authorUserId.HasValue && authorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Gruppen-Logbucheinträge bearbeiten.");

      await InsertGroupPhotoAsync(c, t, orgId, entryId, actorId, photo, ct);

      await using (var bump = Command(c, t, """
        UPDATE material_group_log_entries
        SET revision = revision + 1
        WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@group", groupId), ("@id", entryId)))
      {
        await bump.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, entryId, "MaterialGroupLog.photo",
        new { groupId, byteSize = photo.ByteSize, contentType = photo.ContentType }, ct);
      return await ReadGroupEntryByIdAsync(c, t, actorId, orgId, groupId, entryId, ct);
    }, ct);

  public Task<MaterialLogPhotoDownload> GetPhotoAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong photoId,
    CancellationToken ct = default) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: false, async (c, t, _) =>
    {
      await using var cmd = Command(c, t, """
        SELECT p.file_name, p.content_type, p.content
        FROM material_group_log_photos p
        JOIN material_group_log_entries e
          ON e.id = p.log_entry_id
         AND e.organization_id = p.organization_id
        WHERE p.organization_id = @org
          AND e.group_id = @group
          AND p.id = @photoId
          AND e.archived_at IS NULL
        LIMIT 1;
        """, ("@org", orgId), ("@group", groupId), ("@photoId", photoId));

      await using var reader = await cmd.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_GROUP_LOG_PHOTO_NOT_FOUND", "Das Foto wurde nicht gefunden.");

      return new MaterialLogPhotoDownload(
        reader.GetString(0),
        reader.GetString(1),
        (byte[])reader["content"]);
    }, ct);

  public Task ArchiveAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    ulong entryId,
    uint revision,
    CancellationToken ct) =>
    ExecuteScopedAsync(actorId, orgId, groupId, requireActiveGroup: true, async (c, t, granted) =>
    {
      var existing = await LockGroupEntryAsync(c, t, orgId, groupId, entryId, revision, ct);
      if (existing.EntryType == "info")
        throw new AppException(403, "MATERIAL_GROUP_LOG_READONLY", "Automatische Info-Einträge können nicht gelöscht werden.");
      var isAuthor = existing.AuthorUserId.HasValue && existing.AuthorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.delete"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Gruppen-Logbucheinträge löschen.");

      await using var cmd = Command(c, t, """
        UPDATE material_group_log_entries
        SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND group_id = @group AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@group", groupId), ("@id", entryId));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditAsync(c, t, actorId, orgId, entryId, "MaterialGroupLog.delete", new { groupId }, ct);
      return true;
    }, ct);
}
