namespace Backend.Models;

public sealed class User
{
  public ulong Id { get; set; }

  public string FirstName { get; set; } = string.Empty;

  public string LastName { get; set; } = string.Empty;

  public string Email { get; set; } = string.Empty;

  public string? AvatarKey { get; set; }

  public string? AuthSubject { get; set; }

  public bool IsActive { get; set; } = true;

  public DateTime? EmailVerifiedAt { get; set; }

  public DateTime? LastLoginAt { get; set; }

  public DateTime CreatedAt { get; set; }

  public DateTime UpdatedAt { get; set; }

  // Generierte Eigenschaften
  public string FullName =>
    $"{FirstName} {LastName}".Trim();

  public bool IsEmailVerified =>
    EmailVerifiedAt.HasValue;
}