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
    var permitted = user is null ||
      loginLimiter.TryAcquire(user.Id);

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
        ct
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
      await audit.RecordAsync(
        "Auth.login.failed",
        user?.Id,
        false,
        ct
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
}
