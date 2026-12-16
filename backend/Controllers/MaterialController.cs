using System.Security.Claims;

using Backend.Services;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[Route("api/organizations/{organizationId}/materials")]
public sealed class MaterialController(
  MaterialService materialService
) : ControllerBase
{
  // --------------------------------------------------
  // Alle Materialien abrufen
  // --------------------------------------------------

  [HttpGet]
  public async Task<IActionResult> GetAll(
    ulong organizationId,
    CancellationToken ct
  )
  {
    if (!ulong.TryParse(
      User.FindFirstValue(ClaimTypes.NameIdentifier),
      out var userId
    ))
    {
      return Unauthorized();
    }

    var materials = await materialService.GetAllAsync(
      userId,
      organizationId,
      ct
    );

    return Ok(materials);
  }
}