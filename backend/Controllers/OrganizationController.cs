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
  public async Task<IActionResult> UpdateDetails(
    ulong organizationId, [FromBody] UpdateOrganizationDetailsRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    if (organizationId == 0) return BadRequest();

    var updated = await organizations.UpdateDetailsAsync(actorId, organizationId, request, ct);
    realtimeBroker.Publish("organization.details.changed", organizationId,
      actorUserId: actorId, clientId: ReadClientId());
    return Ok(updated);
  }

  [HttpPut("{organizationId}/logo")]
  [RequestSizeLimit(600_000)]
  public async Task<IActionResult> UpdateLogo(
    ulong organizationId, [FromBody] UpdateOrganizationLogoRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();

    var logoKey = await organizations.UpdateLogoAsync(actorId, organizationId, request, ct);
    realtimeBroker.Publish(
      "organization.logo.changed",
      organizationId,
      actorUserId: actorId,
      clientId: ReadClientId());
    return Ok(new { logoKey });
  }

  // Platform admins release or lock modules for an organization.
  [HttpGet("{organizationId}/modules")]
  public async Task<IActionResult> GetReleasedModules(ulong organizationId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    return Ok(await organizations.GetReleasedModulesAsync(actorId, organizationId, ct));
  }

  [HttpPut("{organizationId}/modules")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> UpdateReleasedModules(ulong organizationId,
    [FromBody] UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    var updated = await organizations.UpdateReleasedModulesAsync(actorId, organizationId, request, ct);
    PublishModulesChanged(organizationId, actorId, updated.DisabledMask);
    return Ok(updated.Result);
  }

  // Organization admins switch released modules on or off for their own organization.
  [HttpGet("~/api/organizations/{organizationId}/modules")]
  public async Task<IActionResult> GetModules(ulong organizationId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    return Ok(await organizations.GetModulesAsync(actorId, organizationId, ct));
  }

  [HttpPut("~/api/organizations/{organizationId}/modules")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> UpdateModules(ulong organizationId,
    [FromBody] UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) || actorId == 0)
      return Unauthorized();
    var updated = await organizations.UpdateModulesAsync(actorId, organizationId, request, ct);
    PublishModulesChanged(organizationId, actorId, updated.DisabledMask);
    return Ok(updated.Result);
  }

  private void PublishModulesChanged(ulong organizationId, ulong actorId, int disabledMask)
  {
    realtimeBroker.UpdateDisabledModules(organizationId, disabledMask);
    realtimeBroker.Publish("organization.modules.changed", organizationId,
      actorUserId: actorId, clientId: ReadClientId());
  }

  [HttpGet("~/api/organizations/{organizationId}/logo")]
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
