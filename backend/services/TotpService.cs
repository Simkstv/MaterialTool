using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;

namespace Backend.Services;

/// <summary>
/// Pure .NET RFC 6238 TOTP helper, recovery code generator/hasher, and
/// DataProtection wrapper for TOTP secrets.
/// </summary>
public sealed class TotpService(IDataProtectionProvider dataProtectionProvider)
{
  public const string SecretPurpose = "vatiplani.totp.secret.v1";
  public const string Issuer = "VatiPlani";
  public const int SecretLengthBytes = 20;
  public const int Digits = 6;
  public const int PeriodSeconds = 30;
  public const int AllowedStepDrift = 1;
  public const int RecoveryCodeCount = 10;
  public const int RecoveryCodeGroupCount = 3;
  public const int RecoveryCodeGroupLength = 4;

  private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  // Unambiguous uppercase alphabet (omits 0/O/1/I/L).
  private const string RecoveryAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  private readonly IDataProtector _secretProtector =
    dataProtectionProvider.CreateProtector(SecretPurpose);

  public string GenerateSecretBase32()
  {
    Span<byte> secret = stackalloc byte[SecretLengthBytes];
    RandomNumberGenerator.Fill(secret);
    return Base32Encode(secret);
  }

  public string BuildOtpauthUri(string accountEmail, string base32Secret, string issuer = Issuer)
  {
    var normalizedSecret = NormalizeBase32(base32Secret);
    var encodedIssuer = Uri.EscapeDataString(issuer);
    var encodedAccount = Uri.EscapeDataString(accountEmail.Trim());

    return $"otpauth://totp/{encodedIssuer}:{encodedAccount}"
      + $"?secret={normalizedSecret}"
      + $"&issuer={encodedIssuer}"
      + "&algorithm=SHA1"
      + $"&digits={Digits}"
      + $"&period={PeriodSeconds}";
  }

  public string ProtectSecret(string base32Secret)
  {
    return _secretProtector.Protect(NormalizeBase32(base32Secret));
  }

  public bool TryUnprotectSecret(string protectedSecret, out string base32Secret)
  {
    base32Secret = string.Empty;
    if (string.IsNullOrEmpty(protectedSecret))
    {
      return false;
    }

    try
    {
      var unprotected = _secretProtector.Unprotect(protectedSecret);
      var normalized = NormalizeBase32(unprotected);
      if (normalized.Length == 0)
      {
        return false;
      }

      base32Secret = normalized;
      return true;
    }
    catch (CryptographicException)
    {
      return false;
    }
    catch (FormatException)
    {
      return false;
    }
  }

  public static long GetCurrentTimeStep(DateTimeOffset? now = null)
  {
    return (now ?? DateTimeOffset.UtcNow).ToUnixTimeSeconds() / PeriodSeconds;
  }

  public static string ComputeTotpCode(ReadOnlySpan<byte> secretKey, long timeStep)
  {
    Span<byte> counter = stackalloc byte[8];
    BinaryPrimitives.WriteInt64BigEndian(counter, timeStep);

    Span<byte> hash = stackalloc byte[HMACSHA1.HashSizeInBytes];
    HMACSHA1.HashData(secretKey, counter, hash);

    var offset = hash[^1] & 0x0F;
    var binary =
      ((hash[offset] & 0x7F) << 24)
      | ((hash[offset + 1] & 0xFF) << 16)
      | ((hash[offset + 2] & 0xFF) << 8)
      | (hash[offset + 3] & 0xFF);

    var otp = binary % 1_000_000;
    return otp.ToString("D6", CultureInfo.InvariantCulture);
  }

