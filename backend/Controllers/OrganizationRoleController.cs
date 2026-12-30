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
public sealed class OrganizationRoleController(UserRepository users, RealtimeEventBroker realtimeBroker) : ControllerBase
{
  private bool TryActor(out ulong actor) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out actor) && actor != 0;

  private void Publish(ulong actor, ulong org) => realtimeBroker.Publish("organization.roles.changed", org,
    actorUserId: actor, clientId: RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString()));

  [HttpGet]
  public async Task<IActionResult> List(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return Ok(await users.GetOrganizationRolesAsync(actor, organizationId, null, ct));
  }

  [HttpPost]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Create(ulong organizationId, [FromBody] OrganizationRoleNameRequest request, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    var result = await users.CreateOrganizationRoleAsync(actor, organizationId, request.Name, ct);
    Publish(actor, organizationId);
    return StatusCode(201,result);
  }

  [HttpPut("{roleId}")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Rename(ulong organizationId, ulong roleId, [FromBody] OrganizationRoleNameRequest request, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    var result = await users.RenameOrganizationRoleAsync(actor, organizationId, roleId, request.Name, ct);
    Publish(actor, organizationId);
    return Ok(result);
  }

  [HttpDelete("{roleId}")]
  public async Task<IActionResult> Delete(ulong organizationId, ulong roleId, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0 || roleId == 0) return BadRequest();
    var result = await users.DeleteOrganizationRoleAsync(actor, organizationId, roleId, ct);
    Publish(actor, organizationId);
    return Ok(result);
  }

  [HttpGet("members/{memberId}")]
  public async Task<IActionResult> GetMember(ulong organizationId, ulong memberId, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0 || memberId == 0) return BadRequest();
    return Ok(await users.GetOrganizationRolesAsync(actor, organizationId, memberId, ct));
  }

  [HttpPut("members/{memberId}")]
  [RequestSizeLimit(16000)]
  public async Task<IActionResult> SetMember(ulong organizationId, ulong memberId,
    [FromBody] OrganizationRoleAssignmentRequest request, CancellationToken ct)
  {
    if (!TryActor(out var actor)) return Unauthorized();
    if (organizationId == 0 || memberId == 0) return BadRequest();
    var result = await users.SetOrganizationMemberRolesAsync(actor, organizationId, memberId, request, ct);
    Publish(actor, organizationId);
    return Ok(result);
  }
}
