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
[Route("api/organizations/{organizationId}/materials/{materialId}/logs")]
public sealed class MaterialLogController(
  MaterialLogRepository logRepository,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishLog(ulong organizationId, uint materialId, uint? revision, ulong userId) =>
    realtimeBroker.Publish(
      "material.log.changed",
      organizationId,
      entityId: materialId.ToString(),
      revision: revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Material);

  [HttpGet]
  public async Task<IActionResult> Get(
    ulong organizationId,
    uint materialId,
    [FromQuery] ulong? beforeId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    var page = await logRepository.GetAsync(userId, organizationId, materialId, beforeId, ct);
    return Ok(page);
  }

  [HttpPost]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Create(
    ulong organizationId,
    uint materialId,
    [FromBody] MaterialLogCreateRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    var values = request.Validate();
    var created = await logRepository.CreateAsync(userId, organizationId, materialId, values, ct);
    PublishLog(organizationId, materialId, 1, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{entryId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Update(
    ulong organizationId,
    uint materialId,
    ulong entryId,
    [FromQuery] uint revision,
    [FromBody] MaterialLogUpdateRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    var values = request.Validate();
    var updated = await logRepository.UpdateAsync(userId, organizationId, materialId, entryId, revision, values, ct);
    PublishLog(organizationId, materialId, revision + 1, userId);
    return Ok(updated);
  }

  [HttpPatch("{entryId}/flags")]
  [RequestSizeLimit(4_000)]
  public async Task<IActionResult> UpdateFlags(
    ulong organizationId,
    uint materialId,
    ulong entryId,
    [FromQuery] uint revision,
    [FromBody] MaterialLogFlagsRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    var values = request.Validate();
    var updated = await logRepository.UpdateFlagsAsync(userId, organizationId, materialId, entryId, revision, values, ct);
    PublishLog(organizationId, materialId, revision + 1, userId);
    return Ok(updated);
  }

  [HttpDelete("{entryId}")]
  public async Task<IActionResult> Delete(
    ulong organizationId,
    uint materialId,
    ulong entryId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    await logRepository.ArchiveAsync(userId, organizationId, materialId, entryId, revision, ct);
    PublishLog(organizationId, materialId, revision + 1, userId);
    return NoContent();
  }
}