  public bool VerifyCode(
    string base32Secret,
    string? code,
    long? lastUsedStep,
    out long matchedStep,
    DateTimeOffset? now = null
  )
  {
    matchedStep = 0;

    var normalizedCode = NormalizeTotpCode(code);
    if (normalizedCode is null)
    {
      return false;
    }

    byte[] keyBytes;
    try
    {
      keyBytes = Base32Decode(base32Secret);
    }
    catch (FormatException)
    {
      return false;
    }

    if (keyBytes.Length == 0)
    {
      return false;
    }

    var currentStep = GetCurrentTimeStep(now);
    Span<byte> providedBytes = stackalloc byte[Digits];
    Encoding.ASCII.GetBytes(normalizedCode, providedBytes);
    Span<byte> candidateBytes = stackalloc byte[Digits];

    var found = false;
    long bestStep = 0;

    for (var drift = -AllowedStepDrift; drift <= AllowedStepDrift; drift++)
    {
      var step = currentStep + drift;
      if (step < 0)
      {
        continue;
      }

      var expected = ComputeTotpCode(keyBytes, step);
      Encoding.ASCII.GetBytes(expected, candidateBytes);

      var matches = CryptographicOperations.FixedTimeEquals(candidateBytes, providedBytes);
      var notReplayed = lastUsedStep is null || step > lastUsedStep.Value;

      if (matches && notReplayed && !found)
      {
        found = true;
        bestStep = step;
      }
    }

    CryptographicOperations.ZeroMemory(keyBytes);

    if (found)
    {
      matchedStep = bestStep;
    }

    return found;
  }

  public static string? NormalizeTotpCode(string? raw)
  {
    if (string.IsNullOrWhiteSpace(raw))
    {
      return null;
    }

    var builder = new StringBuilder(Digits);
    foreach (var ch in raw)
    {
      if (char.IsWhiteSpace(ch))
      {
        continue;
      }

      if (ch is < '0' or > '9')
      {
        return null;
      }

      builder.Append(ch);
      if (builder.Length > Digits)
      {
        return null;
      }
    }

    return builder.Length == Digits ? builder.ToString() : null;
  }

  public string[] GenerateRecoveryCodes(int count = RecoveryCodeCount)
  {
    var totalLength = RecoveryCodeGroupCount * RecoveryCodeGroupLength;
    var codes = new HashSet<string>(count, StringComparer.Ordinal);

    while (codes.Count < count)
    {
      var builder = new StringBuilder(totalLength + RecoveryCodeGroupCount - 1);
      for (var i = 0; i < totalLength; i++)
      {
        if (i > 0 && i % RecoveryCodeGroupLength == 0)
        {
          builder.Append('-');
        }

        builder.Append(RecoveryAlphabet[RandomNumberGenerator.GetInt32(RecoveryAlphabet.Length)]);
      }

      codes.Add(builder.ToString());
    }

    return codes.ToArray();
  }

  public static string? NormalizeRecoveryCode(string? raw)
  {
    if (string.IsNullOrWhiteSpace(raw))
    {
      return null;
    }

    var expectedLength = RecoveryCodeGroupCount * RecoveryCodeGroupLength;
    var builder = new StringBuilder(expectedLength);

    foreach (var ch in raw)
    {
      if (ch == '-' || char.IsWhiteSpace(ch))
      {
        continue;
      }

      var upper = char.ToUpperInvariant(ch);
      if (!((upper is >= 'A' and <= 'Z') || (upper is >= '0' and <= '9')))
      {
        return null;
      }

      builder.Append(upper);
      if (builder.Length > expectedLength)
      {
        return null;
      }
    }

    return builder.Length == expectedLength ? builder.ToString() : null;
  }

