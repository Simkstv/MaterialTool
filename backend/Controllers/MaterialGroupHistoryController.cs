using System.Security.Claims;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-groups/{groupId}/history")]
public sealed class MaterialGroupHistoryController(
  MaterialRepository materials,
  PermissionService permissions,
  UserRepository users
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet]
  public async Task<IActionResult> GetHistory(
    ulong organizationId,
    uint groupId,
    [FromQuery] ulong? beforeId,
    CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    await permissions.RequireOrganizationPermissionAsync(userId, organizationId, "Material.view", ct);
    await permissions.RequireOrganizationPermissionAsync(userId, organizationId, "Material.history", ct);
    await users.RequireOrganizationModuleEnabledAsync(organizationId, OrganizationModulePolicy.MaterialGroups, ct);
    if (groupId == 0 || beforeId == 0)
      throw new AppException(400, "INVALID_MATERIAL_GROUP_HISTORY", "Ungültige Logbuch-Anfrage.");
    return Ok(await materials.GetGroupHistoryAsync(organizationId, groupId, beforeId, ct));
  }
}
