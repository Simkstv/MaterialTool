using System.Security.Claims;
using Backend.DTOs.Organization;
using Backend.DTOs.Scanner;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}")]
public sealed class ScannerDamageController(
  ScannerDamageRepository repository,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishEvent(string type, ulong organizationId, ulong? actionId, string? entityId, ulong userId, int? moduleFlag) =>
    realtimeBroker.Publish(
      type,
      organizationId,
      actionId: actionId,
      entityId: entityId,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: moduleFlag);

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

  [HttpGet("scanner/actions")]
  public async Task<IActionResult> GetActions(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    return Ok(await repository.GetActionsAsync(actorId, organizationId, ct));
  }

  [HttpGet("scanner/actions/{actionId}/open-items")]
  public async Task<IActionResult> GetOpenItems(ulong organizationId, string actionId, CancellationToken ct)
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedActionId = ScannerDamageValidation.ParseRequiredBigIntId(actionId, "Aktions-ID");
    return Ok(await repository.GetOpenItemsAsync(actorId, organizationId, parsedActionId, ct));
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
    var updated = await repository.AssignQrCodeAsync(actorId, organizationId, materialId, request, ct);
    PublishEvent("material.changed", organizationId, null, materialId.ToString(), actorId, OrganizationModulePolicy.Material);
    return Ok(updated);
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
  [RequestSizeLimit(8_000_000)]
  public async Task<IActionResult> CreateReturn(
    ulong organizationId,
    [FromBody] CreateMaterialReturnRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var result = await repository.CreateReturnAsync(actorId, organizationId, request, ct);
    var actionId = ulong.TryParse(result.ReturnEntry.ActionId, out var parsedAid) && parsedAid > 0 ? parsedAid : (ulong?)null;
    PublishEvent("scanner.return.changed", organizationId, actionId, result.ReturnEntry.Id, actorId, OrganizationModulePolicy.Scanner);
    PublishEvent("material.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    if (result.DamageReport is not null)
      PublishEvent("damage.changed", organizationId, actionId, result.DamageReport.Id, actorId, OrganizationModulePolicy.Damages);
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
    var result = await repository.CorrectReturnAsync(actorId, organizationId, parsedReturnId, request, ct);
    var actionId = ulong.TryParse(result.ReturnEntry.ActionId, out var parsedAid) && parsedAid > 0 ? parsedAid : (ulong?)null;
    PublishEvent("scanner.return.changed", organizationId, actionId, result.ReturnEntry.Id, actorId, OrganizationModulePolicy.Scanner);
    PublishEvent("material.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    return Ok(result);
  }

  [HttpPost("scanner/returns/{returnId}/undo")]
  [RequestSizeLimit(8_192)]
  public async Task<IActionResult> UndoReturn(
    ulong organizationId,
    string returnId,
    [FromBody] UndoMaterialReturnRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedReturnId = ScannerDamageValidation.ParseRequiredBigIntId(returnId, "Rückgabe-ID");
    var result = await repository.UndoReturnAsync(actorId, organizationId, parsedReturnId, request, ct);
    var actionId = ulong.TryParse(result.Action?.Id, out var parsedAid) ? parsedAid : (ulong?)null;
    PublishEvent("scanner.return.changed", organizationId, actionId, parsedReturnId.ToString(), actorId, OrganizationModulePolicy.Scanner);
    PublishEvent("material.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, result.Material.Id.ToString(), actorId, OrganizationModulePolicy.Material);
    if (result.ArchivedDamageReportId is not null)
      PublishEvent("damage.changed", organizationId, actionId, result.ArchivedDamageReportId, actorId, OrganizationModulePolicy.Damages);
    return Ok(result);
  }

  // --------------------------------------------------
  // Damage report endpoints
  // --------------------------------------------------

  [HttpPost("damages/{damageId}/undo")]
  [RequestSizeLimit(8_192)]
  public async Task<IActionResult> UndoDamage(
    ulong organizationId,
    string damageId,
    [FromBody] UndoDamageReportRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var parsedDamageId = ScannerDamageValidation.ParseRequiredBigIntId(damageId, "Schadens-ID");
    var materialId = await repository.UndoDamageAsync(actorId, organizationId, parsedDamageId, request, ct);
    PublishEvent("damage.changed", organizationId, null, parsedDamageId.ToString(), actorId, OrganizationModulePolicy.Damages);
    PublishEvent("material.changed", organizationId, null, materialId.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, materialId.ToString(), actorId, OrganizationModulePolicy.Material);
    return NoContent();
  }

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
  [RequestSizeLimit(36_000_000)]
  public async Task<IActionResult> CreateDamage(
    ulong organizationId,
    [FromBody] CreateDamageReportRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var actorId)) return Unauthorized();
    if (organizationId == 0) throw InvalidOrg();
    var created = await repository.CreateDamageAsync(actorId, organizationId, request, ct);
    var actionId = ulong.TryParse(created.ActionId, out var parsedAid) && parsedAid > 0 ? parsedAid : (ulong?)null;
    PublishEvent("damage.changed", organizationId, actionId, created.Id, actorId, OrganizationModulePolicy.Damages);
    PublishEvent("material.changed", organizationId, null, created.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, created.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("damages/{damageId}")]
  [RequestSizeLimit(36_000_000)]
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
    var updated = await repository.UpdateDamageAsync(actorId, organizationId, parsedDamageId, request, ct);
    var actionId = ulong.TryParse(updated.ActionId, out var parsedAid) && parsedAid > 0 ? parsedAid : (ulong?)null;
    PublishEvent("damage.changed", organizationId, actionId, updated.Id, actorId, OrganizationModulePolicy.Damages);
    PublishEvent("material.changed", organizationId, null, updated.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, updated.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    return Ok(updated);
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
    var updated = await repository.UpdateDamageStatusAsync(actorId, organizationId, parsedDamageId, request, ct);
    var actionId = ulong.TryParse(updated.ActionId, out var parsedAid) && parsedAid > 0 ? parsedAid : (ulong?)null;
    PublishEvent("damage.changed", organizationId, actionId, updated.Id, actorId, OrganizationModulePolicy.Damages);
    PublishEvent("material.changed", organizationId, null, updated.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    PublishEvent("material.log.changed", organizationId, null, updated.MaterialId.ToString(), actorId, OrganizationModulePolicy.Material);
    return Ok(updated);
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
    PublishEvent("damage.changed", organizationId, null, damageId, actorId, OrganizationModulePolicy.Damages);
    PublishEvent("material.log.changed", organizationId, null, null, actorId, OrganizationModulePolicy.Material);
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
