using System.Security.Claims;

using Backend.Services;
using Backend.DTOs.Material;
using Backend.Exceptions;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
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

    return new JsonResult(materials, MaterialInventoryJson.Options);
  }

  [HttpGet("{materialId}/history")]
  public async Task<IActionResult> GetHistory(ulong organizationId, uint materialId,
    [FromQuery] ulong? beforeId, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId == 0)
      return Unauthorized();
    var page = await materialService.GetHistoryAsync(userId, organizationId, materialId, beforeId, ct);
    return Ok(page);
  }

  [HttpPost]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Create(ulong organizationId, [FromBody] MaterialWriteRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId == 0)
      return Unauthorized();
    var id = await materialService.CreateAsync(userId, organizationId, request, ct);
    return StatusCode(StatusCodes.Status201Created, new { id });
  }

  [HttpPost("from-preset")]
  [RequestSizeLimit(64_000)]
  public async Task<IActionResult> CreateFromPreset(ulong organizationId, [FromBody] MaterialPresetRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId == 0)
      return Unauthorized();
    var ids = await materialService.CreateFromPresetAsync(userId, organizationId, request, ct);
    return StatusCode(StatusCodes.Status201Created, new { ids });
  }

  // PUT and DELETE require the revision captured when the client read the material.
  [HttpPut("{materialId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> Update(ulong organizationId, uint materialId, [FromQuery] uint revision, [FromBody] MaterialWriteRequest request, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId == 0)
      return Unauthorized();
    RequireRevision(materialId, revision);
    await materialService.UpdateAsync(userId, organizationId, materialId, revision, request, ct);
    return NoContent();
  }

  [HttpDelete("{materialId}")]
  public async Task<IActionResult> Delete(ulong organizationId, uint materialId, [FromQuery] uint revision, CancellationToken ct)
  {
    if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId == 0)
      return Unauthorized();
    RequireRevision(materialId, revision);
    await materialService.DeleteAsync(userId, organizationId, materialId, revision, ct);
    return NoContent();
  }

  private static void RequireRevision(uint materialId, uint revision)
  {
    if (materialId == 0 || revision == 0)
      throw new AppException(400, "INVALID_MATERIAL_REVISION", "Material-ID und Version sind erforderlich.");
  }
}