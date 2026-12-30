namespace Backend.DTOs.Organization;

// IDs are strings to preserve unsigned BIGINT precision in JavaScript.
public sealed record OrganizationMembershipDto(
  string Id,
  string Slug,
  string Name,
  string? Description,
  string? LogoKey,
  string[] Roles,
  string[] Permissions,
  Dictionary<string, bool> Modules,
  Dictionary<string, string>? RoleNames = null
);
