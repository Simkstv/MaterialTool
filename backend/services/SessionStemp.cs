using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Backend.Models;

namespace Backend.Services;

// Der geschützte Auth-Cookie enthält nur den Fingerabdruck,
// niemals den eigentlichen Passwort-Hash.
public static class SessionStamp
{
  public const string ClaimName = "vatiplani.session_stamp";

  // Eindeutig je Anmeldung, damit das Abmelden nur diese Sitzung beendet.
  public const string SessionIdClaimName = "vatiplani.session_id";

  public static Claim[] CreateClaims(AuthUser user) =>
  [
    new(ClaimTypes.NameIdentifier, user.Id.ToString(CultureInfo.InvariantCulture)),
    new(ClaimTypes.Name, $"{user.FirstName} {user.LastName}"),
    new(ClaimName, CreateForSession(user)),
    new(SessionIdClaimName, Convert.ToHexString(RandomNumberGenerator.GetBytes(16)))
  ];

  public static bool MatchesSession(AuthUser user, string? stamp) =>
    !string.IsNullOrEmpty(user.PasswordHash) &&
    !string.IsNullOrEmpty(stamp) &&
    string.Equals(CreateForSession(user), stamp, StringComparison.Ordinal);

  private static string CreateForSession(AuthUser user) =>
    Create($"{user.PasswordHash}:{user.SessionVersion.ToString(CultureInfo.InvariantCulture)}");

  public static string Create(string passwordHash)
  {
    return Convert.ToHexString(
      SHA256.HashData(Encoding.UTF8.GetBytes(passwordHash))
    );
  }

  public static bool Matches(string passwordHash, string? stamp)
  {
    return !string.IsNullOrEmpty(stamp) &&
      string.Equals(
        Create(passwordHash),
        stamp,
        StringComparison.Ordinal
      );
  }
}