  public string HashRecoveryCode(string rawOrNormalizedCode)
  {
    var normalized = NormalizeRecoveryCode(rawOrNormalizedCode)
      ?? throw new ArgumentException("Der Wiederherstellungscode hat ein ungültiges Format.", nameof(rawOrNormalizedCode));

    return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(normalized)));
  }

  public static string Base32Encode(ReadOnlySpan<byte> data)
  {
    if (data.IsEmpty)
    {
      return string.Empty;
    }

    var output = new StringBuilder(((data.Length * 8) + 4) / 5);
    var buffer = 0;
    var bitsLeft = 0;

    foreach (var b in data)
    {
      buffer = (buffer << 8) | b;
      bitsLeft += 8;

      while (bitsLeft >= 5)
      {
        output.Append(Base32Alphabet[(buffer >> (bitsLeft - 5)) & 0x1F]);
        bitsLeft -= 5;
      }
    }

    if (bitsLeft > 0)
    {
      output.Append(Base32Alphabet[(buffer << (5 - bitsLeft)) & 0x1F]);
    }

    return output.ToString();
  }

  public static byte[] Base32Decode(string encoded)
  {
    var normalized = NormalizeBase32(encoded);
    if (normalized.Length == 0)
    {
      return [];
    }

    var bytes = new List<byte>((normalized.Length * 5) / 8);
    var buffer = 0;
    var bitsLeft = 0;

    foreach (var ch in normalized)
    {
      var value = ch switch
      {
        >= 'A' and <= 'Z' => ch - 'A',
        >= '2' and <= '7' => ch - '2' + 26,
        _ => throw new FormatException($"Ungültiges Base32-Zeichen: '{ch}'.")
      };

      buffer = (buffer << 5) | value;
      bitsLeft += 5;

      if (bitsLeft >= 8)
      {
        bytes.Add((byte)((buffer >> (bitsLeft - 8)) & 0xFF));
        bitsLeft -= 8;
      }
    }

    return bytes.ToArray();
  }

  private static string NormalizeBase32(string input)
  {
    if (string.IsNullOrWhiteSpace(input))
    {
      return string.Empty;
    }

    var builder = new StringBuilder(input.Length);
    foreach (var ch in input)
    {
      if (char.IsWhiteSpace(ch) || ch == '=')
      {
        continue;
      }

      builder.Append(char.ToUpperInvariant(ch));
    }

    return builder.ToString();
  }
}

/// <summary>
/// Issues and validates a short-lived, encrypted pending-2FA cookie between
/// password authentication and TOTP/recovery-code verification.
/// </summary>
public sealed class TwoFactorPendingCookie(
  IDataProtectionProvider dataProtectionProvider,
  IHostEnvironment environment
)
{
  public const string CookieName = "vatiplani.2fa_pending";
  public const string CookiePath = "/api/auth/2fa";
  public const string Purpose = "vatiplani.2fa.pending.v1";
  public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

  private readonly ITimeLimitedDataProtector _protector =
    dataProtectionProvider.CreateProtector(Purpose).ToTimeLimitedDataProtector();

  public void Issue(HttpContext httpContext, ulong userId, string passwordHash)
  {
    var sessionStamp = SessionStamp.Create(passwordHash);
    var payload = $"v1|{userId.ToString(CultureInfo.InvariantCulture)}|{sessionStamp}";
    var protectedToken = _protector.Protect(payload, Lifetime);

    httpContext.Response.Cookies.Append(
      CookieName,
      protectedToken,
      BuildCookieOptions(httpContext.Request.IsHttps, includeLifetime: true)
    );
  }

  public bool TryRead(HttpRequest request, out ulong userId, out string sessionStamp)
  {
    userId = 0;
    sessionStamp = string.Empty;

    if (!request.Cookies.TryGetValue(CookieName, out var token) || string.IsNullOrEmpty(token))
    {
      return false;
    }

    try
    {
      var payload = _protector.Unprotect(token, out var expiration);
      if (expiration <= DateTimeOffset.UtcNow)
      {
        return false;
      }

      var parts = payload.Split('|', 3, StringSplitOptions.None);
      if (
        parts.Length != 3
        || !string.Equals(parts[0], "v1", StringComparison.Ordinal)
        || !ulong.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var parsedUserId)
        || parsedUserId == 0
        || string.IsNullOrEmpty(parts[2])
      )
      {
        return false;
      }

      userId = parsedUserId;
      sessionStamp = parts[2];
      return true;
    }
    catch (CryptographicException)
    {
      return false;
    }
  }

  public void Clear(HttpContext httpContext)
  {
    httpContext.Response.Cookies.Delete(
      CookieName,
      BuildCookieOptions(httpContext.Request.IsHttps, includeLifetime: false)
    );
  }

  private CookieOptions BuildCookieOptions(bool isHttps, bool includeLifetime)
  {
    var options = new CookieOptions
    {
      HttpOnly = true,
      Path = CookiePath,
      SameSite = SameSiteMode.Lax,
      Secure = environment.IsDevelopment() ? isHttps : true,
      IsEssential = true
    };

    if (includeLifetime)
    {
      options.MaxAge = Lifetime;
    }

    return options;
  }
}
