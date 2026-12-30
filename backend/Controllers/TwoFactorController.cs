using System.Globalization;
using System.Security.Claims;

using Backend.DTOs.Auth;
using Backend.Models;
using Backend.Repositories;
using Backend.Services;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Backend.Controllers;

[ApiController]
[Route("api/auth/2fa")]
[ResponseCache(
  NoStore = true,
  Location = ResponseCacheLocation.None
)]
public sealed class TwoFactorController(
  TwoFactorRepository twoFactor,
  UserRepository users,
  TotpService totp,
  TwoFactorPendingCookie pendingCookie,
  IPasswordHasher<AuthUser> passwordHasher,
  LoginAttemptLimiter loginLimiter,
  AuthAuditService audit,
  IConfiguration configuration
) : ControllerBase
{
  private bool IsFeatureEnabled() =>
    configuration.GetValue<bool>("Auth:EnableTwoFactor");

  private IActionResult FeatureDisabled() =>
    StatusCode(StatusCodes.Status503ServiceUnavailable, new
    {
      errorCode = "TWO_FACTOR_DISABLED",
      message = "Die Zwei-Faktor-Authentifizierung ist derzeit deaktiviert."
    });
  // --------------------------------------------------
  // Status
  // GET /api/auth/2fa/status
  // --------------------------------------------------

  [HttpGet("status")]
  [Authorize]
  public async Task<IActionResult> Status(CancellationToken ct)
  {
    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    if (!IsFeatureEnabled())
    {
      return Ok(new TwoFactorStatusResponse
      {
        Enabled = false,
        RecoveryCodesRemaining = 0
      });
    }

    var (enabled, recoveryCodesRemaining) = await twoFactor.GetStatusAsync(userId, ct);

    return Ok(new TwoFactorStatusResponse
    {
      Enabled = enabled,
      RecoveryCodesRemaining = recoveryCodesRemaining
    });
  }

  // --------------------------------------------------
  // Setup (generates pending secret; does NOT enable)
  // POST /api/auth/2fa/setup
  // --------------------------------------------------

  [HttpPost("setup")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Setup(
    [FromBody] TwoFactorSetupRequest request,
    CancellationToken ct
  )
  {
    if (!IsFeatureEnabled())
    {
      return FeatureDisabled();
    }

    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
      return BadRequest(new { message = "Bitte gib dein aktuelles Passwort ein." });
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      return Unauthorized(new { message = "Deine Sitzung ist abgelaufen." });
    }

    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.2fa.setup.throttled", user.Id, true, ct);
      return StatusCode(
        StatusCodes.Status429TooManyRequests,
        new { message = "Zu viele Versuche. Bitte warte kurz und versuche es erneut." }
      );
    }

    if (!VerifyPassword(user, request.CurrentPassword))
    {
      await audit.RecordAsync("Auth.2fa.setup.failed", user.Id, true, ct);
      return BadRequest(new { message = "Das aktuelle Passwort ist nicht korrekt." });
    }

    if (await twoFactor.IsEnabledAsync(user.Id, ct))
    {
      return Conflict(new { message = "Die Zwei-Faktor-Authentifizierung ist bereits aktiviert." });
    }

    var secret = totp.GenerateSecretBase32();
    var protectedSecret = totp.ProtectSecret(secret);
    await twoFactor.SavePendingSecretAsync(user.Id, protectedSecret, ct);

    return Ok(new TwoFactorSetupResponse
    {
      ManualEntryKey = secret,
      OtpauthUri = totp.BuildOtpauthUri(user.Email, secret)
    });
  }

  // --------------------------------------------------
  // Enable (verifies TOTP and returns recovery codes ONCE)
  // POST /api/auth/2fa/enable
  // --------------------------------------------------

  [HttpPost("enable")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(2048)]
  public async Task<IActionResult> Enable(
    [FromBody] TwoFactorEnableRequest request,
    CancellationToken ct
  )
  {
    if (!IsFeatureEnabled())
    {
      return FeatureDisabled();
    }

    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    if (!loginLimiter.TryAcquire(userId))
    {
      await audit.RecordAsync("Auth.2fa.enable.throttled", userId, true, ct);
      return StatusCode(
        StatusCodes.Status429TooManyRequests,
        new { message = "Zu viele Versuche. Bitte warte kurz und versuche es erneut." }
      );
    }

    var record = await twoFactor.GetRecordAsync(userId, ct);
    if (record is null)
    {
      return BadRequest(new { message = "Bitte starte zuerst die Einrichtung der Zwei-Faktor-Authentifizierung." });
    }

    if (record.IsEnabled)
    {
      return Conflict(new { message = "Die Zwei-Faktor-Authentifizierung ist bereits aktiviert." });
    }

    if (!totp.TryUnprotectSecret(record.SecretProtected, out var secret))
    {
      return BadRequest(new { message = "Der Einrichtungsschlüssel konnte nicht gelesen werden. Bitte starte die Einrichtung erneut." });
    }

    if (!totp.VerifyCode(secret, request.Code, record.LastUsedStep, out var matchedStep))
    {
      await audit.RecordAsync("Auth.2fa.enable.failed", userId, true, ct);
      return BadRequest(new { message = "Der Bestätigungscode ist ungültig oder abgelaufen." });
    }

    var plainRecoveryCodes = totp.GenerateRecoveryCodes();
    var hashedRecoveryCodes = plainRecoveryCodes
      .Select(totp.HashRecoveryCode)
      .ToArray();

    var enabled = await twoFactor.EnableWithRecoveryCodesAsync(
      userId,
      record.SecretProtected,
      matchedStep,
      hashedRecoveryCodes,
      ct
    );

    if (!enabled)
    {
      return Conflict(new { message = "Die Einrichtung wurde zwischenzeitlich geändert. Bitte versuche es erneut." });
    }

    return Ok(new TwoFactorEnableResponse
    {
      Enabled = true,
      RecoveryCodes = plainRecoveryCodes
    });
  }

  // --------------------------------------------------
  // Disable (requires password + TOTP or recovery code)
  // POST /api/auth/2fa/disable
  // --------------------------------------------------

  [HttpPost("disable")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Disable(
    [FromBody] TwoFactorDisableRequest request,
    CancellationToken ct
  )
  {
    if (!IsFeatureEnabled())
    {
      return FeatureDisabled();
    }

    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
      return BadRequest(new { message = "Bitte gib dein aktuelles Passwort ein." });
    }

    if (string.IsNullOrWhiteSpace(request.Code))
    {
      return BadRequest(new { message = "Bitte gib einen Bestätigungs- oder Wiederherstellungscode ein." });
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      return Unauthorized(new { message = "Deine Sitzung ist abgelaufen." });
    }

    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.2fa.disable.throttled", user.Id, true, ct);
      return StatusCode(
        StatusCodes.Status429TooManyRequests,
        new { message = "Zu viele Versuche. Bitte warte kurz und versuche es erneut." }
      );
    }

    if (!VerifyPassword(user, request.CurrentPassword))
    {
      await audit.RecordAsync("Auth.2fa.disable.failed", user.Id, true, ct);
      return BadRequest(new { message = "Das aktuelle Passwort ist nicht korrekt." });
    }

    var record = await twoFactor.GetRecordAsync(user.Id, ct);
    if (record is null || !record.IsEnabled)
    {
      return BadRequest(new { message = "Die Zwei-Faktor-Authentifizierung ist nicht aktiviert." });
    }

    var method = ResolveMethod(request.Method, request.Code);
    if (method is null)
    {
      return BadRequest(new { message = "Die ausgewählte Verifizierungsmethode ist ungültig." });
    }

    bool disabled = false;

    if (method == "totp")
    {
      if (
        totp.TryUnprotectSecret(record.SecretProtected, out var secret)
        && totp.VerifyCode(secret, request.Code, record.LastUsedStep, out var matchedStep)
      )
      {
        disabled = await twoFactor.DisableAsync(user.Id, matchedStep, null, ct);
      }
    }
    else
    {
      var normalizedRecovery = TotpService.NormalizeRecoveryCode(request.Code);
      if (normalizedRecovery is not null)
      {
        var recoveryHash = totp.HashRecoveryCode(normalizedRecovery);
        disabled = await twoFactor.DisableAsync(user.Id, null, recoveryHash, ct);
      }
    }

    if (!disabled)
    {
      await audit.RecordAsync("Auth.2fa.disable.failed", user.Id, true, ct);
      return BadRequest(new { message = "Der Bestätigungs- oder Wiederherstellungscode ist ungültig." });
    }

    return Ok(new TwoFactorStatusResponse
    {
      Enabled = false,
      RecoveryCodesRemaining = 0
    });
  }

  // --------------------------------------------------
  // Regenerate recovery codes (requires password + TOTP)
  // POST /api/auth/2fa/recovery-codes/regenerate
  // --------------------------------------------------

  [HttpPost("recovery-codes/regenerate")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> RegenerateRecoveryCodes(
    [FromBody] TwoFactorRegenerateRecoveryCodesRequest request,
    CancellationToken ct
  )
  {
    if (!IsFeatureEnabled())
    {
      return FeatureDisabled();
    }

    if (!TryGetUserId(out var userId))
    {
      return Unauthorized();
    }

    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
      return BadRequest(new { message = "Bitte gib dein aktuelles Passwort ein." });
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      return Unauthorized(new { message = "Deine Sitzung ist abgelaufen." });
    }

    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.2fa.recovery_codes.throttled", user.Id, true, ct);
      return StatusCode(
        StatusCodes.Status429TooManyRequests,
        new { message = "Zu viele Versuche. Bitte warte kurz und versuche es erneut." }
      );
    }

    if (!VerifyPassword(user, request.CurrentPassword))
    {
      await audit.RecordAsync("Auth.2fa.recovery_codes.failed", user.Id, true, ct);
      return BadRequest(new { message = "Das aktuelle Passwort ist nicht korrekt." });
    }

    var record = await twoFactor.GetRecordAsync(user.Id, ct);
    if (record is null || !record.IsEnabled)
    {
      return BadRequest(new { message = "Die Zwei-Faktor-Authentifizierung ist nicht aktiviert." });
    }

    if (
      !totp.TryUnprotectSecret(record.SecretProtected, out var secret)
      || !totp.VerifyCode(secret, request.Code, record.LastUsedStep, out var matchedStep)
    )
    {
      await audit.RecordAsync("Auth.2fa.recovery_codes.failed", user.Id, true, ct);
      return BadRequest(new { message = "Der Bestätigungscode ist ungültig oder abgelaufen." });
    }

    var plainRecoveryCodes = totp.GenerateRecoveryCodes();
    var hashedRecoveryCodes = plainRecoveryCodes
      .Select(totp.HashRecoveryCode)
      .ToArray();

    var updated = await twoFactor.RegenerateRecoveryCodesAsync(
      user.Id,
      matchedStep,
      hashedRecoveryCodes,
      ct
    );

    if (!updated)
    {
      return BadRequest(new { message = "Der Bestätigungscode wurde bereits verwendet. Bitte warte auf den nächsten Code." });
    }

    return Ok(new TwoFactorRegenerateRecoveryCodesResponse
    {
      RecoveryCodes = plainRecoveryCodes
    });
  }

  // --------------------------------------------------
  // Verify login challenge (pending cookie -> session)
  // POST /api/auth/2fa/verify
  // --------------------------------------------------

  [HttpPost("verify")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(2048)]
  public async Task<IActionResult> Verify(
    [FromBody] TwoFactorVerifyRequest request,
    CancellationToken ct
  )
  {
    if (!IsFeatureEnabled())
    {
      pendingCookie.Clear(HttpContext);
      return FeatureDisabled();
    }

    if (!pendingCookie.TryRead(Request, out var userId, out var sessionStamp))
    {
      pendingCookie.Clear(HttpContext);
      return Unauthorized(new { message = "Deine Anmeldesitzung ist abgelaufen. Bitte melde dich erneut an." });
    }

    if (!loginLimiter.TryAcquire(userId))
    {
      await audit.RecordAsync("Auth.2fa.verify.throttled", userId, false, ct);
      return StatusCode(
        StatusCodes.Status429TooManyRequests,
        new { message = "Zu viele Versuche. Bitte warte kurz und versuche es erneut." }
      );
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (
      user is null
      || !user.IsActive
      || string.IsNullOrEmpty(user.PasswordHash)
      || !SessionStamp.Matches(user.PasswordHash, sessionStamp)
    )
    {
      pendingCookie.Clear(HttpContext);
      return Unauthorized(new { message = "Deine Anmeldesitzung ist abgelaufen. Bitte melde dich erneut an." });
    }

    var record = await twoFactor.GetRecordAsync(user.Id, ct);
    if (record is null || !record.IsEnabled)
    {
      pendingCookie.Clear(HttpContext);
      return Unauthorized(new { message = "Deine Anmeldesitzung ist abgelaufen. Bitte melde dich erneut an." });
    }

    var method = ResolveMethod(request.Method, request.Code);
    if (method is null)
    {
      return BadRequest(new { message = "Die ausgewählte Verifizierungsmethode ist ungültig." });
    }

    bool verified = false;

    if (method == "totp")
    {
      if (
        totp.TryUnprotectSecret(record.SecretProtected, out var secret)
        && totp.VerifyCode(secret, request.Code, record.LastUsedStep, out var matchedStep)
      )
      {
        verified = await twoFactor.ConsumeTotpStepAsync(user.Id, matchedStep, "Auth.2fa.verify.totp", ct);
      }
    }
    else
    {
      var normalizedRecovery = TotpService.NormalizeRecoveryCode(request.Code);
      if (normalizedRecovery is not null)
      {
        var recoveryHash = totp.HashRecoveryCode(normalizedRecovery);
        verified = await twoFactor.ConsumeRecoveryCodeAsync(user.Id, recoveryHash, "Auth.2fa.verify.recovery", ct);
      }
    }

    if (!verified)
    {
      await audit.RecordAsync("Auth.2fa.verify.failed", user.Id, false, ct);
      return Unauthorized(new
      {
        message = method == "recovery"
          ? "Der Wiederherstellungscode ist ungültig oder wurde bereits verwendet."
          : "Der Bestätigungscode ist ungültig oder abgelaufen."
      });
    }

    pendingCookie.Clear(HttpContext);
    await SignInUserAsync(user);
    await users.RecordLoginAsync(user.Id, ct);
    await audit.RecordAsync("Auth.login.success", user.Id, true, ct);

    return Ok(new TwoFactorVerifyResponse
    {
      Authenticated = true,
      RequiresTwoFactor = false
    });
  }

  private async Task SignInUserAsync(AuthUser user)
  {
    var claims = new[]
    {
      new Claim(
        ClaimTypes.NameIdentifier,
        user.Id.ToString(CultureInfo.InvariantCulture)
      ),
      new Claim(
        ClaimTypes.Name,
        $"{user.FirstName} {user.LastName}"
      ),
      new Claim(
        SessionStamp.ClaimName,
        SessionStamp.Create(user.PasswordHash!)
      )
    };

    var identity = new ClaimsIdentity(
      claims,
      CookieAuthenticationDefaults.AuthenticationScheme
    );

    await HttpContext.SignInAsync(
      CookieAuthenticationDefaults.AuthenticationScheme,
      new ClaimsPrincipal(identity),
      new AuthenticationProperties
      {
        IsPersistent = false
      }
    );
  }

  private bool VerifyPassword(AuthUser user, string password)
  {
    try
    {
      var result = passwordHasher.VerifyHashedPassword(user, user.PasswordHash!, password);
      return result != PasswordVerificationResult.Failed;
    }
    catch (FormatException)
    {
      return false;
    }
  }

  private bool TryGetUserId(out ulong userId) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != 0;

  private static string? ResolveMethod(string? requestedMethod, string? code)
  {
    if (string.IsNullOrWhiteSpace(requestedMethod))
    {
      return TotpService.NormalizeTotpCode(code) is not null ? "totp" : "recovery";
    }

    var normalized = requestedMethod.Trim().ToLowerInvariant();
    return normalized is "totp" or "recovery" ? normalized : null;
  }
}
