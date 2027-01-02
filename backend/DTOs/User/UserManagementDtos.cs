using System.ComponentModel.DataAnnotations;

namespace Backend.DTOs.User;

public sealed class CreateUserRequest
{
  [Required, StringLength(100)] public string FirstName { get; init; } = "";
  [Required, StringLength(100)] public string LastName { get; init; } = "";
  [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = "";
  [Required, StringLength(1024, MinimumLength = 15)] public string InitialPassword { get; init; } = "";
  [System.Text.Json.Serialization.JsonNumberHandling(System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString)]
  public ulong? OrganizationId { get; init; }
  public bool OrganizationAdmin { get; init; }
  public bool PlatformAdmin { get; init; }
}

public sealed class UpdateUserRequest
{
  [Required, StringLength(100)] public string FirstName { get; init; } = "";
  [Required, StringLength(100)] public string LastName { get; init; } = "";
  [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = "";
}

public sealed class SetUserStatusRequest { [Required] public bool? IsActive { get; init; } }
public sealed class SetAdminRequest { [Required] public bool? IsAdmin { get; init; } }
public sealed class SetMemberRolesRequest
{
  [Required, MaxLength(200)] public string[]? RoleIds { get; init; }
  [Required, MaxLength(200)] public string[]? ExpectedRoleIds { get; init; }
}
public sealed record ManagedOrganizationDto(string Id, string Name, string? LogoKey = null);
public sealed record UserManagementDto(
  string Id, string FirstName, string LastName, string Email, string? AvatarKey,
  bool IsActive, bool HasPassword, bool HasPlatformRole, bool IsPlatformAdmin,
  bool IsOrganizationAdmin, string? MembershipStatus, string Organizations,
  DateTime? EmailVerifiedAt, DateTime? LastLoginAt, DateTime CreatedAt, DateTime UpdatedAt,
  ManagedRoleDto[] Roles, ManagedOrganizationDto[] MemberOrganizations
);
// MemberOrganizations: every membership regardless of its status; only filled in the platform-wide scope.
// Roles of a member in the requested organization; empty in the platform-wide list.
public sealed record ManagedRoleDto(string Id, string Name);
public sealed record UserPageDto(IReadOnlyList<UserManagementDto> Items, string? NextCursor);
