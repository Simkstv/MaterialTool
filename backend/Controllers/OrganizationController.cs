using System.Security.Claims;

using Backend.DTOs.Organization;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/platform/organizations")]
[RequirePasswordConfirmation]
public sealed class OrganizationController(
  OrganizationService organizations,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());
  [HttpPost]
  [RequestSizeLimit(600_000)]
  public async Task<IActionResult> Create(
    [FromBody] CreateOrganizationRequest request,
    CancellationToken ct
  )
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();

    var result = await organizations.CreateAsync(actorId, request, ct);
    return StatusCode(StatusCodes.Status201Created, result);
  }

  [HttpGet]
  public async Task<IActionResult> List(CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    return Ok(await organizations.ListAsync(actorId, ct));
  }

  [HttpPut("{organizationId}/status")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> UpdateStatus(
    ulong organizationId, [FromBody] UpdateOrganizationStatusRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    if (organizationId == 0) return BadRequest();

    var updated = await organizations.UpdateStatusAsync(actorId, organizationId, request, ct);
    realtimeBroker.Publish("organization.status.changed", organizationId,
      actorUserId: actorId, clientId: ReadClientId(), payload: new { status = updated.Status });
    if (updated.Status != "active") realtimeBroker.DisconnectOrganization(organizationId);
    return Ok(updated);
  }

  [HttpGet("{organizationId}")]
  public async Task<IActionResult> GetDetails(ulong organizationId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return Ok(await organizations.GetDetailsAsync(actorId, organizationId, ct));
  }

  [HttpPut("{organizationId}")]
  [RequestSizeLimit(24_000)]
  public Task<IActionResult> UpdateDetails(
    ulong organizationId, [FromBody] UpdateOrganizationDetailsRequest request, CancellationToken ct) =>
    SaveDetails(organizationId, request, platform: true, ct);

  // Administrators of this organization; the slug stays with the platform.
  [HttpPut("~/api/organizations/{organizationId}/details")]
  [RequestSizeLimit(24_000)]
  public Task<IActionResult> UpdateOwnDetails(
    ulong organizationId, [FromBody] UpdateOrganizationDetailsRequest request, CancellationToken ct) =>
    SaveDetails(organizationId, request, platform: false, ct);

  private async Task<IActionResult> SaveDetails(
    ulong organizationId, UpdateOrganizationDetailsRequest request, bool platform, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    if (organizationId == 0) return BadRequest();

    var updated = await organizations.UpdateDetailsAsync(actorId, organizationId, request, ct, platform);
    realtimeBroker.Publish("organization.details.changed", organizationId,
      actorUserId: actorId, clientId: ReadClientId());
    return Ok(updated);
  }

  [HttpPut("{organizationId}/logo")]
  [RequestSizeLimit(600_000)]
  public Task<IActionResult> UpdateLogo(
    ulong organizationId, [FromBody] UpdateOrganizationLogoRequest request, CancellationToken ct) =>
    SaveLogo(organizationId, request, platform: true, ct);

  [HttpPut("~/api/organizations/{organizationId}/logo")]
  [RequestSizeLimit(600_000)]
  public Task<IActionResult> UpdateOwnLogo(
    ulong organizationId, [FromBody] UpdateOrganizationLogoRequest request, CancellationToken ct) =>
    SaveLogo(organizationId, request, platform: false, ct);

  private async Task<IActionResult> SaveLogo(
    ulong organizationId, UpdateOrganizationLogoRequest request, bool platform, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();

    var logoKey = await organizations.UpdateLogoAsync(actorId, organizationId, request, ct, platform);
    realtimeBroker.Publish(
      "organization.logo.changed",
      organizationId,
      actorUserId: actorId,
      clientId: ReadClientId());
    return Ok(new { logoKey });
  }

  [HttpGet("{organizationId}/modules")]
  public async Task<IActionResult> GetModules(ulong organizationId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    return Ok(await organizations.GetModulesAsync(actorId, organizationId, ct));
  }

  [HttpPut("{organizationId}/modules")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> UpdateModules(ulong organizationId,
    [FromBody] UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    var updated = await organizations.UpdateModulesAsync(actorId, organizationId, request, ct);
    realtimeBroker.UpdateDisabledModules(organizationId, OrganizationModulePolicy.Encode(updated));
    realtimeBroker.Publish(
      "organization.modules.changed",
      organizationId,
      actorUserId: actorId,
      clientId: ReadClientId());
    return Ok(updated);
  }

  [HttpGet("~/api/organizations/{organizationId}/logo")]
  [AllowWithoutPasswordConfirmation]
  public async Task<IActionResult> GetLogo(ulong organizationId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();

    var image = await organizations.GetLogoAsync(actorId, organizationId, ct);
    if (image is null) return NotFound();
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    return File(image, "image/png");
  }
}
