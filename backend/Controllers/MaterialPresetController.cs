using System.Security.Claims;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-presets")]
public sealed class MaterialPresetController(
  MaterialPresetRepository presets,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishPreset(ulong organizationId, string? entityId, uint? revision, ulong userId) =>
    realtimeBroker.Publish(
      "material.preset.changed",
      organizationId,
      entityId: entityId,
      revision: revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Material);

  [HttpGet]
  public async Task<IActionResult> Get(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrganization();
    return Ok(await presets.GetAllAsync(id, organizationId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Create(
    ulong organizationId,
    [FromBody] MaterialPresetCatalogWriteRequest request,
    CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrganization();
    if (request is null) throw InvalidPreset();
    var presetId = await presets.CreateAsync(id, organizationId, request.Validate(updating: false), ct);
    PublishPreset(organizationId, presetId.ToString(), 1, id);
    return StatusCode(StatusCodes.Status201Created, new { id = presetId });
  }

  [HttpPut("{presetId}")]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Update(
    ulong organizationId,
    uint presetId,
    [FromBody] MaterialPresetCatalogWriteRequest request,
    CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrganization();
    if (presetId == 0 || request is null) throw InvalidPreset();
    await presets.UpdateAsync(id, organizationId, presetId, request.Validate(updating: true), ct);
    PublishPreset(organizationId, presetId.ToString(), null, id);
    return NoContent();
  }

  [HttpDelete("{presetId}")]
  public async Task<IActionResult> Archive(
    ulong organizationId,
    uint presetId,
    [FromQuery] uint revision,
    CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrganization();
    if (presetId == 0 || revision == 0) throw InvalidPreset();
    await presets.ArchiveAsync(id, organizationId, presetId, revision, ct);
    PublishPreset(organizationId, presetId.ToString(), revision + 1, id);
    return NoContent();
  }

  private static AppException InvalidOrganization() =>
    new(400, "INVALID_ORGANIZATION", "Ungültige Organisations-ID.");

  private static AppException InvalidPreset() =>
    new(400, "INVALID_MATERIAL_PRESET", "Ungültige Vorlagen-ID oder Version.");
}
