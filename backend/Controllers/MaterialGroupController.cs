using System.Globalization;
using System.Security.Claims;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-groups")]
public sealed class MaterialGroupController(
  MaterialService materials,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private bool TryActor(out ulong id) => ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishGroup(ulong organizationId, string? entityId, uint? revision, ulong userId) =>
    realtimeBroker.Publish(
      "material.group.changed",
      organizationId,
      entityId: entityId,
      revision: revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.MaterialGroups);

  [HttpGet]
  public async Task<IActionResult> Get(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    return Ok(await materials.GetGroupsAsync(id, organizationId, ct));
  }

  [HttpGet("{groupId}/bookings")]
  public async Task<IActionResult> GetBookings(
    ulong organizationId,
    uint groupId,
    [FromQuery] string? from,
    [FromQuery] string? to,
    CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (groupId == 0) throw Invalid();
    var start = ParseOptionalDate(from);
    var end = ParseOptionalDate(to);
    return Ok(await materials.GetGroupBookingsAsync(id, organizationId, groupId, start, end, ct));
  }

  [HttpPost]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Create(ulong organizationId, [FromBody] MaterialGroupWriteRequest request, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    var groupId = await materials.CreateGroupAsync(id, organizationId, request, ct);
    PublishGroup(organizationId, groupId.ToString(), 1, id);
    return StatusCode(StatusCodes.Status201Created, new { id = groupId });
  }

  [HttpPut("{groupId}")]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Update(ulong organizationId, uint groupId, [FromBody] MaterialGroupWriteRequest request, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (groupId == 0) throw Invalid();
    var updated = await materials.UpdateGroupAsync(id, organizationId, groupId, request, ct);
    PublishGroup(organizationId, groupId.ToString(), updated.Revision, id);
    return Ok(updated);
  }

  [HttpDelete("{groupId}")]
  public async Task<IActionResult> Archive(ulong organizationId, uint groupId, [FromQuery] uint revision, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (groupId == 0 || revision == 0) throw Invalid();
    await materials.ArchiveGroupAsync(id, organizationId, groupId, revision, ct);
    PublishGroup(organizationId, groupId.ToString(), revision + 1, id);
    return NoContent();
  }

  private static DateOnly? ParseOptionalDate(string? value)
  {
    if (string.IsNullOrWhiteSpace(value)) return null;
    if (!DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
      throw new AppException(400, "INVALID_BOOKING_RANGE", "Ungültiges Datumsformat (erwartet: YYYY-MM-DD).");
    return parsed;
  }

  private static AppException Invalid() => new(400, "INVALID_MATERIAL_GROUP", "Ungültige Gruppen-ID oder Version.");
}
