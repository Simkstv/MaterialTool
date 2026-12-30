using System.Security.Claims;
using Backend.DTOs.Auth;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Backend.Controllers;

[ApiController]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequirePasswordConfirmation]
public sealed class AccountRequestController(
  AccountRequestRepository accountRequests,
  RealtimeEventBroker realtimeBroker
) : ControllerBase
{
  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());
  [HttpGet("/api/auth/registration-organizations")]
  [AllowAnonymous]
  public async Task<IActionResult> GetRegistrationOrganizations(CancellationToken ct)
  {
    var organizations = await accountRequests.GetRegistrationOrganizationsAsync(ct);
    return Ok(organizations);
  }

  [HttpPost("/api/auth/signup-requests")]
  [AllowAnonymous]
  [EnableRateLimiting("signup")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> CreateSignupRequest(
    [FromBody] CreateAccountRequestDto request,
    CancellationToken ct
  )
  {
    var validated = AccountRequestValidation.ValidateCreate(request);
    await accountRequests.CreateRequestAsync(validated, ct);
    if (validated.OrganizationId is { } organizationId)
      realtimeBroker.Publish("account_request.changed", organizationId);

    return StatusCode(StatusCodes.Status202Accepted, new
    {
      message = "Wenn deine Angaben gültig sind, wurde deine Account-Anfrage entgegengenommen und wird geprüft."
    });
  }

  [HttpGet("/api/organizations/{organizationId}/account-requests")]
  [Authorize]
  public async Task<IActionResult> ListForOrganization(
    string organizationId,
    [FromQuery] string? status = null,
    CancellationToken ct = default
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var orgId = ParseRouteId(organizationId, "INVALID_ORGANIZATION", "Ungültige Organisations-ID.");
    if (!AccountRequestValidation.IsValidStatus(status, out var normalizedStatus))
      throw new AppException(400, "INVALID_STATUS", "Ungültiger Anfragestatus.");

    var items = await accountRequests.ListForOrganizationAsync(actorId, orgId, normalizedStatus, ct);
    return Ok(items);
  }

  [HttpGet("/api/platform/account-requests")]
  [Authorize]
  public async Task<IActionResult> ListForPlatform(
    [FromQuery] string? status = null,
    CancellationToken ct = default
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    if (!AccountRequestValidation.IsValidStatus(status, out var normalizedStatus))
      throw new AppException(400, "INVALID_STATUS", "Ungültiger Anfragestatus.");

    return Ok(await accountRequests.ListForPlatformAsync(actorId, normalizedStatus, ct));
  }

  [HttpPost("/api/organizations/{organizationId}/account-requests/{requestId}/approve")]
  [Authorize]
  public async Task<IActionResult> Approve(
    string organizationId,
    string requestId,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var orgId = ParseRouteId(organizationId, "INVALID_ORGANIZATION", "Ungültige Organisations-ID.");
    var reqId = ParseRouteId(requestId, "INVALID_REQUEST_ID", "Ungültige Anfrage-ID.");

    var result = await accountRequests.ApproveAsync(actorId, orgId, reqId, ct);
    realtimeBroker.Publish("account_request.changed", orgId, entityId: reqId.ToString(), actorUserId: actorId, clientId: ReadClientId());
    realtimeBroker.Publish("user.changed", orgId, entityId: result.UserId, actorUserId: actorId, clientId: ReadClientId());
    return Ok(result);
  }

  [HttpPost("/api/organizations/{organizationId}/account-requests/{requestId}/reject")]
  [Authorize]
  public async Task<IActionResult> Reject(
    string organizationId,
    string requestId,
    [FromBody] RejectAccountRequestDto? body,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var orgId = ParseRouteId(organizationId, "INVALID_ORGANIZATION", "Ungültige Organisations-ID.");
    var reqId = ParseRouteId(requestId, "INVALID_REQUEST_ID", "Ungültige Anfrage-ID.");

    if (!AccountRequestValidation.IsValidRejectionReason(body?.Reason, out var reason))
      throw new AppException(400, "INVALID_REJECTION_REASON", "Die Begründung darf maximal 255 Zeichen lang sein.");

    var updated = await accountRequests.RejectAsync(actorId, orgId, reqId, reason, ct);
    realtimeBroker.Publish("account_request.changed", orgId, entityId: reqId.ToString(), actorUserId: actorId, clientId: ReadClientId());
    return Ok(updated);
  }

  // Requests for a new organization have no organization yet and are decided by platform admins only.
  [HttpPost("/api/platform/account-requests/{requestId}/approve")]
  [Authorize]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> ApproveNewOrganization(
    string requestId,
    [FromBody] ApproveOrganizationRequestDto body,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var reqId = ParseRouteId(requestId, "INVALID_REQUEST_ID", "Ungültige Anfrage-ID.");
    var (name, slug, _) = OrganizationService.ValidateDetails(body.Name, body.Slug, null);
    return Ok(await accountRequests.ApproveNewOrganizationAsync(actorId, reqId, name, slug, ct));
  }

  [HttpPost("/api/platform/account-requests/{requestId}/reject")]
  [Authorize]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> RejectNewOrganization(
    string requestId,
    [FromBody] RejectAccountRequestDto? body,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var reqId = ParseRouteId(requestId, "INVALID_REQUEST_ID", "Ungültige Anfrage-ID.");
    if (!AccountRequestValidation.IsValidRejectionReason(body?.Reason, out var reason))
      throw new AppException(400, "INVALID_REJECTION_REASON", "Die Begründung darf maximal 255 Zeichen lang sein.");

    return Ok(await accountRequests.RejectAsync(actorId, null, reqId, reason, ct));
  }

  [HttpDelete("/api/platform/account-requests/{requestId}")]
  [Authorize]
  public async Task<IActionResult> DeleteNewOrganizationRequest(string requestId, CancellationToken ct)
  {
    if (!TryGetActorId(out var actorId))
      return Unauthorized();

    var reqId = ParseRouteId(requestId, "INVALID_REQUEST_ID", "Ungültige Anfrage-ID.");
    await accountRequests.DeleteNewOrganizationRequestAsync(actorId, reqId, ct);
    return NoContent();
  }

  private static ulong ParseRouteId(string value, string code, string message)
  {
    if (!AccountRequestValidation.TryParseBigIntId(value, out var id))
      throw new AppException(400, code, message);
    return id;
  }

  private bool TryGetActorId(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
