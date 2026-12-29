using System.ComponentModel.DataAnnotations;

namespace Backend.DTOs.User;

public sealed class CreateUserRequest
{
  [Required, StringLength(100)]
  public string FirstName { get; init; } = string.Empty;

  [Required, StringLength(100)]
  public string LastName { get; init; } = string.Empty;

  [Required, EmailAddress, StringLength(254)]
  public string Email { get; init; } = string.Empty;

  // Optional: Ohne initiales Passwort ist keine Anmeldung möglich.
  [StringLength(1024, MinimumLength = 15)]
  public string? InitialPassword { get; init; }
}

public sealed class UpdateUserRequest
{
  [Required, StringLength(100)]
  public string FirstName { get; init; } = string.Empty;

  [Required, StringLength(100)]
  public string LastName { get; init; } = string.Empty;

  [Required, EmailAddress, StringLength(254)]
  public string Email { get; init; } = string.Empty;
}

public sealed class SetUserStatusRequest
{
  // Nullable, damit ein fehlendes JSON-Feld nicht als false gilt.
  [Required]
  public bool? IsActive { get; init; }
}

// IDs werden als Strings übertragen, damit JavaScript keine Präzision verliert.
// Passwort-Hash und AuthSubject gehören nie in die API-Antwort.
public sealed record UserManagementDto(
  string Id,
  string FirstName,
  string LastName,
  string Email,
  string? AvatarKey,
  bool IsActive,
  bool HasPassword,
  bool HasPlatformRole,
  DateTime? EmailVerifiedAt,
  DateTime? LastLoginAt,
  DateTime CreatedAt,
  DateTime UpdatedAt
);

public sealed record UserPageDto(
  IReadOnlyList<UserManagementDto> Items,
  string? NextCursor
);
