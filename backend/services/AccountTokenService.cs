using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using Backend.DTOs.Auth;
using Backend.Exceptions;
using Backend.Models;
using Backend.Repositories;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Backend.Services;

public sealed class AccountTokenService(
  UserRepository users,
  UserActionTokenRepository tokenRepository,
  IPasswordHasher<AuthUser> passwordHasher,
  LoginAttemptLimiter loginLimiter,
  AuthAuditService audit,
  IEmailSender emailSender,
  IOptions<EmailOptions> emailOptions,
  IConfiguration configuration,
  ILogger<AccountTokenService> logger
)
{
  public const int TokenByteLength = 32;
  public const int PasswordResetTtlMinutes = 30;
  public const int EmailChangeTtlMinutes = 60;

  public const string NeutralPasswordResetMessage =
    "Wenn ein aktives Konto mit dieser E-Mail-Adresse existiert, senden wir dir einen Link zum Zurücksetzen deines Passworts.";

  public const string EmailChangeRequestedMessage =
    "Wir haben einen Bestätigungslink an deine neue E-Mail-Adresse gesendet.";

  private static readonly EmailAddressAttribute EmailValidator = new();

  public async Task RequestEmailChangeAsync(
    ulong userId,
    RequestEmailChangeDto request,
    CancellationToken ct = default
  )
  {
    EnsureEmailConfigured();

    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
      throw new AppException(
        400,
        "INVALID_CURRENT_PASSWORD",
        "Bitte gib dein aktuelles Passwort ein."
      );
    }

    var newEmail = NormalizeAndValidateEmail(request.NewEmail);

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      throw new AppException(401, "UNAUTHORIZED", "Deine Sitzung ist abgelaufen.");
    }

    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.email.change.request.throttled", user.Id, false, ct);
      throw new AppException(
        429,
        "TOO_MANY_ATTEMPTS",
        "Zu viele Versuche. Bitte warte kurz und versuche es erneut."
      );
    }

    PasswordVerificationResult verification;
    try
    {
      verification = passwordHasher.VerifyHashedPassword(
        user,
        user.PasswordHash,
        request.CurrentPassword
      );
    }
    catch (FormatException)
    {
      verification = PasswordVerificationResult.Failed;
    }

    if (verification == PasswordVerificationResult.Failed)
    {
      await audit.RecordAsync("Auth.email.change.request.failed", user.Id, false, ct);
      throw new AppException(
        400,
        "INVALID_CURRENT_PASSWORD",
        "Das aktuelle Passwort ist nicht korrekt."
      );
    }

    if (string.Equals(user.Email.Trim(), newEmail, StringComparison.OrdinalIgnoreCase))
    {
      throw new AppException(
        400,
        "EMAIL_UNCHANGED",
        "Die neue E-Mail-Adresse muss sich von der aktuellen unterscheiden."
      );
    }

    var existing = await users.FindByEmailAsync(newEmail, ct);
    if (existing is not null && existing.Id != user.Id)
    {
      throw new AppException(
        409,
        "EMAIL_ALREADY_IN_USE",
        "Diese E-Mail-Adresse wird bereits verwendet."
      );
    }

    var rawToken = GenerateToken();
    var tokenHash = HashToken(rawToken);
    var confirmUrl = BuildActionUrl("/auth/confirm-email", rawToken);

    await tokenRepository.CreateAsync(
      user.Id,
      UserActionTokenRepository.PurposeEmailChange,
      newEmail,
      tokenHash,
      EmailChangeTtlMinutes,
      ct
    );

    var body = $"""
      Hallo {user.FirstName},

      du hast eine Änderung deiner E-Mail-Adresse bei VatiPlani angefordert.
      Bitte bestätige deine neue E-Mail-Adresse über folgenden Link:

      {confirmUrl}

      Alternativ kannst du folgenden Bestätigungscode im Dialog „E-Mail-Adresse ändern“ eingeben:
      {rawToken}

      Der Link ist {EmailChangeTtlMinutes} Minuten gültig und nur einmal verwendbar.
      Falls du diese Änderung nicht angefordert hast, kannst du diese E-Mail ignorieren.
      """;

    await emailSender.SendAsync(
      newEmail,
      "VatiPlani: Neue E-Mail-Adresse bestätigen",
      body,
      ct
    );

    await audit.RecordAsync("Auth.email.change.requested", user.Id, true, ct);
  }

  public async Task<(ulong UserId, string Email)> ConfirmEmailChangeAsync(
    ConfirmEmailChangeDto request,
    CancellationToken ct = default
  )
  {
    var token = request.Token?.Trim();
    if (!IsValidTokenFormat(token))
    {
      throw new AppException(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Der Bestätigungslink ist ungültig oder abgelaufen."
      );
    }

    var result = await tokenRepository.ConsumeEmailChangeAsync(HashToken(token!), ct);

    return result.Status switch
    {
      TokenConsumeStatus.Success when result.UserId.HasValue && result.Email is not null
        => (result.UserId.Value, result.Email),
      TokenConsumeStatus.EmailInUse
        => throw new AppException(
          409,
          "EMAIL_ALREADY_IN_USE",
          "Diese E-Mail-Adresse wird bereits verwendet."
        ),
      _ => throw new AppException(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Der Bestätigungslink ist ungültig oder abgelaufen."
      )
    };
  }

  public async Task<string> RequestPasswordResetAsync(
    RequestPasswordResetDto request,
    CancellationToken ct = default
  )
  {
    EnsureEmailConfigured();

    var email = NormalizeAndValidateEmail(request.Email);
    var user = await users.FindByEmailAsync(email, ct);

    // Immer neutrale Antwort, um Konto-Enumeration zu verhindern.
    if (user is null || !user.IsActive)
    {
      await audit.RecordAsync("Auth.password.reset.requested", null, false, ct);
      return NeutralPasswordResetMessage;
    }

    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.password.reset.throttled", user.Id, false, ct);
      return NeutralPasswordResetMessage;
    }

    var rawToken = GenerateToken();
    var tokenHash = HashToken(rawToken);
    var resetUrl = BuildActionUrl("/auth/reset-password", rawToken);

    await tokenRepository.CreateAsync(
      user.Id,
      UserActionTokenRepository.PurposePasswordReset,
      null,
      tokenHash,
      PasswordResetTtlMinutes,
      ct
    );

    var body = $"""
      Hallo {user.FirstName},

      wir haben eine Anfrage zum Zurücksetzen deines VatiPlani-Passworts erhalten.
      Öffne den folgenden Link, um ein neues Passwort festzulegen:

      {resetUrl}

      Der Link ist {PasswordResetTtlMinutes} Minuten gültig und nur einmal verwendbar.
      Falls du diese Anfrage nicht gestellt hast, kannst du diese E-Mail ignorieren.
      """;

    try
    {
      await emailSender.SendAsync(
        user.Email,
        "VatiPlani: Passwort zurücksetzen",
        body,
        ct
      );
    }
    catch (AppException ex) when (ex.ErrorCode == "EMAIL_SEND_FAILED")
    {
      // Kein Konto-Existenz-Orakel bei vorübergehenden SMTP-Fehlern.
      logger.LogWarning(
        "Passwort-Reset-E-Mail konnte nicht versendet werden | UserId: {UserId}",
        user.Id
      );
    }

    await audit.RecordAsync("Auth.password.reset.requested", user.Id, false, ct);
    return NeutralPasswordResetMessage;
  }

  public async Task ConfirmPasswordResetAsync(
    ConfirmPasswordResetDto request,
    CancellationToken ct = default
  )
  {
    var token = request.Token?.Trim();
    if (!IsValidTokenFormat(token))
    {
      throw new AppException(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Der Link zum Zurücksetzen ist ungültig oder abgelaufen."
      );
    }

    if (!PasswordPolicy.IsValid(request.NewPassword))
    {
      throw new AppException(
        400,
        "INVALID_PASSWORD",
        PasswordPolicy.RequirementMessage
      );
    }

    var result = await tokenRepository.ConsumePasswordResetAsync(
      HashToken(token!),
      user => passwordHasher.HashPassword(user, request.NewPassword!),
      ct
    );

    if (result.Status != TokenConsumeStatus.Success)
    {
      throw new AppException(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Der Link zum Zurücksetzen ist ungültig oder abgelaufen."
      );
    }
  }

  public static string GenerateToken()
  {
    var bytes = RandomNumberGenerator.GetBytes(TokenByteLength);
    return Convert.ToBase64String(bytes)
      .Replace('+', '-')
      .Replace('/', '_')
      .TrimEnd('=');
  }

  public static string HashToken(string token)
  {
    return Convert.ToHexStringLower(
      SHA256.HashData(Encoding.UTF8.GetBytes(token))
    );
  }

  public static bool IsValidTokenFormat(string? token)
  {
    if (string.IsNullOrEmpty(token) || token.Length is < 32 or > 128)
    {
      return false;
    }

    foreach (var ch in token)
    {
      if (
        !(ch is >= 'A' and <= 'Z') &&
        !(ch is >= 'a' and <= 'z') &&
        !(ch is >= '0' and <= '9') &&
        ch != '-' &&
        ch != '_'
      )
      {
        return false;
      }
    }

    return true;
  }

  private void EnsureEmailConfigured()
  {
    if (!emailSender.IsConfigured)
    {
      throw new AppException(
        503,
        "EMAIL_NOT_CONFIGURED",
        "Der E-Mail-Versand ist derzeit nicht konfiguriert."
      );
    }
  }

  private string BuildActionUrl(string path, string rawToken)
  {
    // Niemals Request-Host/Origin-Header vertrauen.
    var rawBaseUrl = !string.IsNullOrWhiteSpace(emailOptions.Value.PublicBaseUrl)
      ? emailOptions.Value.PublicBaseUrl.Trim()
      : configuration["Auth:AllowedOrigin"]?.Trim();

    if (
      string.IsNullOrWhiteSpace(rawBaseUrl) ||
      !Uri.TryCreate(rawBaseUrl, UriKind.Absolute, out var uri) ||
      (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
    )
    {
      throw new AppException(
        500,
        "PUBLIC_BASE_URL_INVALID",
        "Die öffentliche Anwendungs-URL ist nicht gültig konfiguriert."
      );
    }

    var baseUrl = rawBaseUrl.TrimEnd('/');
    return $"{baseUrl}{path}?token={Uri.EscapeDataString(rawToken)}";
  }

  private static string NormalizeAndValidateEmail(string? rawEmail)
  {
    var email = rawEmail?.Trim() ?? string.Empty;
    if (
      email.Length is < 3 or > 254 ||
      email.Any(ch => char.IsControl(ch) || char.IsWhiteSpace(ch)) ||
      !EmailValidator.IsValid(email)
    )
    {
      throw new AppException(
        400,
        "INVALID_EMAIL",
        "Bitte gib eine gültige E-Mail-Adresse ein."
      );
    }

    return email;
  }
}
