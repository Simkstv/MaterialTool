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
    ExecuteForReadingAsync(actorId, orgId, actionId, async (c, t, canAccess) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      var blocks = await LoadBlocksAsync(c, t, orgId, actionId, null, ct);
      // Anhänge bleiben den Beteiligten vorbehalten.
      if (!canAccess) blocks = blocks.Select(block => block with { Attachments = [] }).ToList();

      return new ActionPlannerResponseDto(
        IdText(orgId),
        IdText(actionId),
        metadata.DateRange,
        metadata.ParticipantSummary,
        blocks,
        await LoadDayStatesAsync(c, t, orgId, actionId, ct));
    }, ct);

  // isDone null: Der Stand ergibt sich wieder aus den Blöcken.
  public Task SetDayStateAsync(
    ulong actorId, ulong orgId, ulong actionId, DateOnly day, bool? isDone, CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(day, metadata.DateRange);

      await using var cmd = isDone is null
        ? Command(c, t, """
          DELETE FROM action_planner_day_states
          WHERE organization_id = @org AND action_id = @action AND day_date = @day;
          """, ("@org", orgId), ("@action", actionId), ("@day", FormatDate(day)))
        : Command(c, t, """
          INSERT INTO action_planner_day_states (organization_id, action_id, day_date, is_done, set_by_user_id, set_at)
          VALUES (@org, @action, @day, @done, @actor, UTC_TIMESTAMP(6))
          ON DUPLICATE KEY UPDATE is_done = VALUES(is_done),
            set_by_user_id = VALUES(set_by_user_id), set_at = VALUES(set_at);
          """, ("@org", orgId), ("@action", actionId), ("@day", FormatDate(day)), ("@done", isDone.Value), ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);
      return true;
    }, ct);

  private static async Task<List<ActionPlannerDayStateDto>> LoadDayStatesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var result = new List<ActionPlannerDayStateDto>();
    await using var cmd = Command(c, t, """
      SELECT day_date, is_done FROM action_planner_day_states
      WHERE organization_id = @org AND action_id = @action ORDER BY day_date;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      result.Add(new ActionPlannerDayStateDto(FormatDate(DateOnly.FromDateTime(reader.GetDateTime(0))), reader.GetBoolean(1)));
    return result;
  }

  public Task<ActionPlannerBlockDto> CreateBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ActionPlannerBlockWriteValues values,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);

      await ValidateWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId, ct);
      await ValidateRecipesAsync(c, t, orgId, values.RecipeIds, null, ct);
      await ValidatePeopleAsync(c, t, orgId, values.PeopleUserIds, ct);
      await ValidateMaterialsAndAvailabilityAsync(
        c, t, orgId, actionId, null, values.BlockDate, values.StartMinutes, values.EndMinutes,
        metadata.DateRange, values.Materials, ct);

      await using var cmd = Command(c, t, """
        INSERT INTO action_planner_blocks (
          organization_id, action_id, block_date, start_minutes, end_minutes,
          title, block_type, workgroup_id, recipe_id, no_recipe, notes_html, preferred_col,
          revision, created_by_user_id, updated_by_user_id
        ) VALUES (
          @org, @action, @date, @start, @end,
          @title, @type, @workgroup, @recipe, COALESCE(@noRecipe, FALSE), @notes, @col,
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
        ("@noRecipe", values.NoRecipe),
        ("@notes", values.NotesHtml),
        ("@col", values.PreferredCol),
        ("@actor", actorId));
      await cmd.ExecuteNonQueryAsync(ct);

      var blockId = checked((ulong)cmd.LastInsertedId);
      await ReplaceBlockPeopleAsync(c, t, orgId, blockId, values.PeopleUserIds, ct);
      await ReplaceBlockMaterialsAsync(c, t, orgId, blockId, values.Materials, ct);
      await ReplaceBlockCustomMaterialsAsync(c, t, orgId, blockId, values.CustomMaterials, ct);
      await ReplaceBlockRecipesAsync(c, t, orgId, blockId, values.RecipeIds, ct);

      await LogPlannerMaterialsDiffAsync(
        c, t, orgId, actionId, actorId,
        previousTitle: values.Title, previousDate: values.BlockDate, previousMaterials: [],
        nextTitle: values.Title, nextDate: values.BlockDate, nextMaterials: values.Materials, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.create", new
      {
        actionId = IdText(actionId),
        blockDate = FormatDate(values.BlockDate),
        startMinutes = values.StartMinutes,
        endMinutes = values.EndMinutes,
        blockType = values.BlockType,
        workgroupId = values.WorkgroupId is null ? null : IdText(values.WorkgroupId.Value),
        recipeId = values.RecipeId is null ? null : IdText(values.RecipeId.Value),
        recipeCount = values.RecipeIds.Count,
        peopleCount = values.PeopleUserIds.Count,
        materialsCount = values.Materials.Count,
        customMaterialsCount = values.CustomMaterials.Count,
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
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);
      await LockBlockAsync(c, t, orgId, actionId, blockId, values.Revision, ct);

      var previousBlockMeta = await ReadBlockLogMetaAsync(c, t, orgId, blockId, ct);
      var previousMaterials = await ReadBlockMaterialRowsAsync(c, t, orgId, blockId, ct);

      await ValidateWorkgroupAsync(c, t, orgId, actionId, values.WorkgroupId, ct);
      await ValidateRecipesAsync(c, t, orgId, values.RecipeIds, blockId, ct);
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
            no_recipe = COALESCE(@noRecipe, no_recipe),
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
        ("@noRecipe", values.NoRecipe),
        ("@notes", values.NotesHtml),
        ("@col", values.PreferredCol),
        ("@actor", actorId));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw RevisionConflict();

      await ReplaceBlockPeopleAsync(c, t, orgId, blockId, values.PeopleUserIds, ct);
      await ReplaceBlockMaterialsAsync(c, t, orgId, blockId, values.Materials, ct);
      await ReplaceBlockCustomMaterialsAsync(c, t, orgId, blockId, values.CustomMaterials, ct);
      await ReplaceBlockRecipesAsync(c, t, orgId, blockId, values.RecipeIds, ct);

      await LogPlannerMaterialsDiffAsync(
        c, t, orgId, actionId, actorId,
        previousBlockMeta.Title, previousBlockMeta.BlockDate, previousMaterials,
        values.Title, values.BlockDate, values.Materials, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.edit", new
      {
        actionId = IdText(actionId),
        blockDate = FormatDate(values.BlockDate),
        startMinutes = values.StartMinutes,
        endMinutes = values.EndMinutes,
        blockType = values.BlockType,
        workgroupId = values.WorkgroupId is null ? null : IdText(values.WorkgroupId.Value),
        recipeId = values.RecipeId is null ? null : IdText(values.RecipeId.Value),
        recipeCount = values.RecipeIds.Count,
        peopleCount = values.PeopleUserIds.Count,
        materialsCount = values.Materials.Count,
        customMaterialsCount = values.CustomMaterials.Count,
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
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      EnsureBlockDateWithinAction(values.BlockDate, metadata.DateRange);
      await LockBlockAsync(c, t, orgId, actionId, blockId, values.Revision, ct);

      // Re-validate existing catalog material bookings when moved to another slot.
      var existingMaterials = await ReadBlockMaterialRowsAsync(c, t, orgId, blockId, ct);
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

  public Task<uint> ArchiveBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      await LockBlockAsync(c, t, orgId, actionId, blockId, revision, ct);
      var blockMeta = await ReadBlockLogMetaAsync(c, t, orgId, blockId, ct);
      var existingMaterials = await ReadBlockMaterialRowsAsync(c, t, orgId, blockId, ct);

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

      await LogPlannerMaterialsDiffAsync(
        c, t, orgId, actionId, actorId,
        blockMeta.Title, blockMeta.BlockDate, existingMaterials,
        blockMeta.Title, blockMeta.BlockDate, [], ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.delete", new
      {
        actionId = IdText(actionId),
      }, ct);
      return revision + 1;
    }, ct);

  public Task<ActionPlannerBlockDto> RestoreBlockAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      var metadata = await ReadActionMetadataAsync(c, t, orgId, actionId, ct);

      DateOnly blockDate;
      ushort startMinutes;
      ushort endMinutes;
      uint currentRevision;
      bool isArchived;

      await using (var lockCmd = Command(c, t, """
        SELECT block_date, start_minutes, end_minutes, revision, archived_at IS NOT NULL
        FROM action_planner_blocks
        WHERE organization_id = @org AND action_id = @action AND id = @block
        FOR UPDATE;
        """, ("@org", orgId), ("@action", actionId), ("@block", blockId)))
      await using (var reader = await lockCmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
        blockDate = DateOnly.FromDateTime(reader.GetDateTime(0));
        startMinutes = reader.GetUInt16(1);
        endMinutes = reader.GetUInt16(2);
        currentRevision = reader.GetUInt32(3);
        isArchived = reader.GetBoolean(4);
      }

      if (!isArchived)
        throw new AppException(409, "PLANNER_BLOCK_NOT_ARCHIVED",
          "Der Planerblock ist bereits aktiv und kann nicht erneut wiederhergestellt werden.");
      if (currentRevision != revision)
        throw RevisionConflict();

      EnsureBlockDateWithinAction(blockDate, metadata.DateRange);

      var existingMaterials = await ReadBlockMaterialRowsAsync(c, t, orgId, blockId, ct);
      var blockMeta = await ReadBlockLogMetaAsync(c, t, orgId, blockId, ct);
      if (existingMaterials.Count > 0)
      {
        await ValidateMaterialsAndAvailabilityAsync(
          c, t, orgId, actionId, blockId, blockDate, startMinutes, endMinutes,
          metadata.DateRange, existingMaterials, ct);
      }

      await using var cmd = Command(c, t, """
        UPDATE action_planner_blocks
        SET archived_at = NULL,
            updated_by_user_id = @actor,
            revision = revision + 1
        WHERE organization_id = @org
          AND action_id = @action
          AND id = @block
          AND revision = @revision
          AND archived_at IS NOT NULL;
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@block", blockId),
        ("@revision", revision),
        ("@actor", actorId));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw RevisionConflict();

      await LogPlannerMaterialsDiffAsync(
        c, t, orgId, actionId, actorId,
        blockMeta.Title, blockMeta.BlockDate, [],
        blockMeta.Title, blockMeta.BlockDate, existingMaterials, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.restore", new
      {
        actionId = IdText(actionId),
      }, ct);

      return await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
    }, ct);

  // --------------------------------------------------
  // Attachments
  // --------------------------------------------------

  public Task<(ActionPlannerBlockAttachmentDto Attachment, ActionPlannerBlockDto Block)> CreateFileAttachmentAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ActionPlannerAttachmentUploadValues values,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      await LockActiveBlockAnyRevisionAsync(c, t, orgId, actionId, blockId, ct);
      await EnsureAttachmentLimitAsync(c, t, orgId, blockId, ct);

      await using var cmd = Command(c, t, """
        INSERT INTO action_planner_block_attachments (
          organization_id, block_id, uploaded_by_user_id, kind,
          file_name, content_type, byte_size, sha256_hex, content,
          external_url, thumbnail_url, revision
        ) VALUES (
          @org, @block, @actor, 'file',
          @fileName, @contentType, @byteSize, @sha256, @content,
          NULL, NULL, 1
        );
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@actor", actorId),
        ("@fileName", values.FileName),
        ("@contentType", values.ContentType),
        ("@byteSize", (uint)values.Content.Length),
        ("@sha256", values.Sha256Hex),
        ("@content", values.Content));
      await cmd.ExecuteNonQueryAsync(ct);

      var attachmentId = checked((ulong)cmd.LastInsertedId);
      await BumpBlockRevisionAsync(c, t, orgId, actionId, blockId, actorId, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.attachment.add", new
      {
        actionId = IdText(actionId),
        attachmentId = IdText(attachmentId),
        kind = "file",
        fileName = values.FileName,
        byteSize = values.Content.Length,
      }, ct);

      var block = await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
      var attachment = block.Attachments.First(a => a.Id == IdText(attachmentId));
      return (attachment, block);
    }, ct);

  public Task<(ActionPlannerBlockAttachmentDto Attachment, ActionPlannerBlockDto Block)> CreateLinkAttachmentAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ActionPlannerAttachmentLinkValues values,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      await LockActiveBlockAnyRevisionAsync(c, t, orgId, actionId, blockId, ct);
      await EnsureAttachmentLimitAsync(c, t, orgId, blockId, ct);

      await using var cmd = Command(c, t, """
        INSERT INTO action_planner_block_attachments (
          organization_id, block_id, uploaded_by_user_id, kind,
          file_name, content_type, byte_size, sha256_hex, content,
          external_url, thumbnail_url, revision
        ) VALUES (
          @org, @block, @actor, 'link',
          @title, 'text/uri-list', NULL, NULL, NULL,
          @url, @thumbnailUrl, 1
        );
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@actor", actorId),
        ("@title", values.Title),
        ("@url", values.ExternalUrl),
        ("@thumbnailUrl", values.ThumbnailUrl));
      await cmd.ExecuteNonQueryAsync(ct);

      var attachmentId = checked((ulong)cmd.LastInsertedId);
      await BumpBlockRevisionAsync(c, t, orgId, actionId, blockId, actorId, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.attachment.add", new
      {
        actionId = IdText(actionId),
        attachmentId = IdText(attachmentId),
        kind = "link",
        fileName = values.Title,
      }, ct);

      var block = await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
      var attachment = block.Attachments.First(a => a.Id == IdText(attachmentId));
      return (attachment, block);
    }, ct);

  private static async Task EnsureAttachmentLimitAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong blockId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT COUNT(*) FROM action_planner_block_attachments
      WHERE organization_id = @org AND block_id = @block AND archived_at IS NULL;
      """, ("@org", orgId), ("@block", blockId));
    if (Convert.ToInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) >= 50)
      throw new AppException(400, "ATTACHMENT_LIMIT_REACHED", "Maximal 50 Anhänge pro Block sind erlaubt.");
  }

  public Task<ActionPlannerBlockAttachmentDownloadDto> DownloadAttachmentAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ulong attachmentId,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);

      await using var cmd = Command(c, t, """
        SELECT a.file_name, a.content_type, a.content
        FROM action_planner_block_attachments a
        JOIN action_planner_blocks b
          ON b.organization_id = a.organization_id AND b.id = a.block_id
        WHERE a.organization_id = @org
          AND b.action_id = @action
          AND a.block_id = @block
          AND a.id = @attachmentId
          AND a.kind = 'file'
          AND a.archived_at IS NULL
          AND b.archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@action", actionId),
        ("@block", blockId),
        ("@attachmentId", attachmentId));
      await using var reader = await cmd.ExecuteReaderAsync(CommandBehavior.SequentialAccess, ct);
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "PLANNER_ATTACHMENT_NOT_FOUND", "Der Anhang wurde nicht gefunden.");

      var fileName = reader.GetString(0);
      var contentType = reader.GetString(1);
      if (await reader.IsDBNullAsync(2, ct))
        throw new AppException(404, "PLANNER_ATTACHMENT_NOT_FOUND", "Der Dateiinhalt ist nicht verfügbar.");

      await using var stream = reader.GetStream(2);
      using var memory = new MemoryStream();
      await stream.CopyToAsync(memory, ct);
      return new ActionPlannerBlockAttachmentDownloadDto(fileName, contentType, memory.ToArray());
    }, ct);

  public Task<ActionPlannerBlockDto> ArchiveAttachmentAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ulong attachmentId,
    uint revision,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      await LockActiveBlockAnyRevisionAsync(c, t, orgId, actionId, blockId, ct);

      await using (var lockAtt = Command(c, t, """
        SELECT revision FROM action_planner_block_attachments
        WHERE organization_id = @org
          AND block_id = @block
          AND id = @attachmentId
          AND archived_at IS NULL
        FOR UPDATE;
        """, ("@org", orgId), ("@block", blockId), ("@attachmentId", attachmentId)))
      {
        var current = await lockAtt.ExecuteScalarAsync(ct);
        if (current is null || current is DBNull)
          throw new AppException(404, "PLANNER_ATTACHMENT_NOT_FOUND", "Der Anhang wurde nicht gefunden.");
        if (Convert.ToUInt32(current, CultureInfo.InvariantCulture) != revision)
          throw new AppException(409, "PLANNER_ATTACHMENT_REVISION_CONFLICT",
            "Der Anhang wurde zwischenzeitlich geändert. Bitte lade den Planer erneut.");
      }

      await using var cmd = Command(c, t, """
        UPDATE action_planner_block_attachments
        SET archived_at = CURRENT_TIMESTAMP(6),
            revision = revision + 1
        WHERE organization_id = @org
          AND block_id = @block
          AND id = @attachmentId
          AND revision = @revision
          AND archived_at IS NULL;
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@attachmentId", attachmentId),
        ("@revision", revision));
      if (await cmd.ExecuteNonQueryAsync(ct) != 1)
        throw new AppException(409, "PLANNER_ATTACHMENT_REVISION_CONFLICT",
          "Der Anhang wurde zwischenzeitlich geändert. Bitte lade den Planer erneut.");

      await BumpBlockRevisionAsync(c, t, orgId, actionId, blockId, actorId, ct);

      await AuditBlockAsync(c, t, actorId, orgId, blockId, "ActionPlannerBlock.attachment.delete", new
      {
        actionId = IdText(actionId),
        attachmentId = IdText(attachmentId),
      }, ct);

      return await LoadSingleBlockAsync(c, t, orgId, actionId, blockId, ct);
    }, ct);

  public Task<IReadOnlyList<ActionPlannerPersonOptionDto>> GetPeopleAsync(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    CancellationToken ct = default
  ) =>
    ExecuteForActionAsync<IReadOnlyList<ActionPlannerPersonOptionDto>>(actorId, orgId, actionId, async (c, t) =>
    {
      await ReadActionMetadataAsync(c, t, orgId, actionId, ct);
      var includeEmail = await ActionRepository.CanManagePeopleAsync(c, t, actorId, orgId, actionId, ct);

      var people = new List<ActionPlannerPersonOptionDto>();
      await using var cmd = Command(c, t, """
        SELECT
          u.id,
          u.firstname,
          u.lastname,
          u.email,
          u.avatar_key,
          (
            SELECT GROUP_CONCAT(r.name ORDER BY r.is_system DESC, r.name SEPARATOR ', ')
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
        var email = !includeEmail || reader.IsDBNull(3) ? "" : reader.GetString(3).Trim();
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
    ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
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
      // Die Belegung zählt immer, Blocktitel fremder Aktionen bleiben aber verborgen.
      var lockedIds = (await ActionAccess.LoadLockedIdsAsync(c, t, actorId, orgId, ct)).Select(IdText).ToHashSet();
      materials = materials.Select(row => row with
      {
        Bookings = row.Bookings.Select(b => lockedIds.Contains(b.ActionId) ? b with { BlockTitle = "Andere Aktion" } : b).ToList(),
      }).ToList();
      return new ActionPlannerAvailabilityResponseDto(
        IdText(orgId),
        IdText(actionId),
        FormatDate(startDate),
        FormatDate(endDate),
        materials);
    }, ct);

  // All planner operations share the organization row lock so module gating,
  // access checks, conflict detection, and audit writes run atomically.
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

    await using (var cmd = Command(c, t, $"SELECT {OrganizationAccess.MayEnter};", ("@org", orgId), ("@actor", actorId)))
    {
      if (!Convert.ToBoolean(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture))
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für den Aktionsplaner dieser Organisation.");
    }

    var result = await action(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  // Wie ExecuteAuthorizedAsync, aber nur für Personen, die Zugang zu dieser Aktion haben.
  private Task<T> ExecuteForActionAsync<T>(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    Func<MySqlConnection, MySqlTransaction, Task<T>> action,
    CancellationToken ct
  ) => ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
  {
    await ActionAccess.RequireAsync(c, t, actorId, orgId, actionId, ct);
    return await action(c, t);
  }, ct);

  // Auch ohne Zugang lesbar. canAccess false: Der Aufrufer gibt nur heraus, was alle lesen dürfen.
  private Task<T> ExecuteForReadingAsync<T>(
    ulong actorId,
    ulong orgId,
    ulong actionId,
    Func<MySqlConnection, MySqlTransaction, bool, Task<T>> action,
    CancellationToken ct
  ) => ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
    await action(c, t, await ActionAccess.RequireReadableAsync(c, t, actorId, orgId, actionId, ct)), ct);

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

  // Recipes are shared, so any organization's recipe can be linked. Links the block
  // already has stay valid after a recipe is archived: the owning organization may do
  // that at any time and must not block others from saving their plan.
  private static async Task ValidateRecipesAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    IReadOnlyList<ulong> recipeIds,
    ulong? existingBlockId,
    CancellationToken ct
  )
  {
    if (recipeIds.Count == 0) return;
    if (!await TableExistsAsync(c, t, "recipes", ct)) return;

    var cols = await GetTableColumnsAsync(c, t, "recipes", ct);
    var archiveFilter = cols.Contains("archived_at")
      ? """
         AND (r.archived_at IS NULL OR EXISTS (
          SELECT 1 FROM action_planner_block_recipes br
          WHERE br.organization_id = @org AND br.block_id = @block AND br.recipe_id = r.id))
        """
      : "";
    var parameters = new List<(string Name, object? Value)>(recipeIds.Count + 2)
    {
      ("@org", orgId),
      ("@block", existingBlockId),
    };
    var placeholders = new string[recipeIds.Count];
    for (var i = 0; i < recipeIds.Count; i++)
    {
      placeholders[i] = $"@r{i}";
      parameters.Add((placeholders[i], recipeIds[i]));
    }

    var found = new HashSet<ulong>();
    await using (var cmd = Command(c, t, $"""
      SELECT r.id FROM recipes r
      WHERE r.id IN ({string.Join(",", placeholders)}){archiveFilter};
      """, parameters.ToArray()))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) found.Add(reader.GetUInt64(0));
    }

    if (found.Count != recipeIds.Count)
      throw new AppException(400, "INVALID_RECIPE", "Mindestens ein verknüpftes Rezept wurde nicht gefunden.");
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

  private static async Task<List<ActionPlannerMaterialWriteValues>> ReadBlockMaterialRowsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    CancellationToken ct
  )
  {
    var list = new List<ActionPlannerMaterialWriteValues>();
    await using var matCmd = Command(c, t, """
      SELECT material_id, quantity
      FROM action_planner_block_materials
      WHERE organization_id = @org AND block_id = @block
      ORDER BY position, material_id;
      """, ("@org", orgId), ("@block", blockId));
    await using var reader = await matCmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      list.Add(new ActionPlannerMaterialWriteValues(reader.GetUInt32(0), reader.GetUInt32(1)));
    return list;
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

      var candidateDateText = FormatDate(blockDate);
      var bookings = row.Bookings
        .Concat([new ActionPlannerMaterialBookingConflictDto(
          "candidate", IdText(actionId), "", candidateDateText, startMinutes, endMinutes, item.Quantity, true)])
        .ToList();
      var peakBooked = ComputePeakBookedQuantity(bookings, actionId);
      if (peakBooked > row.TotalStock)
      {
        var slotBookedWithoutCandidate = ComputeSlotBookedQuantity(
          row.Bookings, actionId, candidateDateText, startMinutes, endMinutes);
        var slotAvailable = row.TotalStock > slotBookedWithoutCandidate
          ? row.TotalStock - (uint)slotBookedWithoutCandidate
          : 0u;

        if (slotBookedWithoutCandidate + item.Quantity > row.TotalStock)
        {
          throw new AppException(409, "MATERIAL_OVERBOOKED",
            $"Nicht genügend Bestand für \"{row.Name}\" im Zeitraum {candidateDateText} ({startMinutes / 60:00}:{startMinutes % 60:00}–{endMinutes / 60:00}:{endMinutes % 60:00}) " +
            $"(verfügbar: {slotAvailable}, benötigt: {item.Quantity}, Bestand: {row.TotalStock}).");
        }

        throw new AppException(409, "MATERIAL_OVERBOOKED",
          $"Nicht genügend Bestand für \"{row.Name}\" im Aktionszeitraum {FormatDate(rangeStart)} bis {FormatDate(rangeEnd)} " +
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
    var hasActionsTable = await TableExistsAsync(c, t, "actions", ct);
    var actionsCols = hasActionsTable
      ? await GetTableColumnsAsync(c, t, "actions", ct)
      : new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    var actionsHasArchived = actionsCols.Contains("archived_at");
    var actionsHasDateRange = actionsCols.Contains("start_date") && actionsCols.Contains("end_date");

    var actionJoin = hasActionsTable
      ? "JOIN actions a ON a.organization_id = b.organization_id AND a.id = b.action_id"
      : "";
    var actionActiveFilter = hasActionsTable && actionsHasArchived
      ? " AND a.archived_at IS NULL"
      : "";
    // Same-action bookings are bounded to the queried window; other active actions
    // whose date ranges overlap the queried window reserve their peak equipment demand.
    var windowOverlapFilter = hasActionsTable && actionsHasDateRange
      ? "((b.action_id = @action AND b.block_date BETWEEN @start AND @end) OR (b.action_id <> @action AND a.start_date <= @end AND a.end_date >= @start))"
      : "b.block_date BETWEEN @start AND @end";

    var materialMap = new Dictionary<uint, (string Name, string Category, uint Stock, bool Archived)>();
    var matSql = $"""
      SELECT m.id, m.name, m.category, m.quantity, m.archived_at IS NOT NULL
      FROM materials m
      WHERE m.organization_id = @org
        AND (m.archived_at IS NULL OR EXISTS (
          SELECT 1 FROM action_planner_block_materials bm
          JOIN action_planner_blocks b ON b.organization_id = bm.organization_id AND b.id = bm.block_id
          {actionJoin}
          WHERE bm.organization_id = m.organization_id
            AND bm.material_id = m.id
            AND b.archived_at IS NULL{actionActiveFilter}
            AND {windowOverlapFilter}
        ))
      ORDER BY m.name, m.id;
      """;
    var matParams = new List<(string Name, object? Value)>
    {
      ("@org", orgId),
      ("@action", actionId),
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
      ("@action", actionId),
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
      {actionJoin}
      WHERE bm.organization_id = @org
        AND b.archived_at IS NULL{actionActiveFilter}
        AND {windowOverlapFilter}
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

  private static ulong ComputeSlotBookedQuantity(
    IReadOnlyList<ActionPlannerMaterialBookingConflictDto> existingBookings,
    ulong currentActionId,
    string blockDate,
    ushort startMinutes,
    ushort endMinutes
  )
  {
    if (existingBookings.Count == 0) return 0;

    var currentActionText = IdText(currentActionId);
    ulong otherActionsReserved = 0;
    foreach (var group in existingBookings.Where(b => b.ActionId != currentActionText).GroupBy(b => b.ActionId))
      otherActionsReserved += PeakConcurrentWithinBookings(group);

    var overlappingSameAction = existingBookings.Where(b =>
      b.ActionId == currentActionText
      && b.BlockDate == blockDate
      && b.StartMinutes < endMinutes
      && b.EndMinutes > startMinutes);
    return otherActionsReserved + PeakConcurrentWithinBookings(overlappingSameAction);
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

  private static async Task LockActiveBlockAnyRevisionAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM action_planner_blocks
      WHERE organization_id = @org AND action_id = @action AND id = @block AND archived_at IS NULL
      FOR UPDATE;
      """, ("@org", orgId), ("@action", actionId), ("@block", blockId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
  }

  private static async Task BumpBlockRevisionAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong blockId,
    ulong actorId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      UPDATE action_planner_blocks
      SET revision = revision + 1,
          updated_by_user_id = @actor
      WHERE organization_id = @org
        AND action_id = @action
        AND id = @block
        AND archived_at IS NULL;
      """, ("@org", orgId), ("@action", actionId), ("@block", blockId), ("@actor", actorId));
    if (await cmd.ExecuteNonQueryAsync(ct) != 1)
      throw new AppException(404, "PLANNER_BLOCK_NOT_FOUND", "Der Planerblock wurde nicht gefunden.");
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

  private static async Task<(string Title, DateOnly BlockDate)> ReadBlockLogMetaAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT title, block_date
      FROM action_planner_blocks
      WHERE organization_id = @org AND id = @block
      LIMIT 1;
      """, ("@org", orgId), ("@block", blockId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      return ("Planer-Block", DateOnly.FromDateTime(DateTime.UtcNow));

    var title = reader.IsDBNull(0) ? "Planer-Block" : reader.GetString(0).Trim();
    if (string.IsNullOrEmpty(title)) title = "Planer-Block";
    var date = DateOnly.FromDateTime(reader.GetDateTime(1));
    return (title, date);
  }

  private static async Task LogPlannerMaterialsDiffAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    ulong actorId,
    string previousTitle,
    DateOnly previousDate,
    IReadOnlyList<ActionPlannerMaterialWriteValues> previousMaterials,
    string nextTitle,
    DateOnly nextDate,
    IReadOnlyList<ActionPlannerMaterialWriteValues> nextMaterials,
    CancellationToken ct
  )
  {
    var prevById = previousMaterials.ToDictionary(m => m.MaterialId, m => m.Quantity);
    var nextById = nextMaterials.ToDictionary(m => m.MaterialId, m => m.Quantity);

    var removed = previousMaterials.Where(m => !nextById.ContainsKey(m.MaterialId)).ToList();
    var added = nextMaterials.Where(m => !prevById.ContainsKey(m.MaterialId)).ToList();
    if (removed.Count == 0 && added.Count == 0)
      return;

    var actionSummary = await MaterialBookingLog.ReadActionSummaryAsync(c, t, orgId, actionId, ct);
    var prevDateText = MaterialBookingLog.FormatDate(previousDate);
    var nextDateText = MaterialBookingLog.FormatDate(nextDate);

    foreach (var item in removed)
    {
      var body = $"Aus Planer-Block „{previousTitle}“ in Aktion „{actionSummary.Title}“ ({prevDateText}) entfernt ({item.Quantity}×).";
      await MaterialBookingLog.WriteMaterialInfoAsync(c, t, orgId, item.MaterialId, actorId, body, ct, actionId);
    }

    foreach (var item in added)
    {
      var body = $"Für Planer-Block „{nextTitle}“ in Aktion „{actionSummary.Title}“ ({nextDateText}) eingeplant ({item.Quantity}×).";
      await MaterialBookingLog.WriteMaterialInfoAsync(c, t, orgId, item.MaterialId, actorId, body, ct, actionId);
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

  private static async Task ReplaceBlockCustomMaterialsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    IReadOnlyList<ActionPlannerCustomMaterialWriteValues> customMaterials,
    CancellationToken ct
  )
  {
    await using (var del = Command(c, t, """
      DELETE FROM action_planner_block_custom_materials
      WHERE organization_id = @org AND block_id = @block;
      """, ("@org", orgId), ("@block", blockId)))
    {
      await del.ExecuteNonQueryAsync(ct);
    }

    for (var i = 0; i < customMaterials.Count; i++)
    {
      await using var ins = Command(c, t, """
        INSERT INTO action_planner_block_custom_materials (organization_id, block_id, name, quantity, position)
        VALUES (@org, @block, @name, @quantity, @position);
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@name", customMaterials[i].Name),
        ("@quantity", customMaterials[i].Quantity),
        ("@position", (uint)i));
      await ins.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task ReplaceBlockRecipesAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong blockId,
    IReadOnlyList<ulong> recipeIds,
    CancellationToken ct
  )
  {
    await using (var del = Command(c, t, """
      DELETE FROM action_planner_block_recipes
      WHERE organization_id = @org AND block_id = @block;
      """, ("@org", orgId), ("@block", blockId)))
    {
      await del.ExecuteNonQueryAsync(ct);
    }

    for (var i = 0; i < recipeIds.Count; i++)
    {
      await using var ins = Command(c, t, """
        INSERT INTO action_planner_block_recipes (organization_id, block_id, recipe_id, position)
        VALUES (@org, @block, @recipe, @position);
        """,
        ("@org", orgId),
        ("@block", blockId),
        ("@recipe", recipeIds[i]),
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
    var recipeNameCol = (string?)null;
    var recipeNameExpr = "NULL";
    var recipeJoin = "";
    if (hasRecipesTable)
    {
      var recipeCols = await GetTableColumnsAsync(c, t, "recipes", ct);
      var nameCol = recipeCols.Contains("title") ? "title" : recipeCols.Contains("name") ? "name" : null;
      if (nameCol is not null && recipeCols.Contains("id"))
      {
        recipeNameCol = nameCol;
        recipeNameExpr = $"r.{nameCol}";
        recipeJoin = "LEFT JOIN recipes r ON r.id = b.recipe_id";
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
        b.updated_at,
        b.no_recipe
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
          reader.GetDateTime(13),
          reader.GetBoolean(14)));
      }
    }

    if (rawBlocks.Count == 0) return [];

    var peopleByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockPersonDto>());
    var materialsByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockMaterialDto>());
    var customMaterialsByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockCustomMaterialDto>());
    var recipesByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockRecipeDto>());
    var attachmentsByBlock = rawBlocks.ToDictionary(b => b.Id, _ => new List<ActionPlannerBlockAttachmentDto>());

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

    await using (var cmd = Command(c, t, $"""
      SELECT cm.block_id, cm.id, cm.name, cm.quantity
      FROM action_planner_block_custom_materials cm
      JOIN action_planner_blocks b
        ON b.organization_id = cm.organization_id AND b.id = cm.block_id
      WHERE cm.organization_id = @org
        AND b.action_id = @action
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY cm.block_id, cm.position, cm.id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var bid = reader.GetUInt64(0);
        if (!customMaterialsByBlock.TryGetValue(bid, out var list)) continue;
        list.Add(new ActionPlannerBlockCustomMaterialDto(
          IdText(reader.GetUInt64(1)),
          reader.GetString(2),
          reader.GetUInt32(3)));
      }
    }

    var joinRecipeNameExpr = recipeNameCol is not null ? $"COALESCE(r.{recipeNameCol}, '')" : "''";
    var joinRecipeSql = recipeNameCol is not null
      ? "LEFT JOIN recipes r ON r.id = br.recipe_id"
      : "";
    await using (var cmd = Command(c, t, $"""
      SELECT br.block_id, br.recipe_id, {joinRecipeNameExpr}
      FROM action_planner_block_recipes br
      JOIN action_planner_blocks b
        ON b.organization_id = br.organization_id AND b.id = br.block_id
      {joinRecipeSql}
      WHERE br.organization_id = @org
        AND b.action_id = @action
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY br.block_id, br.position, br.recipe_id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var bid = reader.GetUInt64(0);
        if (!recipesByBlock.TryGetValue(bid, out var list)) continue;
        list.Add(new ActionPlannerBlockRecipeDto(
          IdText(reader.GetUInt64(1)),
          reader.IsDBNull(2) ? "" : reader.GetString(2)));
      }
    }

    await using (var cmd = Command(c, t, $"""
      SELECT
        a.block_id,
        a.id,
        a.kind,
        a.file_name,
        a.content_type,
        a.byte_size,
        a.external_url,
        a.thumbnail_url,
        a.uploaded_by_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname),
        a.revision,
        a.created_at
      FROM action_planner_block_attachments a
      JOIN action_planner_blocks b
        ON b.organization_id = a.organization_id AND b.id = a.block_id
      LEFT JOIN users u ON u.id = a.uploaded_by_user_id
      WHERE a.organization_id = @org
        AND b.action_id = @action
        AND a.archived_at IS NULL
        AND b.archived_at IS NULL{blockFilter}
      ORDER BY a.block_id, a.id;
      """, ("@org", orgId), ("@action", actionId), ("@blockId", onlyBlockId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        var bid = reader.GetUInt64(0);
        if (!attachmentsByBlock.TryGetValue(bid, out var list)) continue;
        var uploaderId = reader.IsDBNull(8) ? null : IdText(reader.GetUInt64(8));
        var uploaderName = reader.IsDBNull(9) ? "" : reader.GetString(9).Trim();
        list.Add(new ActionPlannerBlockAttachmentDto(
          IdText(reader.GetUInt64(1)),
          reader.GetString(2),
          reader.GetString(3),
          reader.GetString(4),
          reader.IsDBNull(5) ? null : reader.GetUInt32(5),
          reader.IsDBNull(6) ? null : reader.GetString(6),
          reader.IsDBNull(7) ? null : reader.GetString(7),
          uploaderId,
          uploaderName.Length == 0 ? "Unbekannt" : uploaderName,
          reader.GetUInt32(10),
          reader.GetDateTime(11).ToString(DateTimeFormat, CultureInfo.InvariantCulture)));
      }
    }

    var orgText = IdText(orgId);
    var actionText = IdText(actionId);
    return rawBlocks.Select(row =>
    {
      var blockRecipes = recipesByBlock[row.Id];
      if (blockRecipes.Count == 0 && row.RecipeId.HasValue)
      {
        blockRecipes = [new ActionPlannerBlockRecipeDto(IdText(row.RecipeId.Value), row.RecipeName ?? "")];
      }
      var recipeIds = blockRecipes.Select(r => r.Id).ToList();
      var primaryRecipeId = recipeIds.Count > 0 ? recipeIds[0] : null;
      var nonEmptyNames = blockRecipes.Select(r => r.Name).Where(n => !string.IsNullOrWhiteSpace(n)).ToList();
      var recipeName = nonEmptyNames.Count > 0
        ? string.Join(", ", nonEmptyNames)
        : row.RecipeName;

      return new ActionPlannerBlockDto(
        IdText(row.Id),
        orgText,
        actionText,
        FormatDate(row.BlockDate),
        row.StartMinutes,
        row.EndMinutes,
        row.Title,
        row.BlockType,
        row.WorkgroupId is null ? null : IdText(row.WorkgroupId.Value),
        primaryRecipeId,
        recipeName,
        // Bereinigt auch Notizen, die vor der Prüfung beim Speichern entstanden sind.
        NotesHtmlSanitizer.Sanitize(row.NotesHtml),
        row.PreferredCol,
        row.Revision,
        row.CreatedAt.ToString(DateTimeFormat, CultureInfo.InvariantCulture),
        row.UpdatedAt.ToString(DateTimeFormat, CultureInfo.InvariantCulture),
        peopleByBlock[row.Id],
        materialsByBlock[row.Id],
        customMaterialsByBlock[row.Id],
        recipeIds,
        blockRecipes,
        attachmentsByBlock[row.Id],
        row.NoRecipe);
    }).ToList();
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
    DateTime UpdatedAt,
    bool NoRecipe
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
