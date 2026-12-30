using System.Security.Claims;
using Backend.DTOs.Auth;
using Backend.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Backend.Controllers;

[ApiController]
[Route("api/auth")]
[ResponseCache(
  NoStore = true,
  Location = ResponseCacheLocation.None
)]
public sealed class AccountTokenController(
  AccountTokenService service
) : ControllerBase
{
  private bool TryGetUserId(out ulong userId) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != 0;

  [HttpPost("email-change/request")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> RequestEmailChange(
    [FromBody] RequestEmailChangeDto request,
    CancellationToken ct
  )
  {
    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    await service.RequestEmailChangeAsync(userId, request, ct);

    return Ok(new
    {
      message = AccountTokenService.EmailChangeRequestedMessage
    });
  }

  [HttpPost("email-change/confirm")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(2048)]
  public async Task<IActionResult> ConfirmEmailChange(
    [FromBody] ConfirmEmailChangeDto request,
    CancellationToken ct
  )
  {
    var (userId, email) = await service.ConfirmEmailChangeAsync(request, ct);

    // Nur die betroffene Sitzung im aktuellen Browser abmelden.
    if (TryGetUserId(out var currentUserId) && currentUserId == userId)
    {
      await HttpContext.SignOutAsync(
        CookieAuthenticationDefaults.AuthenticationScheme
      );
    }

    return Ok(new
    {
      email,
      message = "Deine E-Mail-Adresse wurde erfolgreich geändert und bestätigt."
    });
  }

  [HttpPost("password-reset/request")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(2048)]
  public async Task<IActionResult> RequestPasswordReset(
    [FromBody] RequestPasswordResetDto request,
    CancellationToken ct
  )
  {
    var message = await service.RequestPasswordResetAsync(request, ct);

    return Ok(new
    {
      message
    });
  }

  [HttpPost("password-reset/confirm")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> ConfirmPasswordReset(
    [FromBody] ConfirmPasswordResetDto request,
    CancellationToken ct
  )
  {
    await service.ConfirmPasswordResetAsync(request, ct);

    return Ok(new
    {
      message = "Dein Passwort wurde erfolgreich zurückgesetzt. Du kannst dich jetzt anmelden."
    });
  }
}
