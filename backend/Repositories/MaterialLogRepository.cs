using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.DTOs.Scanner;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class MaterialLogRepository(
  DatabaseService databaseService
)
{
  private const int PageSize = 100;
  private const string DateFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";

  public Task<MaterialLogPageDto> GetAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong? beforeId,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, _) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: false, ct);
      var actionIdSelect = await MaterialBookingLog.HasActionIdColumnAsync(c, t, "material_log_entries", ct)
        ? "l.action_id"
        : "NULL";
      var materialStatusSelect = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct)
        ? "l.material_status"
        : "NULL";

      await using var cmd = Command(c, t, $"""
        SELECT
          l.id,
          l.organization_id,
          l.material_id,
          l.author_user_id,
          CONCAT_WS(' ', u.firstname, u.lastname) AS author_name,
          l.entry_type,
          l.body,
          l.is_pinned,
          l.is_resolved,
          l.resolved_at,
          l.revision,
          l.created_at,
          l.updated_at,
          {actionIdSelect},
          {materialStatusSelect}
        FROM material_log_entries l
        LEFT JOIN users u ON u.id = l.author_user_id
        WHERE l.organization_id = @org
          AND l.material_id = @material
          AND l.archived_at IS NULL
          AND (@before IS NULL OR l.id < @before)
        ORDER BY l.id DESC
        LIMIT 101;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@before", (object?)beforeId ?? DBNull.Value));

      var entries = new List<MaterialLogEntryDto>();
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          entries.Add(MapEntry(reader));
      }

      var hasMore = entries.Count > PageSize;
      if (hasMore) entries.RemoveAt(PageSize);

      entries = await HideLockedBlockTitlesAsync(c, t, actorId, orgId, entries, ct);
      entries = await PopulatePhotosAsync(c, t, orgId, materialId, entries, ct);

      return new MaterialLogPageDto(
        orgId.ToString(CultureInfo.InvariantCulture),
        materialId,
        entries,
        hasMore ? entries[^1].Id : null);
    }, ct);

  public Task<MaterialLogMutationResult> CreateAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    MaterialLogCreateValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, _) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: true, ct);
      var hasStatusCol = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct);
      var insertStatus = values.EntryType == "issue" ? (values.MaterialStatus ?? "Beschädigt") : null;

      await using var cmd = hasStatusCol
        ? Command(c, t, """
          INSERT INTO material_log_entries
            (organization_id, material_id, author_user_id, entry_type, material_status, body, is_pinned, is_resolved, resolved_at, revision)
          VALUES
            (@org, @material, @actor, @type, @materialStatus, @body, @pinned, FALSE, NULL, 1);
          """,
          ("@org", orgId),
          ("@material", materialId),
          ("@actor", actorId),
          ("@type", values.EntryType),
          ("@materialStatus", (object?)insertStatus ?? DBNull.Value),
          ("@body", values.Body),
          ("@pinned", values.IsPinned))
        : Command(c, t, """
          INSERT INTO material_log_entries
            (organization_id, material_id, author_user_id, entry_type, body, is_pinned, is_resolved, resolved_at, revision)
          VALUES
            (@org, @material, @actor, @type, @body, @pinned, FALSE, NULL, 1);
          """,
          ("@org", orgId),
          ("@material", materialId),
          ("@actor", actorId),
          ("@type", values.EntryType),
          ("@body", values.Body),
          ("@pinned", values.IsPinned));
      await cmd.ExecuteNonQueryAsync(ct);

      var entryId = checked((ulong)cmd.LastInsertedId);
      if (values.Photo is not null)
      {
        await InsertPhotoAsync(c, t, orgId, entryId, actorId, values.Photo, ct);
      }

      var statusChanged = false;
      if (values.EntryType == "issue")
      {
        statusChanged = await SyncMaterialStatusFromIssuesAsync(
          c, t, orgId, materialId, hasStatusCol, forceEscalate: true, requestedStatus: insertStatus, ct);
      }

      await AuditLogEntryAsync(c, t, actorId, orgId, entryId, "MaterialLog.create",
        new
        {
          materialId,
          entryType = values.EntryType,
          materialStatus = insertStatus,
          materialStatusChanged = statusChanged,
          isPinned = values.IsPinned,
          isResolved = false,
          hasPhoto = values.Photo is not null,
        }, ct);

      var entry = await ReadEntryByIdAsync(c, t, actorId, orgId, materialId, entryId, ct);
      if (!hasStatusCol && insertStatus is not null)
        entry = entry with { MaterialStatus = insertStatus };
      return new MaterialLogMutationResult(entry, statusChanged);
    }, ct);

  public Task<MaterialLogMutationResult> UpdateAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong entryId,
    uint revision,
    MaterialLogUpdateValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, granted) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: true, ct);
      var current = await LockEntryAsync(c, t, orgId, materialId, entryId, revision, ct);
      if (current.EntryType == "info")
        throw new AppException(403, "MATERIAL_LOG_READONLY", "Automatische Info-Einträge können nicht bearbeitet werden.");

      var isAuthor = current.AuthorUserId.HasValue && current.AuthorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Logbucheinträge bearbeiten.");

      var nextType = values.EntryType ?? current.EntryType;
      var hasStatusCol = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct);
      var nextStatus = nextType == "issue"
        ? (values.MaterialStatus ?? current.MaterialStatus ?? "Beschädigt")
        : null;

      await using var cmd = hasStatusCol
        ? Command(c, t, """
          UPDATE material_log_entries
          SET entry_type = @type,
              material_status = @materialStatus,
              body = @body,
              revision = revision + 1
          WHERE organization_id = @org
            AND material_id = @material
            AND id = @id
            AND archived_at IS NULL;
          """,
          ("@org", orgId),
          ("@material", materialId),
          ("@id", entryId),
          ("@type", nextType),
          ("@materialStatus", (object?)nextStatus ?? DBNull.Value),
          ("@body", values.Body))
        : Command(c, t, """
          UPDATE material_log_entries
          SET entry_type = @type,
              body = @body,
              revision = revision + 1
          WHERE organization_id = @org
            AND material_id = @material
            AND id = @id
            AND archived_at IS NULL;
          """,
          ("@org", orgId),
          ("@material", materialId),
          ("@id", entryId),
          ("@type", nextType),
          ("@body", values.Body));
      await cmd.ExecuteNonQueryAsync(ct);

      var statusChanged = false;
      if (!current.IsResolved && (current.EntryType == "issue" || nextType == "issue"))
      {
        var becameIssue = current.EntryType != "issue" && nextType == "issue";
        var upgradedToDefect = nextType == "issue" && nextStatus == "Defekt" && current.MaterialStatus != "Defekt";
        statusChanged = await SyncMaterialStatusFromIssuesAsync(
          c, t, orgId, materialId, hasStatusCol,
          forceEscalate: becameIssue || upgradedToDefect,
          requestedStatus: nextType == "issue" ? nextStatus : null,
          ct);
      }

      await AuditLogEntryAsync(c, t, actorId, orgId, entryId, "MaterialLog.edit",
        new
        {
          materialId,
          entryType = nextType,
          materialStatus = nextStatus,
          materialStatusChanged = statusChanged,
          isPinned = current.IsPinned,
          isResolved = current.IsResolved,
        }, ct);

      var entry = await ReadEntryByIdAsync(c, t, actorId, orgId, materialId, entryId, ct);
      return new MaterialLogMutationResult(entry, statusChanged);
    }, ct);

  public Task<MaterialLogMutationResult> UpdateFlagsAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong entryId,
    uint revision,
    MaterialLogFlagsValues values,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, granted) =>
    {
      if (!HasPermission(granted, "Material.edit") && !HasPermission(granted, "Material.history"))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Markierung.");

      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: true, ct);
      var current = await LockEntryAsync(c, t, orgId, materialId, entryId, revision, ct);

      var nextResolved = values.IsResolved ?? current.IsResolved;
      var nextPinned = values.IsPinned ?? (nextResolved && !current.IsResolved ? false : current.IsPinned);

      await using var cmd = Command(c, t, """
        UPDATE material_log_entries
        SET is_pinned = @pinned,
            is_resolved = @resolved,
            resolved_at = CASE
              WHEN @resolved = FALSE THEN NULL
              WHEN resolved_at IS NOT NULL THEN resolved_at
              ELSE CURRENT_TIMESTAMP(6)
            END,
            revision = revision + 1
        WHERE organization_id = @org
          AND material_id = @material
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@id", entryId),
        ("@pinned", nextPinned),
        ("@resolved", nextResolved));
      await cmd.ExecuteNonQueryAsync(ct);

      var statusChanged = false;
      ulong? changedDamageId = null;
      if (current.EntryType == "issue" && nextResolved != current.IsResolved)
      {
        var link = await DamageLogbook.ReadLinkAsync(c, t, orgId, entryId, ct);
        changedDamageId = link.DamageId;
        if (link.DamageId.HasValue)
          await DamageLogbook.SetReportResolvedAsync(c, t, orgId, link.DamageId.Value, actorId, nextResolved, ct);
        var hasStatusCol = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct);
        statusChanged = await SyncMaterialStatusFromIssuesAsync(
          c, t, orgId, materialId, hasStatusCol,
          forceEscalate: !nextResolved,
          requestedStatus: !nextResolved ? current.MaterialStatus : null,
          ct,
          closesScannerIssue: nextResolved && link.FromScanner,
          restoreQuantity: nextResolved && link.FromScanner);
      }

      await AuditLogEntryAsync(c, t, actorId, orgId, entryId, "MaterialLog.flags",
        new
        {
          materialId,
          entryType = current.EntryType,
          isPinned = nextPinned,
          isResolved = nextResolved,
          materialStatusChanged = statusChanged,
          damageReportId = changedDamageId?.ToString(CultureInfo.InvariantCulture),
        }, ct);

      var entry = await ReadEntryByIdAsync(c, t, actorId, orgId, materialId, entryId, ct);
      return new MaterialLogMutationResult(entry, statusChanged, changedDamageId);
    }, ct);

  public Task<MaterialLogEntryDto> UploadPhotoAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong entryId,
    ValidatedMaterialLogPhoto photo,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, granted) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: true, ct);

      ulong? authorUserId;
      await using (var lockCmd = Command(c, t, """
        SELECT author_user_id
        FROM material_log_entries
        WHERE organization_id = @org
          AND material_id = @material
          AND id = @id
          AND archived_at IS NULL
        FOR UPDATE;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@id", entryId)))
      await using (var reader = await lockCmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw new AppException(404, "MATERIAL_LOG_NOT_FOUND", "Der Logbucheintrag wurde nicht gefunden.");
        authorUserId = reader.IsDBNull(0) ? null : reader.GetUInt64(0);
      }

      var isAuthor = authorUserId.HasValue && authorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Logbucheinträge bearbeiten.");

      await InsertPhotoAsync(c, t, orgId, entryId, actorId, photo, ct);

      await using (var bump = Command(c, t, """
        UPDATE material_log_entries
        SET revision = revision + 1
        WHERE organization_id = @org AND material_id = @material AND id = @id AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@id", entryId)))
      {
        await bump.ExecuteNonQueryAsync(ct);
      }

      await AuditLogEntryAsync(c, t, actorId, orgId, entryId, "MaterialLog.photo",
        new { materialId, byteSize = photo.ByteSize, contentType = photo.ContentType }, ct);

      return await ReadEntryByIdAsync(c, t, actorId, orgId, materialId, entryId, ct);
    }, ct);

  public Task<MaterialLogPhotoDownload> GetPhotoAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong photoId,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, _) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: false, ct);

      await using var cmd = Command(c, t, """
        SELECT p.file_name, p.content_type, p.content
        FROM material_log_photos p
        JOIN material_log_entries l
          ON l.id = p.log_entry_id
         AND l.organization_id = p.organization_id
        WHERE p.organization_id = @org
          AND l.material_id = @material
          AND p.id = @photoId
          AND l.archived_at IS NULL
        LIMIT 1;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@photoId", photoId));

      await using var reader = await cmd.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_LOG_PHOTO_NOT_FOUND", "Das Foto wurde nicht gefunden.");

      return new MaterialLogPhotoDownload(
        reader.GetString(0),
        reader.GetString(1),
        (byte[])reader["content"]);
    }, ct);

  public Task<MaterialLogArchiveResult> ArchiveAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong entryId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteAuthorizedAsync(actorId, orgId, async (c, t, granted) =>
    {
      await EnsureMaterialExistsAsync(c, t, orgId, materialId, requireActive: true, ct);
      var current = await LockEntryAsync(c, t, orgId, materialId, entryId, revision, ct);
      if (current.EntryType == "info")
        throw new AppException(403, "MATERIAL_LOG_READONLY", "Automatische Info-Einträge können nicht gelöscht werden.");

      var isAuthor = current.AuthorUserId.HasValue && current.AuthorUserId.Value == actorId;
      if (!isAuthor && !HasPermission(granted, "Material.delete"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Logbucheinträge löschen.");

      await using var cmd = Command(c, t, """
        UPDATE material_log_entries
        SET archived_at = CURRENT_TIMESTAMP(6),
            is_pinned = FALSE,
            revision = revision + 1
        WHERE organization_id = @org
          AND material_id = @material
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@id", entryId));
      await cmd.ExecuteNonQueryAsync(ct);

      var statusChanged = false;
      var link = await DamageLogbook.ReadLinkAsync(c, t, orgId, entryId, ct);
      if (link.DamageId.HasValue)
        await DamageLogbook.ArchiveReportAsync(c, t, orgId, link.DamageId.Value, ct);
      if (current.EntryType == "issue" && !current.IsResolved)
      {
        var hasStatusCol = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct);
        statusChanged = await SyncMaterialStatusFromIssuesAsync(
          c, t, orgId, materialId, hasStatusCol, forceEscalate: false, requestedStatus: null, ct,
          closesScannerIssue: link.FromScanner);
      }

      await AuditLogEntryAsync(c, t, actorId, orgId, entryId, "MaterialLog.delete",
        new { materialId, entryType = current.EntryType, materialStatusChanged = statusChanged, damageReportId = link.DamageId?.ToString(CultureInfo.InvariantCulture) }, ct);

      return new MaterialLogArchiveResult(statusChanged, link.DamageId);
    }, ct);

  // All material log reads/writes take the organization row lock so module
  // status, effective permissions, mutation, and audit log stay atomic.
  private async Task<T> ExecuteAuthorizedAsync<T>(
    ulong actorId,
    ulong orgId,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> operation,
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
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & OrganizationModulePolicy.Material) != 0)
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

    var result = await operation(c, t, granted);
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

  private static async Task EnsureMaterialExistsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    bool requireActive,
    CancellationToken ct
  )
  {
    var sql = requireActive
      ? "SELECT 1 FROM materials WHERE organization_id = @org AND id = @id AND archived_at IS NULL;"
      : "SELECT 1 FROM materials WHERE organization_id = @org AND id = @id;";

    await using var cmd = Command(c, t, sql, ("@org", orgId), ("@id", materialId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
  }

  private sealed record LockedLogEntry(
    ulong? AuthorUserId,
    string EntryType,
    string? MaterialStatus,
    bool IsPinned,
    bool IsResolved,
    uint Revision
  );

  private static async Task<LockedLogEntry> LockEntryAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    ulong entryId,
    uint expectedRevision,
    CancellationToken ct
  )
  {
    var materialStatusSelect = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct)
      ? "material_status"
      : "NULL";
    await using var cmd = Command(c, t, $"""
      SELECT author_user_id, entry_type, is_pinned, is_resolved, revision, {materialStatusSelect}
      FROM material_log_entries
      WHERE organization_id = @org
        AND material_id = @material
        AND id = @id
        AND archived_at IS NULL
      FOR UPDATE;
      """,
      ("@org", orgId),
      ("@material", materialId),
      ("@id", entryId));

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "MATERIAL_LOG_NOT_FOUND", "Der Logbucheintrag wurde nicht gefunden.");

    var currentRevision = reader.GetUInt32(4);
    if (currentRevision != expectedRevision)
      throw new AppException(409, "MATERIAL_LOG_REVISION_CONFLICT",
        "Der Logbucheintrag wurde zwischenzeitlich geändert. Bitte lade das Logbuch neu.");

    return new LockedLogEntry(
      reader.IsDBNull(0) ? null : reader.GetUInt64(0),
      reader.GetString(1),
      reader.IsDBNull(5) ? null : reader.GetString(5),
      reader.GetBoolean(2),
      reader.GetBoolean(3),
      currentRevision);
  }

  private static async Task<bool> SyncMaterialStatusFromIssuesAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    bool hasStatusCol,
    bool forceEscalate,
    string? requestedStatus,
    CancellationToken ct,
    bool closesScannerIssue = false,
    bool restoreQuantity = false
  )
  {
    string currentStatus;
    await using (var lockCmd = Command(c, t, """
      SELECT status
      FROM materials
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@id", materialId)))
    {
      var scalar = await lockCmd.ExecuteScalarAsync(ct);
      if (scalar is null || scalar is DBNull)
        return false;
      currentStatus = Convert.ToString(scalar, CultureInfo.InvariantCulture) ?? "Im Lager";
    }

    int openCount;
    bool hasDefect;
    var issueSql = hasStatusCol
      ? """
        SELECT COUNT(*), COALESCE(MAX(CASE WHEN material_status = 'Defekt' THEN 1 ELSE 0 END), 0)
        FROM material_log_entries
        WHERE organization_id = @org
          AND material_id = @material
          AND entry_type = 'issue'
          AND material_status IS NOT NULL
          AND is_resolved = FALSE
          AND archived_at IS NULL;
        """
      : """
        SELECT COUNT(*), 0
        FROM material_log_entries
        WHERE organization_id = @org
          AND material_id = @material
          AND entry_type = 'issue'
          AND is_resolved = FALSE
          AND archived_at IS NULL;
        """;

    await using (var issueCmd = Command(c, t, issueSql, ("@org", orgId), ("@material", materialId)))
    await using (var reader = await issueCmd.ExecuteReaderAsync(ct))
    {
      await reader.ReadAsync(ct);
      openCount = Convert.ToInt32(reader.GetValue(0), CultureInfo.InvariantCulture);
      hasDefect = Convert.ToInt32(reader.GetValue(1), CultureInfo.InvariantCulture) == 1;
    }

    if (requestedStatus == "Defekt")
      hasDefect = true;

    string? highestOpenStatus = openCount == 0 && requestedStatus is null
      ? null
      : hasDefect
        ? "Defekt"
        : "Beschädigt";
    if (openCount == 0 && requestedStatus is null)
      highestOpenStatus = await DamageLogbook.ReadOpenStatusWithoutSeverityAsync(c, t, orgId, materialId, ct);

    string nextStatus = currentStatus;
    if (forceEscalate)
    {
      if (highestOpenStatus == "Defekt" && currentStatus != "Defekt")
        nextStatus = "Defekt";
      else if (highestOpenStatus == "Beschädigt" && currentStatus is not ("Defekt" or "Beschädigt"))
        nextStatus = "Beschädigt";
      else if (highestOpenStatus is not null && currentStatus == "Im Lager")
        nextStatus = highestOpenStatus;
    }
    else if (currentStatus is "Defekt" or "Beschädigt"
      || (closesScannerIssue && ScannerDamageValidation.IssueMaterialStatuses.Contains(currentStatus)))
    {
      nextStatus = highestOpenStatus ?? "Im Lager";
    }

    if (string.Equals(nextStatus, currentStatus, StringComparison.Ordinal))
      return false;

    await using var updateCmd = Command(c, t, """
      UPDATE materials
      SET status = @status,
          quantity = IF(@restore AND quantity < target_quantity, target_quantity, quantity),
          revision = revision + 1
      WHERE organization_id = @org
        AND id = @id
        AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", materialId), ("@status", nextStatus),
      ("@restore", restoreQuantity && nextStatus == "Im Lager"));
    await updateCmd.ExecuteNonQueryAsync(ct);
    return true;
  }

  private static async Task<MaterialLogEntryDto> ReadEntryByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong entryId,
    CancellationToken ct
  )
  {
    var actionIdSelect = await MaterialBookingLog.HasActionIdColumnAsync(c, t, "material_log_entries", ct)
      ? "l.action_id"
      : "NULL";
    var materialStatusSelect = await MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "material_status", ct)
      ? "l.material_status"
      : "NULL";
    await using var cmd = Command(c, t, $"""
      SELECT
        l.id,
        l.organization_id,
        l.material_id,
        l.author_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname) AS author_name,
        l.entry_type,
        l.body,
        l.is_pinned,
        l.is_resolved,
        l.resolved_at,
        l.revision,
        l.created_at,
        l.updated_at,
        {actionIdSelect},
        {materialStatusSelect}
      FROM material_log_entries l
      LEFT JOIN users u ON u.id = l.author_user_id
      WHERE l.organization_id = @org
        AND l.material_id = @material
        AND l.id = @id
        AND l.archived_at IS NULL;
      """,
      ("@org", orgId),
      ("@material", materialId),
      ("@id", entryId));

    MaterialLogEntryDto entry;
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_LOG_NOT_FOUND", "Der Logbucheintrag wurde nicht gefunden.");
      entry = MapEntry(reader);
    }
    var visible = await HideLockedBlockTitlesAsync(c, t, actorId, orgId, [entry], ct);
    var populated = await PopulatePhotosAsync(c, t, orgId, materialId, visible, ct);
    return populated[0];
  }

  private static async Task InsertPhotoAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong entryId,
    ulong uploaderId,
    ValidatedMaterialLogPhoto photo,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO material_log_photos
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

  private static async Task<List<MaterialLogEntryDto>> PopulatePhotosAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    List<MaterialLogEntryDto> entries,
    CancellationToken ct
  )
  {
    if (entries.Count == 0) return entries;

    var ids = entries.Select(e => ulong.Parse(e.Id, CultureInfo.InvariantCulture)).ToList();
    var parameters = new List<(string Name, object Value)> { ("@org", orgId) };
    var placeholders = new List<string>(ids.Count);
    for (var i = 0; i < ids.Count; i++)
    {
      var name = $"@eid{i}";
      placeholders.Add(name);
      parameters.Add((name, ids[i]));
    }

    var sql = $"""
      SELECT p.log_entry_id, p.id, p.file_name
      FROM material_log_photos p
      WHERE p.organization_id = @org
        AND p.log_entry_id IN ({string.Join(", ", placeholders)})
      ORDER BY p.id ASC;
      """;

    var photoByEntryId = new Dictionary<string, (string Url, string Name)>(StringComparer.Ordinal);
    await using var cmd = Command(c, t, sql, parameters.ToArray());
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var entryIdText = reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture);
      var photoIdText = reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture);
      var fileName = reader.GetString(2);
      var url = $"/api/organizations/{orgId.ToString(CultureInfo.InvariantCulture)}/materials/{materialId.ToString(CultureInfo.InvariantCulture)}/logs/photos/{photoIdText}";
      photoByEntryId[entryIdText] = (url, fileName);
    }

    if (photoByEntryId.Count == 0) return entries;
    return entries.Select(entry =>
      photoByEntryId.TryGetValue(entry.Id, out var photo)
        ? entry with { PhotoUrl = photo.Url, PhotoName = photo.Name }
        : entry).ToList();
  }

  private static async Task<List<MaterialLogEntryDto>> HideLockedBlockTitlesAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, List<MaterialLogEntryDto> entries, CancellationToken ct
  )
  {
    if (entries.All(entry => entry.ActionId is null)) return entries;
    var lockedIds = await ActionAccess.LoadLockedIdsAsync(c, t, actorId, orgId, ct);
    return entries
      .Select(entry => entry with { Body = MaterialBookingLog.HideBlockTitle(entry.Body, entry.ActionId, lockedIds) })
      .ToList();
  }

  private static MaterialLogEntryDto MapEntry(MySqlDataReader reader)
  {
    var author = reader.IsDBNull(4) ? "" : reader.GetString(4).Trim();
    return new MaterialLogEntryDto(
      Id: reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
      OrganizationId: reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
      MaterialId: reader.GetUInt32(2),
      AuthorUserId: reader.IsDBNull(3) ? null : reader.GetUInt64(3).ToString(CultureInfo.InvariantCulture),
      AuthorName: author.Length == 0 ? "Unbekannt" : author,
      EntryType: reader.GetString(5),
      Body: reader.GetString(6),
      IsPinned: reader.GetBoolean(7),
      IsResolved: reader.GetBoolean(8),
      ResolvedAt: reader.IsDBNull(9) ? null : FormatTimestamp(reader.GetDateTime(9)),
      Revision: reader.GetUInt32(10),
      CreatedAt: FormatTimestamp(reader.GetDateTime(11)),
      UpdatedAt: FormatTimestamp(reader.GetDateTime(12)),
      ActionId: reader.IsDBNull(13) ? null : reader.GetUInt64(13).ToString(CultureInfo.InvariantCulture),
      MaterialStatus: reader.IsDBNull(14) ? null : reader.GetString(14));
  }

  // DATETIME(6) has no zone. Preserve the stored wall-clock value rather than inventing an offset.
  private static string FormatTimestamp(DateTime value) =>
    value.ToString(DateFormat, CultureInfo.InvariantCulture);

  private static async Task AuditLogEntryAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong entryId,
    string action,
    object details,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'material_log_entry', @id, @details);
      """,
      ("@org", orgId),
      ("@actor", actorId),
      ("@action", action),
      ("@id", entryId.ToString(CultureInfo.InvariantCulture)),
      ("@details", JsonSerializer.Serialize(details)));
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
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }
}
