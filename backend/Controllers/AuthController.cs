using System.Globalization;
using System.Security.Claims;

using Backend.DTOs.Auth;
using Backend.Models;
using Backend.Repositories;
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
public sealed class AuthController(
  AuthService auth,
  UserRepository users,
  AuthAuditService audit,
  TwoFactorRepository twoFactor,
  TwoFactorPendingCookie pendingCookie,
  IConfiguration configuration
) : ControllerBase
{
  private bool IsTwoFactorFeatureEnabled() =>
    configuration.GetValue<bool>("Auth:EnableTwoFactor");
  // --------------------------------------------------
  // Login
  // POST /api/auth/login
  // --------------------------------------------------

  [HttpPost("login")]
  [AllowAnonymous]
  [EnableRateLimiting("login")]
  public async Task<IActionResult> Login(
    [FromBody] LoginRequest request,
    CancellationToken ct
  )
  {
    var user = await auth.AuthenticateAsync(
      request,
      ClientAddress.Key(HttpContext.Connection.RemoteIpAddress),
      ct
    );

    if (user is null)
    {
      return Unauthorized(new
      {
        message = "E-Mail-Adresse oder Passwort ist ungültig."
      });
    }

    if (IsTwoFactorFeatureEnabled() && await twoFactor.IsEnabledAsync(user.Id, ct))
    {
      pendingCookie.Issue(HttpContext, user.Id, user.PasswordHash!);
      return Ok(new
      {
        authenticated = false,
        requiresTwoFactor = true
      });
    }

    await SignInUserAsync(user);

    // Erfolgreiche Anmeldung
    return Ok(new
    {
      authenticated = true,
      requiresTwoFactor = false
    });
  }

  private async Task SignInUserAsync(AuthUser user, bool passwordConfirmed = false)
  {
    // Identität erstellen
    var identity = new ClaimsIdentity(
      SessionStamp.CreateClaims(user),
      CookieAuthenticationDefaults.AuthenticationScheme
    );
    var principal = new ClaimsPrincipal(identity);
    if (passwordConfirmed)
      principal = PasswordConfirmation.Confirm(principal, DateTimeOffset.UtcNow);

    // Authentifizierungscookie setzen
    await HttpContext.SignInAsync(
      CookieAuthenticationDefaults.AuthenticationScheme,
      principal,
      new AuthenticationProperties
      {
        IsPersistent = false
      }
    );
  }

  private bool TryGetUserId(out ulong userId) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != 0;

  [HttpPut("profile")]
  [Authorize]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> UpdateProfile(
    [FromBody] UpdateProfileRequest request,
    CancellationToken ct)
  {
    if (!TryGetUserId(out var userId)) return Unauthorized();
    var (firstName, lastName) = await auth.UpdateProfileAsync(userId, request, ct);
    return Ok(new { firstName, lastName });
  }

  [HttpPut("avatar")]
  [Authorize]
  [RequestSizeLimit(1024)]
  public async Task<IActionResult> UpdateAvatar(
    [FromBody] UpdateAvatarRequest request,
    CancellationToken ct)
  {
    if (!TryGetUserId(out var userId)) return Unauthorized();
    var avatarKey = await auth.UpdateAvatarAsync(userId, request, ct);
    return Ok(new { avatarKey });
  }

  [HttpPost("change-password")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> ChangePassword(
    [FromBody] ChangePasswordRequest request,
    CancellationToken ct)
  {
    if (!TryGetUserId(out var userId)) return Unauthorized();
    var user = await auth.ChangePasswordAsync(userId, request, ct);
    if (IsTwoFactorFeatureEnabled() && await twoFactor.IsEnabledAsync(user.Id, ct))
    {
      pendingCookie.Issue(HttpContext, user.Id, user.PasswordHash!);
      return Ok(new
      {
        authenticated = false,
        requiresTwoFactor = true
      });
    }

    // Das aktuelle Passwort wurde gerade geprüft, das gilt auch als Bestätigung.
    await SignInUserAsync(user, passwordConfirmed: true);
    return NoContent();
  }

  // --------------------------------------------------
  // Passwort für die Verwaltungsbereiche bestätigen
  // POST /api/auth/confirm-password
  // --------------------------------------------------

  [HttpPost("confirm-password")]
  [Authorize]
  [EnableRateLimiting("login")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> ConfirmPassword(
    [FromBody] ConfirmPasswordRequest request,
    CancellationToken ct)
  {
    if (!TryGetUserId(out var userId)) return Unauthorized();
    await auth.ConfirmPasswordAsync(
      userId,
      request,
      ClientAddress.Key(HttpContext.Connection.RemoteIpAddress),
      ct
    );

    var session = await HttpContext.AuthenticateAsync(
      CookieAuthenticationDefaults.AuthenticationScheme
    );
    var now = DateTimeOffset.UtcNow;
    var principal = PasswordConfirmation.Confirm(User, now);

    // Die Bestätigung verlängert die Anmeldung nicht.
    await HttpContext.SignInAsync(
      CookieAuthenticationDefaults.AuthenticationScheme,
      principal,
      new AuthenticationProperties
      {
        IsPersistent = false,
        IssuedUtc = session.Properties?.IssuedUtc,
        ExpiresUtc = session.Properties?.ExpiresUtc
      }
    );

    return Ok(new
    {
      passwordConfirmedSeconds = PasswordConfirmation.RemainingSeconds(principal, now)
    });
  }

  // --------------------------------------------------
  // Current User
  // GET /api/auth/me
  // --------------------------------------------------

  [HttpGet("me")]
  [AllowAnonymous]
  public async Task<IActionResult> Me(
    CancellationToken ct
  )
  {
    // Authentifizierung überprüfen
    if (
      User.Identity?.IsAuthenticated != true ||
      !ulong.TryParse(
        User.FindFirstValue(ClaimTypes.NameIdentifier),
        out var id
      )
    )
    {
      return Ok(new
      {
        authenticated = false
      });
    }

    // Benutzer aus der Datenbank laden
    var user = await users.FindByIdAsync(id, ct);

    // Kontostatus überprüfen
    if (
      user is null ||
      !user.IsActive ||
      user.PasswordHash is null
    )
    {
      await HttpContext.SignOutAsync(
        CookieAuthenticationDefaults.AuthenticationScheme
      );

      return Ok(new
      {
        authenticated = false
      });
    }

    // Benutzerinformationen zurückgeben
    return Ok(new
    {
      authenticated = true,

      passwordConfirmedSeconds =
        PasswordConfirmation.RemainingSeconds(User, DateTimeOffset.UtcNow),

      user = new
      {
        id = user.Id.ToString(
          CultureInfo.InvariantCulture
        ),

        user.FirstName,
        user.LastName,
        user.Email,
        user.AvatarKey,

        memberSince = DateTime.SpecifyKind(
          user.CreatedAt,
          DateTimeKind.Utc
        ),

        status = "Aktiv",

        twoFactorEnabled = IsTwoFactorFeatureEnabled() && await twoFactor.IsEnabledAsync(id, ct),

        // Rollen
        platformRoles =
          await users.GetPlatformRolesAsync(id, ct),

        // Plattformberechtigungen
        platformPermissions =
          await users.GetPlatformPermissionsAsync(id, ct),

        // Aktive Mitgliedschaften mit organisationsbezogenen Rollen und Rechten.
        organizations = await users.GetActiveOrganizationMembershipsAsync(id, ct),

        // Kompatibilitätsfeld: Das Frontend setzt die Rechte der ausgewählten Organisation.
        organizationPermissions = Array.Empty<string>()
      }
    });
  }

  // --------------------------------------------------
  // Logout
  // POST /api/auth/logout
  // --------------------------------------------------

  [HttpPost("logout")]
  [AllowAnonymous]
  public async Task<IActionResult> Logout(CancellationToken ct)
  {
    var authenticated = User.Identity?.IsAuthenticated == true;
    var subject = User.FindFirstValue(ClaimTypes.NameIdentifier);
    var sessionId = User.FindFirstValue(SessionStamp.SessionIdClaimName);

    if (authenticated && !string.IsNullOrEmpty(sessionId))
    {
      var session = await HttpContext.AuthenticateAsync(
        CookieAuthenticationDefaults.AuthenticationScheme
      );

      // Eine Kopie des Cookies darf nach dem Abmelden nicht weiter gelten.
      await users.RevokeSessionAsync(
        sessionId,
        session.Properties?.ExpiresUtc ?? DateTimeOffset.UtcNow.AddDays(1),
        ct
      );
    }

    await HttpContext.SignOutAsync(
      CookieAuthenticationDefaults.AuthenticationScheme
    );

    if (authenticated && ulong.TryParse(subject, out var userId))
    {
      await audit.RecordAsync("Auth.logout", userId, true, ct);
    }

    return NoContent();
  }
}
