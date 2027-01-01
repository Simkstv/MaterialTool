using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Organization;
using Backend.DTOs.Scanner;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class ScannerDamageRepository(
  DatabaseService databaseService
)
{
  private const int PageSize = 100;
  private const string DateFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";

  private static readonly Dictionary<string, string> IssueTagLabels = new(StringComparer.Ordinal)
  {
    ["riss_bruch"] = "Riss / Bruch",
    ["teil_fehlt"] = "Teil fehlt",
    ["funktion_defekt"] = "Funktion defekt",
    ["verschmutzt"] = "Stark verschmutzt",
    ["leer"] = "Leer / aufgebraucht",
  };

  // --------------------------------------------------
  // Scanner: Material lookup & QR assignment
  // --------------------------------------------------

  public Task<ScannerMaterialDto> LookupByCodeAsync(
    ulong actorId,
    ulong orgId,
    string rawCode,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, granted) =>
    {
      var code = ScannerDamageValidation.NormalizeQrCode(rawCode);
      uint? matchedId = null;
      await using (var cmd = Command(c, t, """
        SELECT id
        FROM materials
        WHERE organization_id = @org
          AND archived_at IS NULL
          AND (qr_code = @code OR inventory_number = @code)
        ORDER BY (qr_code = @code) DESC, id ASC
        LIMIT 1;
        """, ("@org", orgId), ("@code", code)))
      {
        var scalar = await cmd.ExecuteScalarAsync(ct);
        if (scalar is not null && scalar is not DBNull)
          matchedId = Convert.ToUInt32(scalar);
      }

      if (!matchedId.HasValue)
        throw new AppException(404, "MATERIAL_NOT_FOUND", $"Kein Material für „{code}“ gefunden.");

      var material = await ReadMaterialWithChildrenAsync(c, t, orgId, matchedId.Value, ct);
      var canViewDamages = HasPermission(granted, "Damage.view")
        && await IsModuleEnabledAsync(c, t, orgId, OrganizationModulePolicy.Damages, ct);
      return material with
      {
        Actions = await LoadOpenActionsAsync(c, t, actorId, orgId, matchedId.Value, ct),
        KnownDamages = canViewDamages ? await LoadKnownDamagesAsync(c, t, orgId, matchedId.Value, ct) : [],
      };
    }, ct);

  // --------------------------------------------------
  // Scanner: Open material per action
  // --------------------------------------------------

  public Task<ScannerActionListDto> GetActionsAsync(ulong actorId, ulong orgId, CancellationToken ct = default) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, _) =>
    {
      var rows = await IsModuleEnabledAsync(c, t, orgId, OrganizationModulePolicy.Actions, ct)
        ? await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct)
        : [];
      return new ScannerActionListDto(
        orgId.ToString(CultureInfo.InvariantCulture), ActionReturnOverview.SummarizeVisible(rows));
    }, ct);

  public Task<ScannerOpenItemListDto> GetOpenItemsAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner | OrganizationModulePolicy.Actions, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, _) =>
    {
      await ActionAccess.RequireAsync(c, t, actorId, orgId, actionId, ct);
      var rows = await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, actionId: actionId);
      return new ScannerOpenItemListDto(
        orgId.ToString(CultureInfo.InvariantCulture),
        actionId.ToString(CultureInfo.InvariantCulture),
        rows.Where(row => !row.Returned)
          .Select(row => new ScannerOpenItemDto(row.MaterialId, row.Name, row.Category, row.Location))
          .ToList());
    }, ct);

  public Task<ScannerMaterialDto> AssignQrCodeAsync(
    ulong actorId,
    ulong orgId,
    uint materialId,
    AssignQrCodeRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.assign");
    }, async (c, t, _) =>
    {
      if (materialId == 0 || !request.Revision.HasValue || request.Revision.Value == 0)
        throw new AppException(400, "INVALID_QR_ASSIGNMENT", "Ungültige Material-ID oder Version.");

      var qrCode = ScannerDamageValidation.NormalizeOptionalQrCode(request.QrCode);
      var locked = await LockMaterialAsync(c, t, orgId, materialId, request.Revision.Value, ct);

      if (qrCode is not null)
      {
        await using var conflictCmd = Command(c, t, """
          SELECT id
          FROM materials
          WHERE organization_id = @org
            AND qr_code = @qr
            AND id <> @id
          LIMIT 1;
          """, ("@org", orgId), ("@qr", qrCode), ("@id", materialId));
        if (await conflictCmd.ExecuteScalarAsync(ct) is not null)
          throw new AppException(409, "QR_CODE_ALREADY_ASSIGNED", "Dieser QR-Code ist bereits einem anderen Material zugeordnet.");
      }

      await using (var updateCmd = Command(c, t, """
        UPDATE materials
        SET qr_code = @qr,
            revision = revision + 1
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", materialId), ("@qr", (object?)qrCode ?? DBNull.Value)))
      {
        await updateCmd.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "QRCode.assign", "material",
        materialId.ToString(CultureInfo.InvariantCulture),
        new { previousQrCode = locked.QrCode, qrCode }, ct);

      return await ReadMaterialWithChildrenAsync(c, t, orgId, materialId, ct);
    }, ct);

  // --------------------------------------------------
  // Scanner: Material returns & corrections
  // --------------------------------------------------

  public Task<MaterialReturnPageDto> GetReturnsAsync(
    ulong actorId,
    ulong orgId,
    uint? materialId,
    ulong? actionId,
    ulong? beforeId,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, _) =>
    {
      await using var cmd = Command(c, t, """
        SELECT
          r.id,
          r.organization_id,
          r.material_id,
          m.name,
          m.inventory_number,
          m.qr_code,
          r.action_id,
          r.previous_status,
          r.previous_quantity,
          r.status,
          r.returned_quantity,
          r.issue_tags_json,
          r.note,
          r.missing_child_names_json,
          r.returned_by_user_id,
          CONCAT_WS(' ', u.firstname, u.lastname) AS returned_by_name,
          r.returned_at,
          r.revision,
          r.corrected_by_return_id,
          r.correction_reason,
          r.corrected_at,
          (
            SELECT d.id
            FROM damage_reports d
            WHERE d.organization_id = r.organization_id
              AND d.return_id = r.id
              AND d.archived_at IS NULL
            ORDER BY d.id DESC
            LIMIT 1
          ) AS damage_report_id
        FROM material_returns r
        JOIN materials m ON m.organization_id = r.organization_id AND m.id = r.material_id
        LEFT JOIN users u ON u.id = r.returned_by_user_id
        WHERE r.organization_id = @org
          AND r.archived_at IS NULL
          AND (@materialId IS NULL OR r.material_id = @materialId)
          AND (@actionId IS NULL OR r.action_id = @actionId)
          AND (@beforeId IS NULL OR r.id < @beforeId)
        ORDER BY r.id DESC
        LIMIT 101;
        """,
        ("@org", orgId),
        ("@materialId", (object?)materialId ?? DBNull.Value),
        ("@actionId", (object?)actionId ?? DBNull.Value),
        ("@beforeId", (object?)beforeId ?? DBNull.Value));

      var items = new List<MaterialReturnDto>();
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          items.Add(MapReturnRow(reader));
      }

      var hasMore = items.Count > PageSize;
      if (hasMore) items.RemoveAt(PageSize);

      if (items.Count > 0)
      {
        var damageIds = items
          .Select(i => i.DamageReportId)
          .Where(id => !string.IsNullOrEmpty(id))
          .Select(id => ulong.Parse(id!, CultureInfo.InvariantCulture))
          .Distinct()
          .ToList();

        if (damageIds.Count > 0)
        {
          var photosByReport = await LoadPhotoIdsByReportAsync(c, t, orgId, damageIds, ct);
          for (var i = 0; i < items.Count; i++)
          {
            var entry = items[i];
            if (entry.DamageReportId is not null
                && photosByReport.TryGetValue(entry.DamageReportId, out var photoIds))
            {
              items[i] = entry with { PhotoIds = photoIds };
            }
          }
        }
      }

      return new MaterialReturnPageDto(
        orgId.ToString(CultureInfo.InvariantCulture),
        items,
        hasMore ? items[^1].Id : null);
    }, ct);

  public Task<CreateMaterialReturnResponse> CreateReturnAsync(
    ulong actorId,
    ulong orgId,
    CreateMaterialReturnRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, granted) =>
    {
      if (!request.MaterialId.HasValue || request.MaterialId.Value == 0)
        throw new AppException(400, "INVALID_MATERIAL", "Ungültige Material-ID.");
      if (!request.MaterialRevision.HasValue || request.MaterialRevision.Value == 0)
        throw new AppException(400, "INVALID_MATERIAL_REVISION", "Ungültige Materialversion.");

      var materialId = request.MaterialId.Value;
      var status = ScannerDamageValidation.ValidateReturnStatus(request.Status);
      var actionId = ScannerDamageValidation.ParseOptionalBigIntId(request.ActionId, "Aktions-ID");
      var issueTags = ScannerDamageValidation.ValidateIssueTags(request.IssueTags);
      var note = ScannerDamageValidation.ValidateNote(request.Note);
      var missingChildIds = ScannerDamageValidation.ValidateMissingChildIds(request.MissingChildIds);
      var validatedPhoto = request.Photo is null ? null : ScannerDamageValidation.ValidatePhoto(request.Photo);

      var locked = await LockMaterialAsync(c, t, orgId, materialId, request.MaterialRevision.Value, ct);
      var nextQuantity = request.ReturnedQuantity ?? locked.Quantity;
      actionId = await ResolveReturnActionAsync(c, t, actorId, orgId, materialId, actionId, ct);
      var nextStatus = status == "Im Lager"
        ? await KeepIssueStatusAsync(c, t, orgId, materialId, locked.Status, ct)
        : status;

      var missingChildNames = new List<string>();
      if (missingChildIds.Count > 0)
      {
        var childParams = missingChildIds.Select((id, idx) => ($"@c{idx}", (object)id)).ToList();
        var placeholders = string.Join(",", childParams.Select(p => p.Item1));
        childParams.Add(("@org", orgId));
        childParams.Add(("@parent", materialId));
        await using var childCmd = Command(c, t,
          $"SELECT id, name FROM materials WHERE organization_id = @org AND parent_id = @parent AND archived_at IS NULL AND id IN ({placeholders}) ORDER BY name, id;",
          childParams.ToArray());
        await using var childReader = await childCmd.ExecuteReaderAsync(ct);
        var foundCount = 0;
        while (await childReader.ReadAsync(ct))
        {
          foundCount++;
          missingChildNames.Add(childReader.GetString(1));
        }
        if (foundCount != missingChildIds.Count)
          throw new AppException(400, "INVALID_CHILD_IDS", "Mindestens ein angegebenes Unterteil gehört nicht zu diesem Material.");
      }

      var formattedNote = ComposeReturnNote(issueTags, note, missingChildNames, nextQuantity, locked.TargetQuantity);

      // Creating a damage report with photos requires the Damages module and Damage.create.
      var isIssue = !string.Equals(status, "Im Lager", StringComparison.Ordinal);
      var damagesEnabled = await IsModuleEnabledAsync(c, t, orgId, OrganizationModulePolicy.Damages, ct);
      var canCreateDamage = HasPermission(granted, "Damage.create");
      if (validatedPhoto is not null && (!isIssue || !damagesEnabled || !canCreateDamage))
      {
        if (!isIssue)
          throw new AppException(400, "INVALID_PHOTO_STATUS", "Schadensfotos können nur bei einer Problemmeldung gespeichert werden.");
        if (!damagesEnabled)
          throw new AppException(403, "MODULE_DISABLED", "Das Schadensmodul ist für die Organisation deaktiviert.");
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung zum Speichern von Schadensfotos.");
      }

      await using var insertReturnCmd = Command(c, t, """
        INSERT INTO material_returns (
          organization_id, material_id, action_id, returned_by_user_id,
          previous_status, previous_quantity, status, returned_quantity,
          issue_tags_json, note, missing_child_names_json, revision
        )
        VALUES (
          @org, @material, @action, @actor,
          @prevStatus, @prevQty, @status, @returnedQty,
          @tags, @note, @missingChildren, 1
        );
        """,
        ("@org", orgId),
        ("@material", materialId),
        ("@action", (object?)actionId ?? DBNull.Value),
        ("@actor", actorId),
        ("@prevStatus", locked.Status),
        ("@prevQty", locked.Quantity),
        ("@status", status),
        ("@returnedQty", (object?)request.ReturnedQuantity ?? DBNull.Value),
        ("@tags", JsonSerializer.Serialize(issueTags)),
        ("@note", formattedNote),
        ("@missingChildren", JsonSerializer.Serialize(missingChildNames)));
      await insertReturnCmd.ExecuteNonQueryAsync(ct);
      var returnId = checked((ulong)insertReturnCmd.LastInsertedId);

      // Atomically update material status and quantity inside the org lock.
      await using (var updateMaterialCmd = Command(c, t, """
        UPDATE materials
        SET status = @status,
            quantity = @quantity,
            revision = revision + 1
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", materialId),
        ("@status", nextStatus),
        ("@quantity", nextQuantity)))
      {
        await updateMaterialCmd.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "MaterialReturn.create", "material_return",
        returnId.ToString(CultureInfo.InvariantCulture),
        new
        {
          materialId,
          actionId = actionId?.ToString(CultureInfo.InvariantCulture),
          previousStatus = locked.Status,
          status,
          materialStatus = nextStatus,
          previousQuantity = locked.Quantity,
          returnedQuantity = nextQuantity,
          issueTags,
        }, ct);

      DamageReportDto? damageReport = null;
      if (isIssue && damagesEnabled && canCreateDamage)
      {
        var defaultTitle = string.IsNullOrWhiteSpace(request.DamageTitle)
          ? Truncate($"{status}: {locked.Name}", ScannerDamageValidation.MaxTitleLength)
          : ScannerDamageValidation.ValidateTitle(request.DamageTitle);

        var damageId = await InsertDamageReportAsync(
          c, t, actorId, orgId, materialId, returnId, actionId,
          defaultTitle, formattedNote, status, issueTags,
          validatedPhoto is null ? [] : [validatedPhoto], ct);

        damageReport = await ReadDamageReportByIdAsync(c, t, orgId, damageId, ct);
      }
      else if (isIssue)
      {
        // Ohne Schadensmeldung bleibt der Mangel sonst nur als Materialstatus sichtbar.
        await DamageLogbook.CreateAsync(
          c, t, orgId, materialId, actorId, actionId, returnId, null, status, formattedNote, null, ct);
      }

      var returnEntry = await ReadReturnByIdAsync(c, t, orgId, returnId, ct);
      var updatedMaterial = await ReadMaterialWithChildrenAsync(c, t, orgId, materialId, ct);

      var action = actionId.HasValue
        ? ActionReturnOverview.Summarize(
            await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, actionId: actionId)).SingleOrDefault()
        : null;

      return new CreateMaterialReturnResponse(returnEntry, updatedMaterial, damageReport, action);
    }, ct);

  public Task<CreateMaterialReturnResponse> CorrectReturnAsync(
    ulong actorId,
    ulong orgId,
    ulong returnId,
    CorrectMaterialReturnRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, granted) =>
    {
      if (returnId == 0 || !request.ExpectedRevision.HasValue || request.ExpectedRevision.Value == 0)
        throw new AppException(400, "INVALID_RETURN_CORRECTION", "Ungültige Rückgabe-ID oder Version.");

      var reason = ScannerDamageValidation.ValidateReason(request.Reason);
      var status = ScannerDamageValidation.ValidateReturnStatus(request.Status);
      var issueTags = ScannerDamageValidation.ValidateIssueTags(request.IssueTags);
      var note = ScannerDamageValidation.ValidateNote(request.Note);

      LockedReturnRow original;
      await using (var cmd = Command(c, t, """
        SELECT material_id, action_id, returned_by_user_id, previous_status, previous_quantity,
               status, returned_quantity, revision, corrected_by_return_id
        FROM material_returns
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL
        FOR UPDATE;
        """, ("@org", orgId), ("@id", returnId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw new AppException(404, "MATERIAL_RETURN_NOT_FOUND", "Der Rückgabeeintrag wurde nicht gefunden.");
        original = new LockedReturnRow(
          reader.GetUInt32(0),
          reader.IsDBNull(1) ? null : reader.GetUInt64(1),
          reader.IsDBNull(2) ? null : reader.GetUInt64(2),
          reader.GetString(3),
          reader.GetUInt32(4),
          reader.GetString(5),
          reader.IsDBNull(6) ? null : reader.GetUInt32(6),
          reader.GetUInt32(7),
          reader.IsDBNull(8) ? null : reader.GetUInt64(8));
      }

      var isOwner = original.ReturnedByUserId.HasValue && original.ReturnedByUserId.Value == actorId;
      if (!isOwner && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Rückgaben korrigieren.");

      if (original.Revision != request.ExpectedRevision.Value)
        throw new AppException(409, "RETURN_REVISION_CONFLICT", "Der Rückgabeeintrag wurde zwischenzeitlich geändert. Bitte lade den Verlauf neu.");

      if (original.CorrectedByReturnId.HasValue)
        throw new AppException(409, "RETURN_ALREADY_CORRECTED", "Dieser Rückgabeeintrag wurde bereits korrigiert.");

      var lockedMaterial = await LockMaterialWithoutRevisionAsync(c, t, orgId, original.MaterialId, ct);
      var nextQuantity = request.ReturnedQuantity ?? lockedMaterial.Quantity;

      var formattedNote = ComposeReturnNote(issueTags, note, [], nextQuantity, lockedMaterial.TargetQuantity);

      ulong correctionId;
      await using (var insertCmd = Command(c, t, """
        INSERT INTO material_returns (
          organization_id, material_id, action_id, returned_by_user_id,
          previous_status, previous_quantity, status, returned_quantity,
          issue_tags_json, note, missing_child_names_json, correction_reason, revision
        )
        VALUES (
          @org, @material, @action, @actor,
          @prevStatus, @prevQty, @status, @returnedQty,
          @tags, @note, '[]', @reason, 1
        );
        """,
        ("@org", orgId),
        ("@material", original.MaterialId),
        ("@action", (object?)original.ActionId ?? DBNull.Value),
        ("@actor", actorId),
        ("@prevStatus", original.Status),
        ("@prevQty", original.ReturnedQuantity ?? lockedMaterial.Quantity),
        ("@status", status),
        ("@returnedQty", (object?)request.ReturnedQuantity ?? DBNull.Value),
        ("@tags", JsonSerializer.Serialize(issueTags)),
        ("@note", formattedNote),
        ("@reason", reason)))
      {
        await insertCmd.ExecuteNonQueryAsync(ct);
        correctionId = checked((ulong)insertCmd.LastInsertedId);
      }

      await using (var markCmd = Command(c, t, """
        UPDATE material_returns
        SET corrected_by_return_id = @correctionId,
            correction_reason = @reason,
            corrected_at = CURRENT_TIMESTAMP(6),
            revision = revision + 1
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", returnId),
        ("@correctionId", correctionId),
        ("@reason", reason)))
      {
        await markCmd.ExecuteNonQueryAsync(ct);
      }

      // Only overwrite current material state if the corrected record was the latest active return.
      ulong? latestReturnId = null;
      await using (var latestCmd = Command(c, t, """
        SELECT id
        FROM material_returns
        WHERE organization_id = @org
          AND material_id = @material
          AND archived_at IS NULL
        ORDER BY id DESC
        LIMIT 1;
        """, ("@org", orgId), ("@material", original.MaterialId)))
      {
        var scalar = await latestCmd.ExecuteScalarAsync(ct);
        if (scalar is not null && scalar is not DBNull)
          latestReturnId = Convert.ToUInt64(scalar);
      }

      if (latestReturnId == correctionId)
      {
        await using var updateMaterialCmd = Command(c, t, """
          UPDATE materials
          SET status = @status,
              quantity = @quantity,
              revision = revision + 1
          WHERE organization_id = @org
            AND id = @id
            AND archived_at IS NULL;
          """,
          ("@org", orgId),
          ("@id", original.MaterialId),
          // Wer nur Menge oder Notiz korrigiert, ändert den heutigen Zustand nicht.
          ("@status", status == original.Status ? lockedMaterial.Status : status),
          ("@quantity", nextQuantity));
        await updateMaterialCmd.ExecuteNonQueryAsync(ct);

        if (original.Status == "Im Lager" && status != "Im Lager")
          await DamageLogbook.CreateAsync(
            c, t, orgId, original.MaterialId, actorId, original.ActionId, correctionId, null, status, formattedNote, null, ct);
      }

      await AuditAsync(c, t, actorId, orgId, "MaterialReturn.correct", "material_return",
        returnId.ToString(CultureInfo.InvariantCulture),
        new
        {
          correctionId = correctionId.ToString(CultureInfo.InvariantCulture),
          materialId = original.MaterialId,
          reason,
          previousStatus = original.Status,
          status,
        }, ct);

      var entry = await ReadReturnByIdAsync(c, t, orgId, correctionId, ct);
      var updatedMaterial = await ReadMaterialWithChildrenAsync(c, t, orgId, original.MaterialId, ct);
      return new CreateMaterialReturnResponse(entry, updatedMaterial, null);
    }, ct);

  // Nimmt die eigene Rückgabe samt dabei gemeldetem Mangel zurück. Das Material gilt danach wieder als offen.
  public Task<UndoMaterialReturnResponse> UndoReturnAsync(
    ulong actorId,
    ulong orgId,
    ulong returnId,
    UndoMaterialReturnRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Scanner, granted =>
    {
      RequirePermission(granted, "Material.view");
      RequirePermission(granted, "QRCode.scan");
    }, async (c, t, _) =>
    {
      if (returnId == 0 || !request.ExpectedRevision.HasValue || request.ExpectedRevision.Value == 0)
        throw new AppException(400, "INVALID_RETURN_UNDO", "Ungültige Rückgabe-ID oder Version.");

      uint materialId;
      ulong? actionId;
      string previousStatus, status;
      uint previousQuantity, returnedQuantity;
      bool isLatest;
      await using (var cmd = Command(c, t, """
        SELECT r.material_id, r.action_id, r.returned_by_user_id, r.previous_status, r.previous_quantity,
               r.status, r.returned_quantity, r.revision,
               r.corrected_by_return_id IS NOT NULL OR r.correction_reason IS NOT NULL,
               r.returned_at >= CURRENT_TIMESTAMP(6) - INTERVAL @hours HOUR,
               NOT EXISTS (
                 SELECT 1 FROM material_returns n
                 WHERE n.organization_id = r.organization_id AND n.material_id = r.material_id
                   AND n.id > r.id AND n.archived_at IS NULL
               )
        FROM material_returns r
        WHERE r.organization_id = @org AND r.id = @id AND r.archived_at IS NULL
        FOR UPDATE;
        """, ("@org", orgId), ("@id", returnId), ("@hours", ScannerDamageValidation.UndoHours)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw new AppException(404, "MATERIAL_RETURN_NOT_FOUND", "Der Rückgabeeintrag wurde nicht gefunden.");
        if (reader.IsDBNull(2) || reader.GetUInt64(2) != actorId)
          throw new AppException(403, "ACCESS_DENIED", "Du kannst nur eigene Rückgaben rückgängig machen.");
        if (Convert.ToInt32(reader.GetValue(8), CultureInfo.InvariantCulture) == 1)
          throw new AppException(409, "RETURN_ALREADY_CORRECTED", "Diese Rückgabe wurde schon korrigiert.");
        if (reader.GetUInt32(7) != request.ExpectedRevision.Value)
          throw new AppException(409, "RETURN_REVISION_CONFLICT", "Der Rückgabeeintrag wurde zwischenzeitlich geändert. Bitte lade den Verlauf neu.");
        if (Convert.ToInt32(reader.GetValue(9), CultureInfo.InvariantCulture) != 1)
          throw new AppException(409, "RETURN_UNDO_EXPIRED", $"Rückgaben lassen sich nur {ScannerDamageValidation.UndoHours} Stunden lang rückgängig machen.");
        materialId = reader.GetUInt32(0);
        actionId = reader.IsDBNull(1) ? null : reader.GetUInt64(1);
        previousStatus = reader.GetString(3);
        previousQuantity = reader.GetUInt32(4);
        status = reader.GetString(5);
        returnedQuantity = reader.IsDBNull(6) ? previousQuantity : reader.GetUInt32(6);
        isLatest = Convert.ToInt32(reader.GetValue(10), CultureInfo.InvariantCulture) == 1;
      }

      var material = await LockMaterialWithoutRevisionAsync(c, t, orgId, materialId, ct);
      var damageId = await ArchiveReturnDamageAsync(c, t, orgId, returnId, ct);
      await DamageLogbook.ArchiveEntriesAsync(c, t, orgId, damageId, returnId, ct);

      await using (var archiveCmd = Command(c, t, """
        UPDATE material_returns
        SET archived_at = CURRENT_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id;
        """, ("@org", orgId), ("@id", returnId)))
      {
        await archiveCmd.ExecuteNonQueryAsync(ct);
      }

      // Nach einer neueren Rückgabe gilt deren Zustand. Was seitdem von Hand geändert wurde, bleibt.
      if (isLatest)
      {
        var keptReportedIssue = previousStatus == "Außer Haus"
          && ScannerDamageValidation.IssueMaterialStatuses.Contains(material.Status)
          && await KeepIssueStatusAsync(c, t, orgId, materialId, "Im Lager", ct) == material.Status;
        await using var updateCmd = Command(c, t, """
          UPDATE materials
          SET status = @status, quantity = @quantity, revision = revision + 1
          WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
          """,
          ("@org", orgId),
          ("@id", materialId),
          ("@status", material.Status == status || keptReportedIssue ? previousStatus : material.Status),
          ("@quantity", material.Quantity == returnedQuantity ? previousQuantity : material.Quantity));
        await updateCmd.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "MaterialReturn.undo", "material_return",
        returnId.ToString(CultureInfo.InvariantCulture),
        new
        {
          materialId,
          actionId = actionId?.ToString(CultureInfo.InvariantCulture),
          status,
          damageReportId = damageId?.ToString(CultureInfo.InvariantCulture),
        }, ct);

      var action = actionId.HasValue
        ? ActionReturnOverview.Summarize(
            await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, actionId: actionId)).SingleOrDefault()
        : null;
      var updatedMaterial = await ReadMaterialWithChildrenAsync(c, t, orgId, materialId, ct);
      return new UndoMaterialReturnResponse(
        updatedMaterial with { Actions = await LoadOpenActionsAsync(c, t, actorId, orgId, materialId, ct) },
        action,
        damageId?.ToString(CultureInfo.InvariantCulture));
    }, ct);

  // Nimmt die eigene, noch unbearbeitete Meldung zurück. Dafür genügt das Recht, mit dem sie entstanden ist.
  public Task<uint> UndoDamageAsync(
    ulong actorId,
    ulong orgId,
    ulong damageId,
    UndoDamageReportRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.create");
    }, async (c, t, granted) =>
    {
      if (damageId == 0 || !request.ExpectedRevision.HasValue || request.ExpectedRevision.Value == 0)
        throw new AppException(400, "INVALID_DAMAGE_UNDO", "Ungültige Schadens-ID oder Version.");
      var previousStatus = request.PreviousMaterialStatus is null
        ? null
        : ScannerDamageValidation.ValidateMaterialStatus(request.PreviousMaterialStatus);
      if (previousStatus is not null && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung, den Materialstatus zu ändern.");

      var current = await LockDamageAsync(c, t, orgId, damageId, request.ExpectedRevision.Value, ct);
      if (current.ReportedByUserId != actorId)
        throw new AppException(403, "ACCESS_DENIED", "Du kannst nur eigene Meldungen rückgängig machen.");
      if (current.RepairStatus != "open" || current.Revision != 1)
        throw new AppException(409, "DAMAGE_IN_PROGRESS", "Der Mangel wird schon bearbeitet.");

      await using (var checkCmd = Command(c, t, """
        SELECT return_id IS NULL AND created_at >= CURRENT_TIMESTAMP(6) - INTERVAL @hours HOUR
        FROM damage_reports WHERE organization_id = @org AND id = @id;
        """, ("@org", orgId), ("@id", damageId), ("@hours", ScannerDamageValidation.UndoHours)))
      {
        if (Convert.ToInt32(await checkCmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) != 1)
          throw new AppException(409, "DAMAGE_UNDO_EXPIRED", "Diese Meldung lässt sich nicht mehr rückgängig machen.");
      }

      await ArchiveDamageRowAsync(c, t, orgId, damageId, ct);
      if (previousStatus is not null)
      {
        await using var materialCmd = Command(c, t, """
          UPDATE materials
          SET status = @previous, revision = revision + 1
          WHERE organization_id = @org AND id = @id AND status = @reported AND archived_at IS NULL;
          """, ("@org", orgId), ("@id", current.MaterialId), ("@previous", previousStatus), ("@reported", current.MaterialStatus));
        await materialCmd.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "Damage.undo", "damage_report",
        damageId.ToString(CultureInfo.InvariantCulture),
        new { materialId = current.MaterialId, title = current.Title }, ct);
      return current.MaterialId;
    }, ct);

  // --------------------------------------------------
  // Damages: Reports, repair statuses & photos
  // --------------------------------------------------

  public Task<DamageReportPageDto> GetDamagesAsync(
    ulong actorId,
    ulong orgId,
    string? repairStatus,
    uint? materialId,
    ulong? actionId,
    ulong? beforeId,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.view");
    }, async (c, t, _) =>
    {
      string? validatedStatus = null;
      if (!string.IsNullOrWhiteSpace(repairStatus))
        validatedStatus = ScannerDamageValidation.ValidateRepairStatus(repairStatus);

      await using var cmd = Command(c, t, """
        SELECT
          d.id,
          d.organization_id,
          d.material_id,
          m.name,
          m.inventory_number,
          m.location,
          m.category,
          m.quantity,
          m.target_quantity,
          m.status,
          m.revision,
          d.return_id,
          d.action_id,
          d.reported_by_user_id,
          CONCAT_WS(' ', ru.firstname, ru.lastname) AS reported_by_name,
          d.assigned_to_user_id,
          CONCAT_WS(' ', au.firstname, au.lastname) AS assigned_to_name,
          d.title,
          d.description,
          d.material_status,
          d.issue_tags_json,
          d.repair_status,
          d.resolution_note,
          d.resolved_by_user_id,
          CONCAT_WS(' ', rsu.firstname, rsu.lastname) AS resolved_by_name,
          d.resolved_at,
          d.revision,
          d.created_at,
          d.updated_at
        FROM damage_reports d
        JOIN materials m ON m.organization_id = d.organization_id AND m.id = d.material_id
        LEFT JOIN users ru ON ru.id = d.reported_by_user_id
        LEFT JOIN users au ON au.id = d.assigned_to_user_id
        LEFT JOIN users rsu ON rsu.id = d.resolved_by_user_id
        WHERE d.organization_id = @org
          AND d.archived_at IS NULL
          AND (@repairStatus IS NULL OR d.repair_status = @repairStatus)
          AND (@materialId IS NULL OR d.material_id = @materialId)
          AND (@actionId IS NULL OR d.action_id = @actionId)
          AND (@beforeId IS NULL OR d.id < @beforeId)
        ORDER BY d.id DESC
        LIMIT 101;
        """,
        ("@org", orgId),
        ("@repairStatus", (object?)validatedStatus ?? DBNull.Value),
        ("@materialId", (object?)materialId ?? DBNull.Value),
        ("@actionId", (object?)actionId ?? DBNull.Value),
        ("@beforeId", (object?)beforeId ?? DBNull.Value));

      var items = new List<DamageReportDto>();
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          items.Add(MapDamageRow(reader));
      }

      var hasMore = items.Count > PageSize;
      if (hasMore) items.RemoveAt(PageSize);

      if (items.Count > 0)
      {
        var reportIds = items.Select(i => ulong.Parse(i.Id, CultureInfo.InvariantCulture)).ToList();
        var photosByReport = await LoadPhotosByReportAsync(c, t, orgId, reportIds, ct);
        for (var i = 0; i < items.Count; i++)
        {
          var item = items[i];
          if (photosByReport.TryGetValue(item.Id, out var photos))
            items[i] = item with { Photos = photos };
        }
      }

      return new DamageReportPageDto(
        orgId.ToString(CultureInfo.InvariantCulture),
        items,
        hasMore ? items[^1].Id : null);
    }, ct);

  public Task<DamageReportDto> CreateDamageAsync(
    ulong actorId,
    ulong orgId,
    CreateDamageReportRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.create");
    }, async (c, t, granted) =>
    {
      if (!request.MaterialId.HasValue || request.MaterialId.Value == 0)
        throw new AppException(400, "INVALID_MATERIAL", "Ungültige Material-ID.");

      var materialId = request.MaterialId.Value;
      var actionId = ScannerDamageValidation.ParseOptionalBigIntId(request.ActionId, "Aktions-ID");
      var returnId = ScannerDamageValidation.ParseOptionalBigIntId(request.ReturnId, "Rückgabe-ID");
      var title = ScannerDamageValidation.ValidateTitle(request.Title);
      var description = ScannerDamageValidation.ValidateNote(request.Description);
      var materialStatus = ScannerDamageValidation.ValidateMaterialStatus(request.MaterialStatus ?? "Beschädigt");
      var issueTags = ScannerDamageValidation.ValidateIssueTags(request.IssueTags);
      var photos = ScannerDamageValidation.ValidatePhotos(request.Photos);

      if (request.UpdateMaterialStatus == true && !HasPermission(granted, "Material.edit"))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung, den Materialstatus zu ändern.");

      await LockMaterialWithoutRevisionAsync(c, t, orgId, materialId, ct);

      if (actionId.HasValue && await ActionAccess.CanAccessAsync(c, t, actorId, orgId, actionId.Value, ct) is null)
        throw new AppException(400, "INVALID_ACTION", "Die angegebene Aktion gibt es nicht.");

      if (returnId.HasValue)
      {
        await using var checkReturn = Command(c, t, """
          SELECT 1
          FROM material_returns
          WHERE organization_id = @org
            AND id = @id
            AND material_id = @material
            AND archived_at IS NULL;
          """, ("@org", orgId), ("@id", returnId.Value), ("@material", materialId));
        if (await checkReturn.ExecuteScalarAsync(ct) is null)
          throw new AppException(400, "INVALID_RETURN_ID", "Die angegebene Rückgabe gehört nicht zu diesem Material.");
      }

      var damageId = await InsertDamageReportAsync(
        c, t, actorId, orgId, materialId, returnId, actionId,
        title, description, materialStatus, issueTags, photos, ct);

      if (request.UpdateMaterialStatus == true)
      {
        await using var updateMaterialCmd = Command(c, t, """
          UPDATE materials
          SET status = @status,
              revision = revision + 1
          WHERE organization_id = @org
            AND id = @id
            AND archived_at IS NULL;
          """, ("@org", orgId), ("@id", materialId), ("@status", materialStatus));
        await updateMaterialCmd.ExecuteNonQueryAsync(ct);
      }

      return await ReadDamageReportByIdAsync(c, t, orgId, damageId, ct);
    }, ct);

  public Task<DamageReportDto> UpdateDamageAsync(
    ulong actorId,
    ulong orgId,
    ulong damageId,
    UpdateDamageReportRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.view");
    }, async (c, t, granted) =>
    {
      if (damageId == 0 || !request.Revision.HasValue || request.Revision.Value == 0)
        throw new AppException(400, "INVALID_DAMAGE_UPDATE", "Ungültige Schadens-ID oder Version.");

      var current = await LockDamageAsync(c, t, orgId, damageId, request.Revision.Value, ct);
      var isOwner = current.ReportedByUserId.HasValue && current.ReportedByUserId.Value == actorId;
      if (!HasPermission(granted, "Damage.edit") && !(isOwner && HasPermission(granted, "Damage.edit.own")))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Schadensmeldungen bearbeiten.");

      var title = ScannerDamageValidation.ValidateTitle(request.Title ?? current.Title);
      var description = ScannerDamageValidation.ValidateNote(request.Description ?? current.Description);
      var materialStatus = request.MaterialStatus is null
        ? current.MaterialStatus
        : ScannerDamageValidation.ValidateMaterialStatus(request.MaterialStatus);
      var issueTags = request.IssueTags is null
        ? current.IssueTags
        : ScannerDamageValidation.ValidateIssueTags(request.IssueTags);

      var removeIds = (request.RemovePhotoIds ?? [])
        .Select(id => ScannerDamageValidation.ParseRequiredBigIntId(id, "Foto-ID"))
        .Distinct()
        .ToList();

      int existingPhotoCount;
      await using (var countCmd = Command(c, t, """
        SELECT COUNT(*)
        FROM damage_report_photos
        WHERE organization_id = @org
          AND damage_report_id = @report
          AND archived_at IS NULL;
        """, ("@org", orgId), ("@report", damageId)))
      {
        existingPhotoCount = Convert.ToInt32(await countCmd.ExecuteScalarAsync(ct));
      }

      if (removeIds.Count > 0)
      {
        var removeParams = removeIds.Select((id, idx) => ($"@p{idx}", (object)id)).ToList();
        var placeholders = string.Join(",", removeParams.Select(p => p.Item1));
        removeParams.Add(("@org", orgId));
        removeParams.Add(("@report", damageId));
        await using var removeCmd = Command(c, t,
          $"UPDATE damage_report_photos SET archived_at = CURRENT_TIMESTAMP(6) WHERE organization_id = @org AND damage_report_id = @report AND archived_at IS NULL AND id IN ({placeholders});",
          removeParams.ToArray());
        var removed = await removeCmd.ExecuteNonQueryAsync(ct);
        existingPhotoCount = Math.Max(0, existingPhotoCount - removed);
      }

      var addPhotos = ScannerDamageValidation.ValidatePhotos(request.AddPhotos, existingPhotoCount);
      await InsertDamagePhotosAsync(c, t, actorId, orgId, damageId, addPhotos, ct);

      await using (var updateCmd = Command(c, t, """
        UPDATE damage_reports
        SET title = @title,
            description = @description,
            material_status = @materialStatus,
            issue_tags_json = @tags,
            revision = revision + 1
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", damageId),
        ("@title", title),
        ("@description", description),
        ("@materialStatus", materialStatus),
        ("@tags", JsonSerializer.Serialize(issueTags))))
      {
        await updateCmd.ExecuteNonQueryAsync(ct);
      }

      await AuditAsync(c, t, actorId, orgId, "Damage.edit", "damage_report",
        damageId.ToString(CultureInfo.InvariantCulture),
        new { title, materialStatus, issueTags, addedPhotos = addPhotos.Count, removedPhotos = removeIds.Count }, ct);

      return await ReadDamageReportByIdAsync(c, t, orgId, damageId, ct);
    }, ct);

  public Task<DamageReportDto> UpdateDamageStatusAsync(
    ulong actorId,
    ulong orgId,
    ulong damageId,
    UpdateDamageStatusRequest request,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.view");
    }, async (c, t, granted) =>
    {
      if (damageId == 0 || !request.Revision.HasValue || request.Revision.Value == 0)
        throw new AppException(400, "INVALID_DAMAGE_STATUS", "Ungültige Schadens-ID oder Version.");

      var nextRepairStatus = ScannerDamageValidation.ValidateRepairStatus(request.RepairStatus);
      var resolutionNote = request.ResolutionNote is null
        ? null
        : ScannerDamageValidation.ValidateNote(request.ResolutionNote, fieldLabel: "Abschlussnotiz");

      var current = await LockDamageAsync(c, t, orgId, damageId, request.Revision.Value, ct);
      var isOwner = current.ReportedByUserId.HasValue && current.ReportedByUserId.Value == actorId;

      if (nextRepairStatus == "resolved")
      {
        RequirePermission(granted, "Damage.resolve");
      }
      else if (current.RepairStatus == "resolved")
      {
        RequirePermission(granted, "Damage.reopen");
      }
      else if (!HasPermission(granted, "Damage.edit")
               && !HasPermission(granted, "Damage.resolve")
               && !(isOwner && HasPermission(granted, "Damage.edit.own")))
      {
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung, den Reparaturstatus zu ändern.");
      }

      string? nextMaterialStatus = null;
      if (request.UpdateMaterialStatus == true)
      {
        nextMaterialStatus = request.MaterialStatus is not null
          ? ScannerDamageValidation.ValidateMaterialStatus(request.MaterialStatus)
          : nextRepairStatus switch
          {
            "resolved" => "Im Lager",
            "in_repair" => "In Reparatur",
            _ => current.MaterialStatus,
          };

        // Wer Schäden beheben darf, darf das Material nur zurück ins Lager setzen.
        var returnsToStock = nextRepairStatus == "resolved" && nextMaterialStatus == "Im Lager";
        if (!returnsToStock && !HasPermission(granted, "Material.edit"))
          throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung, den Materialstatus zu ändern.");
      }

      await using (var updateCmd = Command(c, t, """
        UPDATE damage_reports
        SET repair_status = @repairStatus,
            resolution_note = CASE
              WHEN @repairStatus = 'resolved' THEN COALESCE(@resolutionNote, resolution_note)
              ELSE NULL
            END,
            resolved_by_user_id = CASE
              WHEN @repairStatus = 'resolved' THEN @actor
              ELSE NULL
            END,
            resolved_at = CASE
              WHEN @repairStatus = 'resolved' THEN COALESCE(resolved_at, CURRENT_TIMESTAMP(6))
              ELSE NULL
            END,
            revision = revision + 1
        WHERE organization_id = @org
          AND id = @id
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@id", damageId),
        ("@repairStatus", nextRepairStatus),
        ("@resolutionNote", (object?)resolutionNote ?? DBNull.Value),
        ("@actor", actorId)))
      {
        await updateCmd.ExecuteNonQueryAsync(ct);
      }

      if (nextMaterialStatus is not null)
      {
        if (nextMaterialStatus == "Im Lager")
        {
          await using var restoreCmd = Command(c, t, """
            UPDATE materials
            SET status = @status,
                quantity = CASE
                  WHEN target_quantity IS NOT NULL AND quantity < target_quantity THEN target_quantity
                  ELSE quantity
                END,
                revision = revision + 1
            WHERE organization_id = @org
              AND id = @id
              AND archived_at IS NULL;
            """, ("@org", orgId), ("@id", current.MaterialId), ("@status", nextMaterialStatus));
          await restoreCmd.ExecuteNonQueryAsync(ct);
        }
        else
        {
          await using var statusCmd = Command(c, t, """
            UPDATE materials
            SET status = @status,
                revision = revision + 1
            WHERE organization_id = @org
              AND id = @id
              AND archived_at IS NULL;
            """, ("@org", orgId), ("@id", current.MaterialId), ("@status", nextMaterialStatus));
          await statusCmd.ExecuteNonQueryAsync(ct);
        }
      }

      await DamageLogbook.SetEntryResolvedAsync(c, t, orgId, damageId, nextRepairStatus == "resolved", ct);

      var auditAction = nextRepairStatus == "resolved"
        ? "Damage.resolve"
        : current.RepairStatus == "resolved"
          ? "Damage.reopen"
          : "Damage.edit";

      await AuditAsync(c, t, actorId, orgId, auditAction, "damage_report",
        damageId.ToString(CultureInfo.InvariantCulture),
        new
        {
          previousRepairStatus = current.RepairStatus,
          repairStatus = nextRepairStatus,
          materialStatus = nextMaterialStatus,
        }, ct);

      return await ReadDamageReportByIdAsync(c, t, orgId, damageId, ct);
    }, ct);

  public Task ArchiveDamageAsync(
    ulong actorId,
    ulong orgId,
    ulong damageId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.view");
    }, async (c, t, granted) =>
    {
      if (damageId == 0 || revision == 0)
        throw new AppException(400, "INVALID_DAMAGE_DELETE", "Ungültige Schadens-ID oder Version.");

      var current = await LockDamageAsync(c, t, orgId, damageId, revision, ct);
      var isOwner = current.ReportedByUserId.HasValue && current.ReportedByUserId.Value == actorId;
      if (!HasPermission(granted, "Damage.delete") && !(isOwner && HasPermission(granted, "Damage.delete.own")))
        throw new AppException(403, "ACCESS_DENIED", "Du darfst nur eigene Schadensmeldungen löschen.");

      await ArchiveDamageRowAsync(c, t, orgId, damageId, ct);

      await AuditAsync(c, t, actorId, orgId, "Damage.delete", "damage_report",
        damageId.ToString(CultureInfo.InvariantCulture),
        new { materialId = current.MaterialId, title = current.Title }, ct);

      return true;
    }, ct);

  public Task<DamagePhotoDownload> GetPhotoAsync(
    ulong actorId,
    ulong orgId,
    ulong photoId,
    CancellationToken ct = default
  ) =>
    ExecuteModuleAsync(actorId, orgId, OrganizationModulePolicy.Damages, granted =>
    {
      RequirePermission(granted, "Damage.view");
    }, async (c, t, _) =>
    {
      await using var cmd = Command(c, t, """
        SELECT p.file_name, p.content_type, p.content
        FROM damage_report_photos p
        JOIN damage_reports d
          ON d.organization_id = p.organization_id
         AND d.id = p.damage_report_id
        WHERE p.organization_id = @org
          AND p.id = @id
          AND p.archived_at IS NULL
          AND d.archived_at IS NULL;
        """, ("@org", orgId), ("@id", photoId));

      await using var reader = await cmd.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "PHOTO_NOT_FOUND", "Das Foto wurde nicht gefunden.");

      var contentType = reader.GetString(1);
      if (!ScannerDamageValidation.AllowedPhotoMimeTypes.Contains(contentType))
        throw new AppException(415, "INVALID_PHOTO_TYPE", "Ungültiges Bildformat.");

      var content = (byte[])reader[2];
      return new DamagePhotoDownload(reader.GetString(0), contentType, content);
    }, ct);

  // --------------------------------------------------
  // Shared org-locked execution & helpers
  // --------------------------------------------------

  private async Task<T> ExecuteModuleAsync<T>(
    ulong actorId,
    ulong orgId,
    int moduleFlag,
    Action<HashSet<string>> checkPermissions,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> operation,
    CancellationToken ct
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await using (var cmd = Command(c, t, """
      SELECT disabled_modules
      FROM organizations
      WHERE id = @org AND status = 'active'
      FOR UPDATE;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & moduleFlag) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
    }

    var granted = new HashSet<string>(StringComparer.Ordinal);
    await using (var cmd = Command(c, t, """
      SELECT p.permission_key
      FROM effective_organization_permissions p
      JOIN users u ON u.id = p.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE p.organization_id = @org AND p.user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) granted.Add(reader.GetString(0));
    }

    checkPermissions(granted);
    var result = await operation(c, t, granted);
    await t.CommitAsync(ct);
    return result;
  }

  private static async Task<bool> IsModuleEnabledAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    int moduleFlag,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT disabled_modules
      FROM organizations
      WHERE id = @org AND status = 'active';
      """, ("@org", orgId));
    var mask = await cmd.ExecuteScalarAsync(ct);
    return mask is not null && mask is not DBNull && (Convert.ToInt32(mask) & moduleFlag) == 0;
  }

  private static bool HasPermission(HashSet<string> granted, string permission)
  {
    var sep = permission.IndexOf('.');
    var wildcard = sep > 0 ? $"{permission[..sep]}.all" : permission;
    return granted.Contains(permission) || granted.Contains(wildcard);
  }

  private static void RequirePermission(HashSet<string> granted, string permission)
  {
    if (!HasPermission(granted, permission))
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");
  }

  private sealed record LockedMaterialRow(
    string Name,
    uint Quantity,
    uint? TargetQuantity,
    string Status,
    string? QrCode,
    uint Revision
  );

  private static async Task<LockedMaterialRow> LockMaterialAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    uint expectedRevision,
    CancellationToken ct
  )
  {
    var row = await LockMaterialWithoutRevisionAsync(c, t, orgId, materialId, ct);
    if (row.Revision != expectedRevision)
      throw new AppException(409, "MATERIAL_REVISION_CONFLICT",
        "Das Material wurde zwischenzeitlich geändert. Bitte lade es erneut.");
    return row;
  }

  private static async Task<LockedMaterialRow> LockMaterialWithoutRevisionAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT name, quantity, target_quantity, status, qr_code, revision
      FROM materials
      WHERE organization_id = @org
        AND id = @id
        AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@id", materialId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
    return new LockedMaterialRow(
      reader.GetString(0),
      reader.GetUInt32(1),
      reader.IsDBNull(2) ? null : reader.GetUInt32(2),
      reader.GetString(3),
      reader.IsDBNull(4) ? null : reader.GetString(4),
      reader.GetUInt32(5));
  }

  private static async Task<List<ScannerActionDto>> LoadOpenActionsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, uint materialId, CancellationToken ct
  )
  {
    if (!await IsModuleEnabledAsync(c, t, orgId, OrganizationModulePolicy.Actions, ct)) return [];
    var open = (await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, materialId: materialId))
      .Where(row => !row.Returned).Select(row => row.ActionId).ToList();

    // Der Stand zählt alle Teile der Aktion, nicht nur das gescannte.
    var actions = new List<ScannerActionDto>(open.Count);
    foreach (var actionId in open)
      actions.AddRange(ActionReturnOverview.Summarize(
        await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, actionId: actionId)));
    return actions;
  }

  // Eine einzige offene Aktion ordnet der Server selbst zu, bei mehreren muss die Person wählen.
  private static async Task<ulong?> ResolveReturnActionAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, uint materialId, ulong? requested, CancellationToken ct
  )
  {
    var open = await IsModuleEnabledAsync(c, t, orgId, OrganizationModulePolicy.Actions, ct)
      ? (await ActionReturnOverview.LoadAsync(c, t, actorId, orgId, ct, materialId: materialId))
        .Where(row => !row.Returned).Select(row => row.ActionId).ToList()
      : [];
    if (requested.HasValue)
      return open.Contains(requested.Value)
        ? requested
        : throw new AppException(409, "RETURN_ACTION_NOT_OPEN",
          "Das Material ist bei dieser Aktion nicht mehr offen. Bitte scanne es erneut.");
    if (open.Count > 1)
      throw new AppException(409, "RETURN_ACTION_REQUIRED", "Das Material gehört zu mehreren Aktionen. Bitte wähle eine aus.");
    return open.Count == 1 ? open[0] : null;
  }

  // Eine Meldung, um die sich schon jemand kümmert, verschwindet nicht mit der Rückgabe.
  private static async Task<ulong?> ArchiveReturnDamageAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong returnId, CancellationToken ct
  )
  {
    ulong damageId;
    await using (var cmd = Command(c, t, """
      SELECT id, repair_status, revision
      FROM damage_reports
      WHERE organization_id = @org AND return_id = @return AND archived_at IS NULL
      ORDER BY id DESC LIMIT 1
      FOR UPDATE;
      """, ("@org", orgId), ("@return", returnId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct)) return null;
      if (reader.GetString(1) != "open" || reader.GetUInt32(2) != 1)
        throw new AppException(409, "DAMAGE_IN_PROGRESS", "Der dabei gemeldete Mangel wird schon bearbeitet.");
      damageId = reader.GetUInt64(0);
    }
    await ArchiveDamageRowAsync(c, t, orgId, damageId, ct);
    return damageId;
  }

  private static async Task ArchiveDamageRowAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong damageId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      UPDATE damage_reports
      SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", damageId));
    await cmd.ExecuteNonQueryAsync(ct);
    await DamageLogbook.ArchiveEntriesAsync(c, t, orgId, damageId, null, ct);
  }

  // „Zurückgeben“ ohne neuen Mangel behebt keinen bekannten. Unterwegs gemeldete Mängel stehen nur in der Meldung.
  private static async Task<string> KeepIssueStatusAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, uint materialId, string currentStatus, CancellationToken ct
  )
  {
    if (ScannerDamageValidation.IssueMaterialStatuses.Contains(currentStatus)) return currentStatus;
    var reported = (await LoadKnownDamagesAsync(c, t, orgId, materialId, ct))
      .Select(damage => damage.MaterialStatus)
      .FirstOrDefault(ScannerDamageValidation.IssueMaterialStatuses.Contains);
    return reported ?? "Im Lager";
  }

  private static async Task<List<ScannerKnownDamageDto>> LoadKnownDamagesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, uint materialId, CancellationToken ct
  )
  {
    var damages = new List<ScannerKnownDamageDto>();
    await using var cmd = Command(c, t, """
      SELECT id, material_status, issue_tags_json, description
      FROM damage_reports
      WHERE organization_id = @org
        AND material_id = @material
        AND repair_status <> 'resolved'
        AND archived_at IS NULL
      ORDER BY id DESC;
      """, ("@org", orgId), ("@material", materialId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      damages.Add(new ScannerKnownDamageDto(
        reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
        reader.GetString(1),
        ReadStringList(reader.IsDBNull(2) ? null : reader.GetString(2)),
        reader.GetString(3)));
    return damages;
  }

  private sealed record LockedReturnRow(
    uint MaterialId,
    ulong? ActionId,
    ulong? ReturnedByUserId,
    string PreviousStatus,
    uint PreviousQuantity,
    string Status,
    uint? ReturnedQuantity,
    uint Revision,
    ulong? CorrectedByReturnId
  );

  private sealed record LockedDamageRow(
    uint MaterialId,
    ulong? ReportedByUserId,
    string Title,
    string Description,
    string MaterialStatus,
    List<string> IssueTags,
    string RepairStatus,
    uint Revision
  );

  private static async Task<LockedDamageRow> LockDamageAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong damageId,
    uint expectedRevision,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT material_id, reported_by_user_id, title, description, material_status, issue_tags_json, repair_status, revision
      FROM damage_reports
      WHERE organization_id = @org
        AND id = @id
        AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@id", damageId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "DAMAGE_NOT_FOUND", "Die Schadensmeldung wurde nicht gefunden.");

    var revision = reader.GetUInt32(7);
    if (revision != expectedRevision)
      throw new AppException(409, "DAMAGE_REVISION_CONFLICT",
        "Die Schadensmeldung wurde zwischenzeitlich geändert. Bitte lade sie erneut.");

    return new LockedDamageRow(
      reader.GetUInt32(0),
      reader.IsDBNull(1) ? null : reader.GetUInt64(1),
      reader.GetString(2),
      reader.GetString(3),
      reader.GetString(4),
      ReadStringList(reader.IsDBNull(5) ? null : reader.GetString(5)),
      reader.GetString(6),
      revision);
  }

  private static async Task<ulong> InsertDamageReportAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    uint materialId,
    ulong? returnId,
    ulong? actionId,
    string title,
    string description,
    string materialStatus,
    List<string> issueTags,
    List<ValidatedDamagePhoto> photos,
    CancellationToken ct
  )
  {
    ulong damageId;
    await using (var cmd = Command(c, t, """
      INSERT INTO damage_reports (
        organization_id, material_id, return_id, action_id, reported_by_user_id,
        title, description, material_status, issue_tags_json, repair_status, revision
      )
      VALUES (
        @org, @material, @returnId, @actionId, @actor,
        @title, @description, @materialStatus, @tags, 'open', 1
      );
      """,
      ("@org", orgId),
      ("@material", materialId),
      ("@returnId", (object?)returnId ?? DBNull.Value),
      ("@actionId", (object?)actionId ?? DBNull.Value),
      ("@actor", actorId),
      ("@title", title),
      ("@description", description),
      ("@materialStatus", materialStatus),
      ("@tags", JsonSerializer.Serialize(issueTags))))
    {
      await cmd.ExecuteNonQueryAsync(ct);
      damageId = checked((ulong)cmd.LastInsertedId);
    }

    await InsertDamagePhotosAsync(c, t, actorId, orgId, damageId, photos, ct);
    await DamageLogbook.CreateAsync(
      c, t, orgId, materialId, actorId, actionId, returnId, damageId, materialStatus,
      description, photos.FirstOrDefault(), ct);

    await AuditAsync(c, t, actorId, orgId, "Damage.create", "damage_report",
      damageId.ToString(CultureInfo.InvariantCulture),
      new
      {
        materialId,
        returnId = returnId?.ToString(CultureInfo.InvariantCulture),
        actionId = actionId?.ToString(CultureInfo.InvariantCulture),
        materialStatus,
        photoCount = photos.Count,
      }, ct);

    return damageId;
  }

  private static async Task InsertDamagePhotosAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    ulong damageId,
    List<ValidatedDamagePhoto> photos,
    CancellationToken ct
  )
  {
    foreach (var photo in photos)
    {
      await using var cmd = Command(c, t, """
        INSERT INTO damage_report_photos (
          organization_id, damage_report_id, uploaded_by_user_id,
          file_name, content_type, size_bytes, content
        )
        VALUES (@org, @report, @actor, @fileName, @contentType, @sizeBytes, @content);
        """,
        ("@org", orgId),
        ("@report", damageId),
        ("@actor", actorId),
        ("@fileName", photo.FileName),
        ("@contentType", photo.ContentType),
        ("@sizeBytes", (uint)photo.Content.Length),
        ("@content", photo.Content));
      await cmd.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task<ScannerMaterialDto> ReadMaterialWithChildrenAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    CancellationToken ct
  )
  {
    ScannerMaterialDto? material = null;
    await using (var cmd = Command(c, t, """
      SELECT id, organization_id, parent_id, name, category, location, quantity,
             target_quantity, status, inventory_number, qr_code, revision, is_container
      FROM materials
      WHERE organization_id = @org
        AND id = @id
        AND archived_at IS NULL;
      """, ("@org", orgId), ("@id", materialId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
      material = MapScannerMaterial(reader);
    }

    await using (var childCmd = Command(c, t, """
      SELECT id, organization_id, parent_id, name, category, location, quantity,
             target_quantity, status, inventory_number, qr_code, revision, is_container
      FROM materials
      WHERE organization_id = @org
        AND parent_id = @parent
        AND archived_at IS NULL
      ORDER BY name, id;
      """, ("@org", orgId), ("@parent", materialId)))
    await using (var reader = await childCmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
        material.Children.Add(MapScannerMaterial(reader));
    }

    return material;
  }

  private static ScannerMaterialDto MapScannerMaterial(MySqlDataReader reader) =>
    new(
      Id: reader.GetUInt32(0),
      OrganizationId: reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
      ParentId: reader.IsDBNull(2) ? null : reader.GetUInt32(2),
      Name: reader.GetString(3),
      Category: reader.GetString(4),
      Location: reader.GetString(5),
      Quantity: reader.GetUInt32(6),
      TargetQuantity: reader.IsDBNull(7) ? null : reader.GetUInt32(7),
      Status: reader.GetString(8),
      InventoryNumber: reader.IsDBNull(9) ? null : reader.GetString(9),
      QrCode: reader.IsDBNull(10) ? null : reader.GetString(10),
      Revision: reader.GetUInt32(11),
      IsContainer: reader.GetBoolean(12),
      Children: []);

  private static async Task<MaterialReturnDto> ReadReturnByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong returnId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT
        r.id,
        r.organization_id,
        r.material_id,
        m.name,
        m.inventory_number,
        m.qr_code,
        r.action_id,
        r.previous_status,
        r.previous_quantity,
        r.status,
        r.returned_quantity,
        r.issue_tags_json,
        r.note,
        r.missing_child_names_json,
        r.returned_by_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname) AS returned_by_name,
        r.returned_at,
        r.revision,
        r.corrected_by_return_id,
        r.correction_reason,
        r.corrected_at,
        (
          SELECT d.id
          FROM damage_reports d
          WHERE d.organization_id = r.organization_id
            AND d.return_id = r.id
            AND d.archived_at IS NULL
          ORDER BY d.id DESC
          LIMIT 1
        ) AS damage_report_id
      FROM material_returns r
      JOIN materials m ON m.organization_id = r.organization_id AND m.id = r.material_id
      LEFT JOIN users u ON u.id = r.returned_by_user_id
      WHERE r.organization_id = @org
        AND r.id = @id
        AND r.archived_at IS NULL;
      """, ("@org", orgId), ("@id", returnId));

    MaterialReturnDto dto;
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_RETURN_NOT_FOUND", "Der Rückgabeeintrag wurde nicht gefunden.");
      dto = MapReturnRow(reader);
    }

    if (dto.DamageReportId is not null)
    {
      var damageId = ulong.Parse(dto.DamageReportId, CultureInfo.InvariantCulture);
      var photos = await LoadPhotoIdsByReportAsync(c, t, orgId, [damageId], ct);
      if (photos.TryGetValue(dto.DamageReportId, out var photoIds))
        dto = dto with { PhotoIds = photoIds };
    }

    return dto;
  }

  private static MaterialReturnDto MapReturnRow(MySqlDataReader reader)
  {
    var author = reader.IsDBNull(15) ? "" : reader.GetString(15).Trim();
    return new MaterialReturnDto(
      Id: reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
      OrganizationId: reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
      MaterialId: reader.GetUInt32(2),
      MaterialName: reader.GetString(3),
      InventoryNumber: reader.IsDBNull(4) ? null : reader.GetString(4),
      QrCode: reader.IsDBNull(5) ? null : reader.GetString(5),
      ActionId: reader.IsDBNull(6) ? null : reader.GetUInt64(6).ToString(CultureInfo.InvariantCulture),
      PreviousStatus: reader.GetString(7),
      PreviousQuantity: reader.GetUInt32(8),
      Status: reader.GetString(9),
      ReturnedQuantity: reader.IsDBNull(10) ? null : reader.GetUInt32(10),
      IssueTags: ReadStringList(reader.IsDBNull(11) ? null : reader.GetString(11)),
      Note: reader.GetString(12),
      MissingChildNames: ReadStringList(reader.IsDBNull(13) ? null : reader.GetString(13)),
      DamageReportId: reader.IsDBNull(21) ? null : reader.GetUInt64(21).ToString(CultureInfo.InvariantCulture),
      PhotoIds: [],
      ReturnedByUserId: reader.IsDBNull(14) ? null : reader.GetUInt64(14).ToString(CultureInfo.InvariantCulture),
      ReturnedByName: author.Length == 0 ? "Unbekannt" : author,
      ReturnedAt: FormatTimestamp(reader.GetDateTime(16)),
      Revision: reader.GetUInt32(17),
      CorrectedByReturnId: reader.IsDBNull(18) ? null : reader.GetUInt64(18).ToString(CultureInfo.InvariantCulture),
      CorrectionReason: reader.IsDBNull(19) ? null : reader.GetString(19),
      CorrectedAt: reader.IsDBNull(20) ? null : FormatTimestamp(reader.GetDateTime(20)));
  }

  private static async Task<DamageReportDto> ReadDamageReportByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong damageId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT
        d.id,
        d.organization_id,
        d.material_id,
        m.name,
        m.inventory_number,
        m.location,
        m.category,
        m.quantity,
        m.target_quantity,
        m.status,
        m.revision,
        d.return_id,
        d.action_id,
        d.reported_by_user_id,
        CONCAT_WS(' ', ru.firstname, ru.lastname) AS reported_by_name,
        d.assigned_to_user_id,
        CONCAT_WS(' ', au.firstname, au.lastname) AS assigned_to_name,
        d.title,
        d.description,
        d.material_status,
        d.issue_tags_json,
        d.repair_status,
        d.resolution_note,
        d.resolved_by_user_id,
        CONCAT_WS(' ', rsu.firstname, rsu.lastname) AS resolved_by_name,
        d.resolved_at,
        d.revision,
        d.created_at,
        d.updated_at
      FROM damage_reports d
      JOIN materials m ON m.organization_id = d.organization_id AND m.id = d.material_id
      LEFT JOIN users ru ON ru.id = d.reported_by_user_id
      LEFT JOIN users au ON au.id = d.assigned_to_user_id
      LEFT JOIN users rsu ON rsu.id = d.resolved_by_user_id
      WHERE d.organization_id = @org
        AND d.id = @id
        AND d.archived_at IS NULL;
      """, ("@org", orgId), ("@id", damageId));

    DamageReportDto dto;
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "DAMAGE_NOT_FOUND", "Die Schadensmeldung wurde nicht gefunden.");
      dto = MapDamageRow(reader);
    }

    var photosByReport = await LoadPhotosByReportAsync(c, t, orgId, [damageId], ct);
    if (photosByReport.TryGetValue(dto.Id, out var photos))
      dto = dto with { Photos = photos };

    return dto;
  }

  private static DamageReportDto MapDamageRow(MySqlDataReader reader)
  {
    var reporter = reader.IsDBNull(14) ? "" : reader.GetString(14).Trim();
    var assignee = reader.IsDBNull(16) ? "" : reader.GetString(16).Trim();
    var resolver = reader.IsDBNull(24) ? "" : reader.GetString(24).Trim();

    return new DamageReportDto(
      Id: reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
      OrganizationId: reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
      MaterialId: reader.GetUInt32(2),
      MaterialName: reader.GetString(3),
      InventoryNumber: reader.IsDBNull(4) ? null : reader.GetString(4),
      MaterialLocation: reader.GetString(5),
      MaterialCategory: reader.GetString(6),
      MaterialQuantity: reader.GetUInt32(7),
      MaterialTargetQuantity: reader.IsDBNull(8) ? null : reader.GetUInt32(8),
      MaterialCurrentStatus: reader.GetString(9),
      MaterialRevision: reader.GetUInt32(10),
      ReturnId: reader.IsDBNull(11) ? null : reader.GetUInt64(11).ToString(CultureInfo.InvariantCulture),
      ActionId: reader.IsDBNull(12) ? null : reader.GetUInt64(12).ToString(CultureInfo.InvariantCulture),
      ReportedByUserId: reader.IsDBNull(13) ? null : reader.GetUInt64(13).ToString(CultureInfo.InvariantCulture),
      ReportedByName: reporter.Length == 0 ? "Unbekannt" : reporter,
      AssignedToUserId: reader.IsDBNull(15) ? null : reader.GetUInt64(15).ToString(CultureInfo.InvariantCulture),
      AssignedToName: reader.IsDBNull(15) ? null : (assignee.Length == 0 ? "Unbekannt" : assignee),
      Title: reader.GetString(17),
      Description: reader.GetString(18),
      MaterialStatus: reader.GetString(19),
      IssueTags: ReadStringList(reader.IsDBNull(20) ? null : reader.GetString(20)),
      RepairStatus: reader.GetString(21),
      ResolutionNote: reader.IsDBNull(22) ? null : reader.GetString(22),
      ResolvedByUserId: reader.IsDBNull(23) ? null : reader.GetUInt64(23).ToString(CultureInfo.InvariantCulture),
      ResolvedByName: reader.IsDBNull(23) ? null : (resolver.Length == 0 ? "Unbekannt" : resolver),
      ResolvedAt: reader.IsDBNull(25) ? null : FormatTimestamp(reader.GetDateTime(25)),
      Revision: reader.GetUInt32(26),
      CreatedAt: FormatTimestamp(reader.GetDateTime(27)),
      UpdatedAt: FormatTimestamp(reader.GetDateTime(28)),
      Photos: []);
  }

  private static async Task<Dictionary<string, List<DamagePhotoDto>>> LoadPhotosByReportAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    List<ulong> reportIds,
    CancellationToken ct
  )
  {
    var result = new Dictionary<string, List<DamagePhotoDto>>(StringComparer.Ordinal);
    if (reportIds.Count == 0) return result;

    var parameters = reportIds.Select((id, idx) => ($"@r{idx}", (object)id)).ToList();
    var placeholders = string.Join(",", parameters.Select(p => p.Item1));
    parameters.Add(("@org", orgId));

    await using var cmd = Command(c, t, $"""
      SELECT id, damage_report_id, file_name, content_type, size_bytes, created_at
      FROM damage_report_photos
      WHERE organization_id = @org
        AND archived_at IS NULL
        AND damage_report_id IN ({placeholders})
      ORDER BY id ASC;
      """, parameters.ToArray());

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var reportId = reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture);
      if (!result.TryGetValue(reportId, out var list))
      {
        list = [];
        result[reportId] = list;
      }
      list.Add(new DamagePhotoDto(
        Id: reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
        DamageReportId: reportId,
        FileName: reader.GetString(2),
        ContentType: reader.GetString(3),
        SizeBytes: reader.GetUInt32(4),
        CreatedAt: FormatTimestamp(reader.GetDateTime(5))));
    }

    return result;
  }

  private static async Task<Dictionary<string, List<string>>> LoadPhotoIdsByReportAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    List<ulong> reportIds,
    CancellationToken ct
  )
  {
    var full = await LoadPhotosByReportAsync(c, t, orgId, reportIds, ct);
    return full.ToDictionary(pair => pair.Key, pair => pair.Value.Select(p => p.Id).ToList(), StringComparer.Ordinal);
  }

  private static string ComposeReturnNote(
    List<string> issueTags,
    string note,
    List<string> missingChildNames,
    uint returnedQuantity,
    uint? targetQuantity
  )
  {
    var parts = new List<string>();
    if (issueTags.Count > 0)
      parts.Add(string.Join(", ", issueTags.Select(tag => IssueTagLabels.GetValueOrDefault(tag, tag))));
    if (targetQuantity.HasValue && returnedQuantity < targetQuantity.Value)
    {
      var missing = targetQuantity.Value - returnedQuantity;
      parts.Add($"{missing} Stk. fehlen ({returnedQuantity}/{targetQuantity.Value} zurück)");
    }
    if (missingChildNames.Count > 0)
      parts.Add($"Fehlt in Kiste: {string.Join(", ", missingChildNames)}");
    if (!string.IsNullOrWhiteSpace(note))
      parts.Add(note.Trim());
    return string.Join(" · ", parts);
  }

  private static List<string> ReadStringList(string? json)
  {
    if (string.IsNullOrWhiteSpace(json)) return [];
    try
    {
      return JsonSerializer.Deserialize<List<string>>(json) ?? [];
    }
    catch (JsonException)
    {
      return [];
    }
  }

  private static string Truncate(string value, int maxLength) =>
    value.Length <= maxLength ? value : value[..maxLength];

  private static string FormatTimestamp(DateTime value) =>
    value.ToString(DateFormat, CultureInfo.InvariantCulture);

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
