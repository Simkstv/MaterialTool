using System.Security.Claims;
using Backend.DTOs.Auth;
using Backend.Exceptions;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Backend.Controllers;

[ApiController]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AccountRequestController(
  AccountRequestRepository accountRequests
) : ControllerBase
{
  [HttpGet("/api/auth/registration-organizations")]
  [AllowAnonymous]
  public async Task<IActionResult> GetRegistrationOrganizations(CancellationToken ct)
  {
    var organizations = await accountRequests.GetRegistrationOrganizationsAsync(ct);
    return Ok(organizations);
  }

  [HttpPost("/api/auth/signup-requests")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> CreateSignupRequest(
    [FromBody] CreateAccountRequestDto request,
    CancellationToken ct
  )
  {
    var validated = AccountRequestValidation.ValidateCreate(request);
    await accountRequests.CreateRequestAsync(validated, ct);

    return StatusCode(StatusCodes.Status202Accepted, new
    {
      message = "Wenn deine Angaben gültig sind, wurde deine Account-Anfrage entgegengenommen und wird von deiner Organisation geprüft."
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
    return Ok(updated);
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
