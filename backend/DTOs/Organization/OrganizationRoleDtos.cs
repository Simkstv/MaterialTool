namespace Backend.DTOs.Organization;

public sealed record OrganizationRoleDto(string Id, string RoleKey, string Name, bool IsSystem);
public sealed record CreateOrganizationRoleRequest(string? Name);
