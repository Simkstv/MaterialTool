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
[Route("api/organizations/{organizationId}/roles")]
[RequirePasswordConfirmation]
public sealed class OrganizationRoleController(UserRepository users, RealtimeEventBroker realtimeBroker) : ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> List(ulong organizationId, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return Ok(await users.ListOrganizationRolesAsync(actorId, organizationId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Create(ulong organizationId,
    [FromBody] CreateOrganizationRoleRequest request, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    var result = await users.CreateOrganizationRoleAsync(actorId, organizationId, request.Name, ct);
    return StatusCode(StatusCodes.Status201Created, result);
  }

  [HttpPut("{roleId}")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Rename(ulong organizationId, ulong roleId,
    [FromBody] RenameOrganizationRoleRequest request, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    return Ok(await users.RenameOrganizationRoleAsync(actorId, organizationId, roleId,
      request.Name, request.ExpectedName, ct));
  }

  [HttpDelete("{roleId}")]
  public async Task<IActionResult> Delete(ulong organizationId, ulong roleId, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    await users.DeleteOrganizationRoleAsync(actorId, organizationId, roleId, ct);
    return NoContent();
  }

  [HttpGet("{roleId}/members")]
  public async Task<IActionResult> Members(ulong organizationId, ulong roleId,
    [FromQuery] string? search, [FromQuery] ulong? afterId, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    return Ok(await users.ListOrganizationRoleMembersAsync(actorId, organizationId, roleId, search, afterId, ct));
  }

  [HttpPut("{roleId}/members/{memberId}")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> SetMember(ulong organizationId, ulong roleId, ulong memberId,
    [FromBody] SetOrganizationRoleMemberRequest request, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0 || memberId == 0 || !request.Assigned.HasValue)
      return BadRequest(new { message = "Ungültige Rollenzuweisung." });
    var changed = await users.SetOrganizationRoleMemberAsync(actorId, organizationId, roleId,
      memberId, request.Assigned.Value, ct);
    if (changed)
      realtimeBroker.Publish("user.changed", organizationId,
        entityId: memberId.ToString(System.Globalization.CultureInfo.InvariantCulture),
        actorUserId: actorId,
        clientId: RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString()));
    return NoContent();
  }

  [HttpGet("{roleId}/permissions")]
  public async Task<IActionResult> Permissions(ulong organizationId, ulong roleId, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    return Ok(await users.GetOrganizationRolePermissionsAsync(actorId, organizationId, roleId, ct));
  }

  [HttpPut("{roleId}/permissions")]
  [RequestSizeLimit(192_000)]
  public async Task<IActionResult> UpdatePermissions(ulong organizationId, ulong roleId,
    [FromBody] UpdateOrganizationRolePermissionsRequest request, CancellationToken ct)
  {
    if (!Actor(out var actorId)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    var changed = await users.UpdateOrganizationRolePermissionsAsync(actorId, organizationId, roleId, request, ct);
    if (changed)
      realtimeBroker.Publish("role.permissions.changed", organizationId,
        entityId: roleId.ToString(System.Globalization.CultureInfo.InvariantCulture),
        actorUserId: actorId,
        clientId: RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString()));
    return NoContent();
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
