namespace Backend.Models;

public sealed class AuthUser
{
  public ulong Id { get; set; }

  public string FirstName { get; set; } = string.Empty;

  public string LastName { get; set; } = string.Empty;

  public string Email { get; set; } = string.Empty;

  public string? PasswordHash { get; set; }

  // Steigt bei Sperren, Passwort-, E-Mail- und Adminwechsel und beendet alte Sitzungen.
  public ulong SessionVersion { get; set; }

  public string? AvatarKey { get; set; }

  public bool IsActive { get; set; }

  public DateTime? EmailVerifiedAt { get; set; }

  public DateTime? LastLoginAt { get; set; }

  public DateTime CreatedAt { get; set; }

  public DateTime UpdatedAt { get; set; }
}