using System.Security.Claims;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/actions/{actionId}/planner")]
public sealed class ActionPlannerController(
  ActionPlannerRepository plannerRepository,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  [HttpGet]
  public async Task<IActionResult> GetPlanner(
    ulong organizationId,
    ulong actionId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    var response = await plannerRepository.GetPlannerAsync(userId, organizationId, actionId, ct);
    return Ok(response);
  }

  // Tag von Hand als fertig oder nicht fertig markieren, null: wieder automatisch.
  [HttpPut("days/{date}")]
  [RequestSizeLimit(1_000)]
  public async Task<IActionResult> SetDayState(
    ulong organizationId,
    ulong actionId,
    string date,
    [FromBody] ActionPlannerDayStateRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    var day = ActionPlannerValidation.ParseRequiredDate(date, "Datum");
    await plannerRepository.SetDayStateAsync(userId, organizationId, actionId, day, request.IsDone, ct);
    realtimeBroker.Publish(
      "planner.day.changed",
      organizationId,
      actionId,
      entityId: null,
      revision: null,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: new { date = day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), isDone = request.IsDone },
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return NoContent();
  }

  [HttpPost("blocks")]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> CreateBlock(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionPlannerBlockWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    var values = request.Validate(requireRevision: false);
    var created = await plannerRepository.CreateBlockAsync(userId, organizationId, actionId, values, ct);
    realtimeBroker.Publish(
      "planner.block.created",
      organizationId,
      actionId,
      entityId: created.Id,
      revision: created.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: created,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    if (created.Materials.Count > 0)
      PublishMaterialLogChanged(organizationId, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("blocks/{blockId}")]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> UpdateBlock(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromBody] ActionPlannerBlockWriteRequest request,
    [FromQuery] uint? revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);

    var effectiveRequest = request.Revision is > 0
      ? request
      : new ActionPlannerBlockWriteRequest
      {
        BlockDate = request.BlockDate,
        StartMinutes = request.StartMinutes,
        EndMinutes = request.EndMinutes,
        Title = request.Title,
        BlockType = request.BlockType,
        WorkgroupId = request.WorkgroupId,
        RecipeId = request.RecipeId,
        RecipeIds = request.RecipeIds,
        NoRecipe = request.NoRecipe,
        NotesHtml = request.NotesHtml,
        PreferredCol = request.PreferredCol,
        Revision = revision,
        PeopleUserIds = request.PeopleUserIds,
        Materials = request.Materials,
        CustomMaterials = request.CustomMaterials,
      };
    var values = effectiveRequest.Validate(requireRevision: true);
    var updated = await plannerRepository.UpdateBlockAsync(userId, organizationId, actionId, blockId, values, ct);
    realtimeBroker.Publish(
      "planner.block.updated",
      organizationId,
      actionId,
      entityId: updated.Id,
      revision: updated.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: updated,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    PublishMaterialLogChanged(organizationId, userId);
    return Ok(updated);
  }

  [HttpPatch("blocks/{blockId}/move")]
  [RequestSizeLimit(8_000)]
  public async Task<IActionResult> MoveBlock(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromBody] ActionPlannerBlockMoveRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    var values = request.Validate();
    var moved = await plannerRepository.MoveBlockAsync(userId, organizationId, actionId, blockId, values, ct);
    realtimeBroker.Publish(
      "planner.block.moved",
      organizationId,
      actionId,
      entityId: moved.Id,
      revision: moved.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: moved,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return Ok(moved);
  }

  [HttpDelete("blocks/{blockId}")]
  public async Task<IActionResult> ArchiveBlock(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    ActionPlannerValidation.RequireRevision(revision);
    var nextRevision = await plannerRepository.ArchiveBlockAsync(userId, organizationId, actionId, blockId, revision, ct);
    realtimeBroker.Publish(
      "planner.block.archived",
      organizationId,
      actionId,
      entityId: blockId.ToString(),
      revision: nextRevision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    PublishMaterialLogChanged(organizationId, userId);
    return Ok(new ActionPlannerRevisionResultDto(blockId.ToString(), nextRevision));
  }

  [HttpPost("blocks/{blockId}/restore")]
  [RequestSizeLimit(4_000)]
  public async Task<IActionResult> RestoreBlock(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromBody] ActionPlannerBlockRestoreRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    var revision = request.Validate();
    var restored = await plannerRepository.RestoreBlockAsync(userId, organizationId, actionId, blockId, revision, ct);
    realtimeBroker.Publish(
      "planner.block.created",
      organizationId,
      actionId,
      entityId: restored.Id,
      revision: restored.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: restored,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    if (restored.Materials.Count > 0)
      PublishMaterialLogChanged(organizationId, userId);
    return Ok(restored);
  }

  private void PublishMaterialLogChanged(ulong organizationId, ulong userId) =>
    realtimeBroker.Publish(
      "material.log.changed",
      organizationId,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Material);

  // --------------------------------------------------
  // Block attachments (files <= 5 MB and external links)
  // --------------------------------------------------

  [HttpPost("blocks/{blockId}/attachments")]
  [RequestSizeLimit(8_000_000)]
  public async Task<IActionResult> UploadAttachment(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromBody] ActionPlannerAttachmentUploadRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    var values = request.Validate();
    var (attachment, block) = await plannerRepository.CreateFileAttachmentAsync(
      userId, organizationId, actionId, blockId, values, ct);
    realtimeBroker.Publish(
      "planner.block.updated",
      organizationId,
      actionId,
      entityId: block.Id,
      revision: block.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: block,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return StatusCode(
      StatusCodes.Status201Created,
      new ActionPlannerBlockAttachmentMutationResultDto(attachment, block.Revision));
  }

  [HttpPost("blocks/{blockId}/attachments/links")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> CreateLinkAttachment(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    [FromBody] ActionPlannerAttachmentLinkRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    var values = request.Validate();
    var (attachment, block) = await plannerRepository.CreateLinkAttachmentAsync(
      userId, organizationId, actionId, blockId, values, ct);
    realtimeBroker.Publish(
      "planner.block.updated",
      organizationId,
      actionId,
      entityId: block.Id,
      revision: block.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: block,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return StatusCode(
      StatusCodes.Status201Created,
      new ActionPlannerBlockAttachmentMutationResultDto(attachment, block.Revision));
  }

  [HttpGet("blocks/{blockId}/attachments/{attachmentId}")]
  public async Task<IActionResult> DownloadAttachment(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    ulong attachmentId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    ActionPlannerValidation.RequireAttachmentId(attachmentId);
    var file = await plannerRepository.DownloadAttachmentAsync(
      userId, organizationId, actionId, blockId, attachmentId, ct);
    var isInline = ActionValidation.IsInlineContentType(file.ContentType);
    var contentDisposition = new ContentDispositionHeaderValue(isInline ? "inline" : "attachment");
    contentDisposition.SetHttpFileName(file.FileName);
    Response.Headers[HeaderNames.ContentDisposition] = contentDisposition.ToString();
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    // Inline files omit Content-Security-Policy: sandbox so PDF iframe previews work.
    if (!isInline) Response.Headers["Content-Security-Policy"] = "sandbox";
    return File(file.Content, file.ContentType);
  }

  [HttpDelete("blocks/{blockId}/attachments/{attachmentId}")]
  public async Task<IActionResult> ArchiveAttachment(
    ulong organizationId,
    ulong actionId,
    ulong blockId,
    ulong attachmentId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    ActionPlannerValidation.RequireBlockId(blockId);
    ActionPlannerValidation.RequireAttachmentId(attachmentId);
    ActionPlannerValidation.RequireRevision(revision);
    var block = await plannerRepository.ArchiveAttachmentAsync(
      userId, organizationId, actionId, blockId, attachmentId, revision, ct);
    realtimeBroker.Publish(
      "planner.block.updated",
      organizationId,
      actionId,
      entityId: block.Id,
      revision: block.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: block,
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return Ok(new ActionPlannerRevisionResultDto(block.Id, block.Revision));
  }

  [HttpGet("people")]
  public async Task<IActionResult> GetPeople(
    ulong organizationId,
    ulong actionId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    var people = await plannerRepository.GetPeopleAsync(userId, organizationId, actionId, ct);
    return Ok(people);
  }

  [HttpGet("availability")]
  public async Task<IActionResult> GetAvailability(
    ulong organizationId,
    ulong actionId,
    [FromQuery] string? startDate,
    [FromQuery] string? endDate,
    [FromQuery] ulong? excludeBlockId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionPlannerValidation.RequireScope(organizationId, actionId);
    if (excludeBlockId.HasValue) ActionPlannerValidation.RequireBlockId(excludeBlockId.Value);

    DateOnly? parsedStart = null;
    DateOnly? parsedEnd = null;
    if (!string.IsNullOrWhiteSpace(startDate) || !string.IsNullOrWhiteSpace(endDate))
    {
      var range = ActionPlannerValidation.ParseDateRange(startDate, endDate);
      parsedStart = range.StartDate;
      parsedEnd = range.EndDate;
    }

    var availability = await plannerRepository.GetAvailabilityAsync(
      userId, organizationId, actionId, parsedStart, parsedEnd, excludeBlockId, ct);
    return Ok(availability);
  }
}
