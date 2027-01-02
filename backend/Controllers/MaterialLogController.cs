using System.Net.Http.Headers;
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

  private void PublishLog(ulong organizationId, uint materialId, uint? revision, ulong userId, bool materialChanged = false, ulong? damageId = null)
  {
    var clientId = ReadClientId();
    realtimeBroker.Publish(
      "material.log.changed",
      organizationId,
      entityId: materialId.ToString(),
      revision: revision,
      actorUserId: userId,
      clientId: clientId,
      requiredModuleFlag: OrganizationModulePolicy.Material);
    if (materialChanged)
    {
      realtimeBroker.Publish(
        "material.changed",
        organizationId,
        entityId: materialId.ToString(),
        actorUserId: userId,
        clientId: clientId,
        requiredModuleFlag: OrganizationModulePolicy.Material);
    }
    if (damageId.HasValue)
    {
      realtimeBroker.Publish(
        "damage.changed",
        organizationId,
        entityId: damageId.Value.ToString(),
        actorUserId: userId,
        clientId: clientId,
        requiredModuleFlag: OrganizationModulePolicy.Damages);
    }
  }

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
  [RequestSizeLimit(8_000_000)]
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
    var result = await logRepository.CreateAsync(userId, organizationId, materialId, values, ct);
    PublishLog(organizationId, materialId, 1, userId, result.MaterialStatusChanged);
    return StatusCode(StatusCodes.Status201Created, result.Entry);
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
    var result = await logRepository.UpdateAsync(userId, organizationId, materialId, entryId, revision, values, ct);
    PublishLog(organizationId, materialId, revision + 1, userId, result.MaterialStatusChanged);
    return Ok(result.Entry);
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
    var result = await logRepository.UpdateFlagsAsync(userId, organizationId, materialId, entryId, revision, values, ct);
    PublishLog(organizationId, materialId, revision + 1, userId, result.MaterialStatusChanged, result.DamageReportId);
    return Ok(result.Entry);
  }

  [HttpPost("{entryId}/photo")]
  [RequestSizeLimit(8_000_000)]
  public async Task<IActionResult> UploadPhoto(
    ulong organizationId,
    uint materialId,
    ulong entryId,
    [FromBody] MaterialLogPhotoUploadRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    if (entryId == 0) MaterialLogValidation.RequireEntryRevision(0, 1);
    var photo = request.Validate();
    var updated = await logRepository.UploadPhotoAsync(userId, organizationId, materialId, entryId, photo, ct);
    PublishLog(organizationId, materialId, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpGet("photos/{photoId}")]
  public async Task<IActionResult> GetPhoto(
    ulong organizationId,
    uint materialId,
    ulong photoId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, materialId);
    MaterialLogValidation.RequirePhotoScope(organizationId, photoId);
    var photo = await logRepository.GetPhotoAsync(userId, organizationId, materialId, photoId, ct);
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    Response.Headers["Content-Disposition"] = new ContentDispositionHeaderValue("inline")
    {
      FileNameStar = photo.FileName,
    }.ToString();
    return File(photo.Content, photo.ContentType);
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
    var archived = await logRepository.ArchiveAsync(userId, organizationId, materialId, entryId, revision, ct);
    PublishLog(organizationId, materialId, revision + 1, userId, archived.MaterialStatusChanged, archived.DamageReportId);
    return NoContent();
  }
}
