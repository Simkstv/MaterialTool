using System.Security.Claims;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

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

  [HttpPost("blocks")]
  [RequestSizeLimit(64_000)]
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
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("blocks/{blockId}")]
  [RequestSizeLimit(64_000)]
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
        NotesHtml = request.NotesHtml,
        PreferredCol = request.PreferredCol,
        Revision = revision,
        PeopleUserIds = request.PeopleUserIds,
        Materials = request.Materials,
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
    await plannerRepository.ArchiveBlockAsync(userId, organizationId, actionId, blockId, revision, ct);
    realtimeBroker.Publish(
      "planner.block.archived",
      organizationId,
      actionId,
      entityId: blockId.ToString(),
      revision: revision + 1,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return NoContent();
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
