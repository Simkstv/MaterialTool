using System.ComponentModel.DataAnnotations;

namespace Backend.DTOs.Organization;

public sealed record OrganizationRoleDto(
  string Id, string RoleKey, string Name, bool IsSystem, bool IsProtected,
  bool CanAssign, long MemberCount, long PermissionCount, bool Assigned
);

public sealed class OrganizationRoleNameRequest
{
  [Required, StringLength(100)]
  public string Name { get; init; } = string.Empty;
}

public sealed class OrganizationRoleAssignmentRequest
{
  [Required, MaxLength(100)]
  public string[] RoleIds { get; init; } = [];
  [Required, MaxLength(100)]
  public string[] ExpectedRoleIds { get; init; } = [];
}
