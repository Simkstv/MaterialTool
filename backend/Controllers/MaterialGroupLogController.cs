using System.Security.Claims;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-groups/{groupId}/logs")]
public sealed class MaterialGroupLogController(
  MaterialGroupLogRepository logs,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishGroupLog(ulong organizationId, uint groupId, uint? revision, ulong userId) =>
    realtimeBroker.Publish(
      "material.group.log.changed",
      organizationId,
      entityId: groupId.ToString(),
      revision: revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.MaterialGroups);
  [HttpGet]
  public async Task<IActionResult> GetFeed(ulong organizationId, uint groupId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    return Ok(await logs.GetFeedAsync(userId, organizationId, groupId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Create(ulong organizationId, uint groupId,
    [FromBody] MaterialLogCreateRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    var created = await logs.CreateAsync(userId, organizationId, groupId, request.Validate(), ct);
    PublishGroupLog(organizationId, groupId, 1, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{entryId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Update(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, [FromBody] MaterialLogUpdateRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    var updated = await logs.UpdateAsync(userId, organizationId, groupId, entryId, revision, request.Validate(), ct);
    PublishGroupLog(organizationId, groupId, revision + 1, userId);
    return Ok(updated);
  }

  [HttpPatch("{entryId}/flags")]
  [RequestSizeLimit(2_048)]
  public async Task<IActionResult> UpdateFlags(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, [FromBody] MaterialLogFlagsRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    var updated = await logs.UpdateFlagsAsync(userId, organizationId, groupId, entryId, revision, request.Validate(), ct);
    PublishGroupLog(organizationId, groupId, revision + 1, userId);
    return Ok(updated);
  }

  [HttpDelete("{entryId}")]
  public async Task<IActionResult> Delete(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    await logs.ArchiveAsync(userId, organizationId, groupId, entryId, revision, ct);
    PublishGroupLog(organizationId, groupId, revision + 1, userId);
    return NoContent();
  }

  private bool TryActor(out ulong userId) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != 0;
}
