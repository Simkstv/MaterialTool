using System.Globalization;
using System.Security.Claims;
using Backend.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Backend.Services;

// Erneute Passworteingabe vor den Verwaltungsbereichen. Der Ablauf steht im
// geschützten Sitzungscookie und gilt damit nur für diese eine Anmeldung.
public static class PasswordConfirmation
{
  public const string ClaimName = "vatiplani.password_confirmed_until";
  public const string ErrorCode = "PASSWORD_CONFIRMATION_REQUIRED";
  public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

  public static ClaimsPrincipal Confirm(ClaimsPrincipal principal, DateTimeOffset now)
  {
    var claims = principal.Claims
      .Where(claim => claim.Type != ClaimName)
      .Append(new Claim(
        ClaimName,
        now.Add(Lifetime).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture)
      ));

    return new ClaimsPrincipal(
      new ClaimsIdentity(claims, principal.Identity?.AuthenticationType)
    );
  }

  public static int RemainingSeconds(ClaimsPrincipal principal, DateTimeOffset now) =>
    long.TryParse(
      principal.FindFirstValue(ClaimName),
      NumberStyles.None,
      CultureInfo.InvariantCulture,
      out var until
    )
      ? (int)Math.Clamp(until - now.ToUnixTimeSeconds(), 0, (long)Lifetime.TotalSeconds)
      : 0;
}

// Für ganze Controller gedacht, damit neue Endpunkte automatisch geschützt sind.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequirePasswordConfirmationAttribute : Attribute, IAuthorizationFilter
{
  public void OnAuthorization(AuthorizationFilterContext context)
  {
    var metadata = context.ActionDescriptor.EndpointMetadata;
    if (metadata.Any(item => item is IAllowAnonymous or AllowWithoutPasswordConfirmationAttribute)) return;
    if (PasswordConfirmation.RemainingSeconds(context.HttpContext.User, DateTimeOffset.UtcNow) > 0) return;

    throw new AppException(
      403,
      PasswordConfirmation.ErrorCode,
      "Bitte bestätige zuerst dein Passwort."
    );
  }
}

// Ausnahme für Endpunkte, die auch Seiten außerhalb der Verwaltung nutzen.
[AttributeUsage(AttributeTargets.Method)]
public sealed class AllowWithoutPasswordConfirmationAttribute : Attribute;
