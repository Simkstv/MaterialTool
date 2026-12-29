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
public sealed class OrganizationController(OrganizationService organizations) : ControllerBase
{
  [HttpPost]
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
}
