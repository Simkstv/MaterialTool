
using Backend.Models;
using Backend.Repositories;
using Microsoft.AspNetCore.Identity;

namespace Backend.Services;

public sealed class AuthService
{
  private readonly UserRepository _users;
  private readonly IPasswordHasher<AuthUser> _passwordHasher;

  // Dummy-Hash zur Reduzierung von Timing-Unterschieden
  // bei nicht existierenden Benutzerkonten.
  private static readonly AuthUser DummyUser = new();

  private static readonly string DummyHash =
    new PasswordHasher<AuthUser>().HashPassword(
      DummyUser,
      Guid.NewGuid().ToString()
    );

  public AuthService(
    UserRepository users,
    IPasswordHasher<AuthUser> passwordHasher
  )
  {
    _users = users;
    _passwordHasher = passwordHasher;
  }

  // --------------------------------------------------
  // Benutzer authentifizieren
  // --------------------------------------------------

  public async Task<AuthUser?> AuthenticateAsync(
    LoginRequest request,
    CancellationToken ct = default
  )
  {
    // Eingaben überprüfen
    if (
      string.IsNullOrWhiteSpace(request.Email) ||
      string.IsNullOrEmpty(request.Password)
    )
    {
      return null;
    }

    // Benutzer anhand der E-Mail-Adresse suchen
    var user = await _users.FindByEmailAsync(
      request.Email.Trim(),
      ct
    );

    // Passwort-Hash bestimmen
    var hash = user?.PasswordHash ?? DummyHash;

    // Passwort überprüfen
    PasswordVerificationResult result;

    try
    {
      result = _passwordHasher.VerifyHashedPassword(
        user ?? DummyUser,
        hash,
        request.Password
      );
    }
    catch (FormatException)
    {
      return null;
    }

    // Kontostatus und Passwort überprüfen
    if (
      user is null ||
      !user.IsActive ||
      string.IsNullOrEmpty(user.PasswordHash) ||
      result == PasswordVerificationResult.Failed
    )
    {
      return null;
    }

    // Letzte erfolgreiche Anmeldung speichern
    await _users.RecordLoginAsync(
      user.Id,
      ct
    );

    // Authentifizierten Benutzer zurückgeben
    return user;
  }
}
