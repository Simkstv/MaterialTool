using System.Security.Claims;
using Backend.DTOs.Material;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/material-groups/{groupId}/logs")]
public sealed class MaterialGroupLogController(MaterialGroupLogRepository logs) : ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> GetFeed(ulong organizationId, uint groupId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    return Ok(await logs.GetFeedAsync(userId, organizationId, groupId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Create(ulong organizationId, uint groupId,
    [FromBody] MaterialLogCreateRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    var created = await logs.CreateAsync(userId, organizationId, groupId, request.Validate(), ct);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{entryId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Update(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, [FromBody] MaterialLogUpdateRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    return Ok(await logs.UpdateAsync(userId, organizationId, groupId, entryId, revision, request.Validate(), ct));
  }

  [HttpPatch("{entryId}/flags")]
  [RequestSizeLimit(2_048)]
  public async Task<IActionResult> UpdateFlags(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, [FromBody] MaterialLogFlagsRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    return Ok(await logs.UpdateFlagsAsync(userId, organizationId, groupId, entryId, revision, request.Validate(), ct));
  }

  [HttpDelete("{entryId}")]
  public async Task<IActionResult> Delete(ulong organizationId, uint groupId, ulong entryId,
    [FromQuery] uint revision, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    MaterialLogValidation.RequireScope(organizationId, groupId);
    MaterialLogValidation.RequireEntryRevision(entryId, revision);
    await logs.ArchiveAsync(userId, organizationId, groupId, entryId, revision, ct);
    return NoContent();
  }

  private bool TryActor(out ulong userId) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != 0;
}
