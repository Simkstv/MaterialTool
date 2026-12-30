using System.Security.Claims;
using Backend.DTOs.Organization;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/roles")]
public sealed class OrganizationRoleController(UserRepository users) : ControllerBase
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

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
