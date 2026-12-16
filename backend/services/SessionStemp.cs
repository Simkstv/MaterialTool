using System.Security.Cryptography;
using System.Text;

namespace Backend.Services;

// Der geschützte Auth-Cookie enthält nur den Fingerabdruck,
// niemals den eigentlichen Passwort-Hash.
public static class SessionStamp
{
  public const string ClaimName = "vatiplani.session_stamp";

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
