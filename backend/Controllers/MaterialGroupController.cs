using System.Security.Claims;
using Backend.DTOs.Material;
using Backend.Exceptions;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-groups")]
public sealed class MaterialGroupController(MaterialService materials) : ControllerBase
{
  private bool TryActor(out ulong id) => ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet]
  public async Task<IActionResult> Get(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    return Ok(await materials.GetGroupsAsync(id, organizationId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Create(ulong organizationId, [FromBody] MaterialGroupWriteRequest request, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    var groupId = await materials.CreateGroupAsync(id, organizationId, request, ct);
    return StatusCode(StatusCodes.Status201Created, new { id = groupId });
  }

  [HttpPut("{groupId}")]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> Update(ulong organizationId, uint groupId, [FromBody] MaterialGroupWriteRequest request, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (groupId == 0) throw Invalid();
    await materials.UpdateGroupAsync(id, organizationId, groupId, request, ct);
    return NoContent();
  }

  [HttpDelete("{groupId}")]
  public async Task<IActionResult> Archive(ulong organizationId, uint groupId, [FromQuery] uint revision, CancellationToken ct)
  {
    if (!TryActor(out var id)) return Unauthorized();
    if (groupId == 0 || revision == 0) throw Invalid();
    await materials.ArchiveGroupAsync(id, organizationId, groupId, revision, ct);
    return NoContent();
  }

  private static AppException Invalid() => new(400, "INVALID_MATERIAL_GROUP", "Ungültige Gruppen-ID oder Version.");
}
