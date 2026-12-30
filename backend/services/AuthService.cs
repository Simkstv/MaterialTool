using Backend.DTOs.Auth;
using Backend.Exceptions;
using Backend.Models;
using Backend.Repositories;
using Microsoft.AspNetCore.Identity;

namespace Backend.Services;

public sealed class AuthService(
  UserRepository users,
  IPasswordHasher<AuthUser> passwordHasher,
  LoginAttemptLimiter loginLimiter,
  AuthAuditService audit
)
{
  // Dummy-Hash reduziert zeitliche Unterschiede bei unbekannten,
  // inaktiven oder vorübergehend begrenzten Konten.
  private static readonly AuthUser DummyUser = new();

  private static readonly string DummyHash =
    new PasswordHasher<AuthUser>().HashPassword(
      DummyUser,
      Guid.NewGuid().ToString()
    );

  public async Task<AuthUser?> AuthenticateAsync(
    LoginRequest request,
    string client,
    CancellationToken ct = default
  )
  {
    if (
      string.IsNullOrWhiteSpace(request.Email) ||
      string.IsNullOrEmpty(request.Password)
    )
    {
      return null;
    }

    var user = await users.FindByEmailAsync(
      request.Email.Trim(),
      ct
    );

    // Begrenzung nach der kanonischen Datenbank-ID,
    // nicht nach der frei eingegebenen Schreibweise der E-Mail.
    using var turn = user is null
      ? null
      : await loginLimiter.EnterLoginAsync(user.Id, client, ct);

    var permitted = user is null ||
      (turn!.IsAcquired && loginLimiter.IsLoginAllowed(user.Id, client));

    var canVerify =
      permitted &&
      user is { IsActive: true } &&
      !string.IsNullOrEmpty(user.PasswordHash);

    var hash = canVerify ? user!.PasswordHash! : DummyHash;

    PasswordVerificationResult result;

    try
    {
      result = passwordHasher.VerifyHashedPassword(
        canVerify ? user! : DummyUser,
        hash,
        request.Password
      );
    }
    catch (FormatException)
    {
      result = PasswordVerificationResult.Failed;
    }

    if (!permitted)
    {
      await audit.RecordAsync(
        "Auth.login.throttled",
        user?.Id,
        false,
        ct,
        client == ClientAddress.Unknown ? null : client
      );

      // Gleiche externe Antwort wie bei einem falschen Passwort.
      return null;
    }

    if (
      !canVerify ||
      user is null ||
      result == PasswordVerificationResult.Failed
    )
    {
      if (user is not null) loginLimiter.RecordLoginFailure(user.Id, client);

      await audit.RecordAsync(
        "Auth.login.failed",
        user?.Id,
        false,
        ct,
        client == ClientAddress.Unknown ? null : client
      );

      return null;
    }

    await users.RecordLoginAsync(user.Id, ct);

    await audit.RecordAsync(
      "Auth.login.success",
      user.Id,
      true,
      ct
    );

    return user;
  }

  public async Task<(string FirstName, string LastName)> UpdateProfileAsync(
    ulong userId,
    UpdateProfileRequest request,
    CancellationToken ct = default)
  {
    var first = request.FirstName?.Trim() ?? "";
    var last = request.LastName?.Trim() ?? "";
    if (first.Length is < 1 or > 100 || first.Any(char.IsControl)
      || last.Length is < 1 or > 100 || last.Any(char.IsControl))
    {
      throw new AppException(400, "INVALID_PROFILE", "Bitte überprüfe Vor- und Nachname.");
    }
    await users.UpdateOwnProfileAsync(userId, first, last, ct);
    return (first, last);
  }

  public async Task<string> UpdateAvatarAsync(
    ulong userId,
    UpdateAvatarRequest request,
    CancellationToken ct = default)
  {
    var avatarKey = request.AvatarKey?.Trim();
    if (!AvatarCatalog.IsAllowed(avatarKey))
    {
      throw new AppException(400, "INVALID_AVATAR", "Das ausgewählte Profilbild ist ungültig.");
    }
    await users.UpdateOwnAvatarAsync(userId, avatarKey!, ct);
    return avatarKey!;
  }

  public async Task ConfirmPasswordAsync(
    ulong userId,
    ConfirmPasswordRequest request,
    string client,
    CancellationToken ct = default)
  {
    if (string.IsNullOrEmpty(request.Password))
    {
      throw new AppException(400, "INVALID_CURRENT_PASSWORD", "Bitte gib dein Passwort ein.");
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      throw new AppException(401, "UNAUTHORIZED", "Deine Sitzung ist abgelaufen.");
    }

    // Dieselbe Grenze wie beim Login, damit hier keine zusätzlichen Versuche möglich sind.
    using var turn = await loginLimiter.EnterLoginAsync(user.Id, client, ct);
    if (!turn.IsAcquired || !loginLimiter.IsLoginAllowed(user.Id, client))
    {
      await audit.RecordAsync("Auth.password.confirm.throttled", user.Id, true, ct);
      throw new AppException(429, "TOO_MANY_ATTEMPTS", "Zu viele Versuche. Bitte warte ein paar Minuten.");
    }

    PasswordVerificationResult verification;
    try
    {
      verification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
    }
    catch (FormatException)
    {
      verification = PasswordVerificationResult.Failed;
    }

    if (verification == PasswordVerificationResult.Failed)
    {
      loginLimiter.RecordLoginFailure(user.Id, client);
      await audit.RecordAsync("Auth.password.confirm.failed", user.Id, true, ct);
      throw new AppException(400, "INVALID_CURRENT_PASSWORD", "Das Passwort ist nicht korrekt.");
    }

    await audit.RecordAsync("Auth.password.confirm.success", user.Id, true, ct);
  }

  public async Task<AuthUser> ChangePasswordAsync(
    ulong userId,
    ChangePasswordRequest request,
    CancellationToken ct = default)
  {
    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
      throw new AppException(400, "INVALID_CURRENT_PASSWORD", "Bitte gib dein aktuelles Passwort ein.");
    }
    if (!PasswordPolicy.IsValid(request.NewPassword))
    {
      throw new AppException(400, "INVALID_PASSWORD", PasswordPolicy.RequirementMessage);
    }
    if (string.Equals(request.CurrentPassword, request.NewPassword, StringComparison.Ordinal))
    {
      throw new AppException(400, "PASSWORD_UNCHANGED", "Das neue Passwort muss sich vom aktuellen unterscheiden.");
    }

    var user = await users.FindByIdAsync(userId, ct);
    if (user is null || !user.IsActive || string.IsNullOrEmpty(user.PasswordHash))
    {
      throw new AppException(401, "UNAUTHORIZED", "Deine Sitzung ist abgelaufen.");
    }
    if (!loginLimiter.TryAcquire(user.Id))
    {
      await audit.RecordAsync("Auth.password.change.throttled", user.Id, false, ct);
      throw new AppException(429, "TOO_MANY_ATTEMPTS", "Zu viele Versuche. Bitte warte kurz.");
    }

    PasswordVerificationResult verification;
    try
    {
      verification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword);
    }
    catch (FormatException)
    {
      verification = PasswordVerificationResult.Failed;
    }

    if (verification == PasswordVerificationResult.Failed)
    {
      await audit.RecordAsync("Auth.password.change.failed", user.Id, false, ct);
      throw new AppException(400, "INVALID_CURRENT_PASSWORD", "Das aktuelle Passwort ist nicht korrekt.");
    }

    var newHash = passwordHasher.HashPassword(user, request.NewPassword!);
    await users.ChangeOwnPasswordAsync(user.Id, newHash, ct);

    // Neu laden: Der Passwortwechsel erhöht auch die Sitzungsversion.
    return await users.FindByIdAsync(user.Id, ct)
      ?? throw new AppException(401, "UNAUTHORIZED", "Deine Sitzung ist abgelaufen.");
  }
}
