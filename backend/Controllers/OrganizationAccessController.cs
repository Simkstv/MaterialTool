using System.Security.Claims;
using Backend.DTOs.Organization;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequirePasswordConfirmation]
public sealed class OrganizationAccessController(OrganizationAccessRepository grants) : ControllerBase
{
  private const string GrantRoute = "api/platform/organizations/{organizationId}/access-grant";

  [HttpPost(GrantRoute)]
  [AllowWithoutOrganizationAccess]
  [RequestSizeLimit(8192)]
  public async Task<IActionResult> Create(
    ulong organizationId, [FromBody] CreateAccessGrantRequest request, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    var reason = OrganizationAccessPolicy.NormalizeReason(request.Reason);
    var minutes = OrganizationAccessPolicy.RequireMinutes(request.Minutes);
    return StatusCode(StatusCodes.Status201Created,
      await grants.CreateAsync(actor, organizationId, reason, minutes, ct));
  }

  [HttpDelete(GrantRoute)]
  [AllowWithoutOrganizationAccess]
  public async Task<IActionResult> End(ulong organizationId, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    await grants.EndAsync(actor, organizationId, ct);
    return NoContent();
  }

  [HttpGet("api/platform/access-grants")]
  [AllowWithoutOrganizationAccess]
  public async Task<IActionResult> List(CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    return Ok(await grants.ListActiveAsync(actor, ct));
  }

  [HttpGet("api/platform/access-memberships")]
  [AllowWithoutOrganizationAccess]
  public async Task<IActionResult> Memberships(CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    return Ok(await grants.ListActiveMembershipsAsync(actor, ct));
  }

  [HttpGet("api/organizations/{organizationId}/access-history")]
  public async Task<IActionResult> History(ulong organizationId, [FromQuery] ulong? beforeId, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    return Ok(await grants.ListHistoryAsync(actor, organizationId, beforeId, ct));
  }

  [HttpGet("api/organizations/{organizationId}/access-history/{grantId}/activities")]
  public async Task<IActionResult> Activities(
    ulong organizationId, ulong grantId, [FromQuery] ulong? beforeId, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    return Ok(await grants.ListActivitiesAsync(actor, organizationId, grantId, beforeId, ct));
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
