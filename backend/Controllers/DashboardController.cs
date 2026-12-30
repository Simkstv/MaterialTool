using System.Security.Claims;
using Backend.DTOs.Action;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/dashboard")]
public sealed class DashboardController(
  DashboardRepository dashboardRepository
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet("summary")]
  public async Task<IActionResult> GetSummary(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    return Ok(await dashboardRepository.GetSummaryAsync(userId, organizationId, ct));
  }
}
