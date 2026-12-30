using System.Security.Claims;
using Backend.DTOs.Scanner;
using Backend.Exceptions;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}")]
public sealed class ScannerDamageController(ScannerDamageRepository repository) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  // --------------------------------------------------
  // Scanner endpoints
  // --------------------------------------------------

  [HttpGet("scanner/lookup")]
  public async Task<IActionResult> Lookup(
    ulong organizationId,
    [FromQuery] string? code,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    return Ok(await repository.LookupByCodeAsync(actorId, organizationId, code ?? string.Empty, ct));
  }

  [HttpPut("scanner/materials/{materialId}/qr-code")]
  [RequestSizeLimit(8_192)]
  public async Task<IActionResult> AssignQrCode(
    ulong organizationId,
    uint materialId,
    [FromBody] AssignQrCodeRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    return Ok(await repository.AssignQrCodeAsync(actorId, organizationId, materialId, request, ct));
  }

  [HttpGet("scanner/returns")]
  public async Task<IActionResult> GetReturns(
    ulong organizationId,
    [FromQuery] uint? materialId,
    [FromQuery] string? actionId,
    [FromQuery] string? beforeId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedActionId = ScannerDamageValidation.ParseOptionalBigIntId(actionId, "Aktions-ID");
    var parsedBeforeId = ScannerDamageValidation.ParseOptionalBigIntId(beforeId, "Cursor-ID");
    return Ok(await repository.GetReturnsAsync(actorId, organizationId, materialId, parsedActionId, parsedBeforeId, ct));
  }

  [HttpPost("scanner/returns")]
  [RequestSizeLimit(3_500_000)]
  public async Task<IActionResult> CreateReturn(
    ulong organizationId,
    [FromBody] CreateMaterialReturnRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var result = await repository.CreateReturnAsync(actorId, organizationId, request, ct);
    return StatusCode(StatusCodes.Status201Created, result);
  }

  [HttpPost("scanner/returns/{returnId}/correct")]
  [RequestSizeLimit(32_768)]
  public async Task<IActionResult> CorrectReturn(
    ulong organizationId,
    string returnId,
    [FromBody] CorrectMaterialReturnRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedReturnId = ScannerDamageValidation.ParseRequiredBigIntId(returnId, "Rückgabe-ID");
    return Ok(await repository.CorrectReturnAsync(actorId, organizationId, parsedReturnId, request, ct));
  }

  // --------------------------------------------------
  // Damage report endpoints
  // --------------------------------------------------

  [HttpGet("damages")]
  public async Task<IActionResult> GetDamages(
    ulong organizationId,
    [FromQuery] string? repairStatus,
    [FromQuery] uint? materialId,
    [FromQuery] string? actionId,
    [FromQuery] string? beforeId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedActionId = ScannerDamageValidation.ParseOptionalBigIntId(actionId, "Aktions-ID");
    var parsedBeforeId = ScannerDamageValidation.ParseOptionalBigIntId(beforeId, "Cursor-ID");
    return Ok(await repository.GetDamagesAsync(
      actorId, organizationId, repairStatus, materialId, parsedActionId, parsedBeforeId, ct));
  }

  [HttpPost("damages")]
  [RequestSizeLimit(16_000_000)]
  public async Task<IActionResult> CreateDamage(
    ulong organizationId,
    [FromBody] CreateDamageReportRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var created = await repository.CreateDamageAsync(actorId, organizationId, request, ct);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("damages/{damageId}")]
  [RequestSizeLimit(16_000_000)]
  public async Task<IActionResult> UpdateDamage(
    ulong organizationId,
    string damageId,
    [FromBody] UpdateDamageReportRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedDamageId = ScannerDamageValidation.ParseRequiredBigIntId(damageId, "Schadens-ID");
    return Ok(await repository.UpdateDamageAsync(actorId, organizationId, parsedDamageId, request, ct));
  }

  [HttpPatch("damages/{damageId}/status")]
  [RequestSizeLimit(16_384)]
  public async Task<IActionResult> UpdateDamageStatus(
    ulong organizationId,
    string damageId,
    [FromBody] UpdateDamageStatusRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedDamageId = ScannerDamageValidation.ParseRequiredBigIntId(damageId, "Schadens-ID");
    return Ok(await repository.UpdateDamageStatusAsync(actorId, organizationId, parsedDamageId, request, ct));
  }

  [HttpDelete("damages/{damageId}")]
  public async Task<IActionResult> ArchiveDamage(
    ulong organizationId,
    string damageId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedDamageId = ScannerDamageValidation.ParseRequiredBigIntId(damageId, "Schadens-ID");
    await repository.ArchiveDamageAsync(actorId, organizationId, parsedDamageId, revision, ct);
    return NoContent();
  }

  [HttpGet("damages/photos/{photoId}")]
  public async Task<IActionResult> GetPhoto(
    ulong organizationId,
    string photoId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedPhotoId = ScannerDamageValidation.ParseRequiredBigIntId(photoId, "Foto-ID");
    var photo = await repository.GetPhotoAsync(actorId, organizationId, parsedPhotoId, ct);
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    return File(photo.Content, photo.ContentType);
  }

  private static AppException InvalidOrg() =>
    new(400, "INVALID_ORGANIZATION", "Ungültige Organisations-ID.");
}
