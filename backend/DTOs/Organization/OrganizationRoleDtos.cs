namespace Backend.DTOs.Organization;

public sealed record OrganizationRoleDto(string Id, string RoleKey, string Name, bool IsSystem, int MemberCount = 0);
public sealed record CreateOrganizationRoleRequest(string? Name);
public sealed record RenameOrganizationRoleRequest(string? Name, string? ExpectedName);
public sealed record SetOrganizationRoleMemberRequest(bool? Assigned);
public sealed record OrganizationRoleMemberDto(string Id, string FirstName, string LastName, bool CanAssign, bool Assigned);
public sealed record OrganizationRoleMemberPageDto(OrganizationRoleMemberDto[] Items, string? NextCursor);
public sealed record OrganizationRolePermissionDto(string Key, string Root, string Description, bool Assigned);
public sealed record UpdateOrganizationRolePermissionsRequest(string?[]? PermissionKeys, string?[]? ExpectedPermissionKeys);
