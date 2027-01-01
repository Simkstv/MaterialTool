using System.Text.Json;
using Backend.DTOs.Organization;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task<OrganizationRolePermissionDto[]> ReadRolePermissionCatalog(
    MySqlConnection c, MySqlTransaction t, ulong org, ulong roleId, CancellationToken ct)
  {
    // The role is checked under the common admin transaction lock before this query.
    await using var cmd = Cmd(c, t, """
      SELECT p.permission_key, p.permission_root, p.description, rp.role_id IS NOT NULL
      FROM permissions p
      LEFT JOIN role_permissions rp ON rp.permission_id = p.id AND rp.scope = 'Organization'
        AND rp.role_id = @role
      JOIN roles r ON r.id = @role AND r.organization_id = @org
      WHERE p.scope = 'Organization'
      ORDER BY p.permission_root, p.permission_key;
      """, ("@org", org), ("@role", roleId));
    var rows = new List<OrganizationRolePermissionDto>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add(new(reader.GetString(0), reader.GetString(1), reader.GetString(2), reader.GetBoolean(3)));
    return rows.ToArray();
  }

  public Task<OrganizationRolePermissionDto[]> GetOrganizationRolePermissionsAsync(
    ulong actorId, ulong org, ulong roleId, CancellationToken ct) =>
    WriteAdmin<OrganizationRolePermissionDto[]>(actorId, org, async (c, t) =>
    {
      // Standard/system roles can be inspected but never modified here.
      if (await Number(c, t, "SELECT COUNT(*) FROM roles WHERE organization_id = @org AND id = @role;",
        ct, ("@org", org), ("@role", roleId)) != 1)
        throw AdminError(404, "ROLE_NOT_FOUND", "Die Rolle wurde nicht gefunden.");
      return await ReadRolePermissionCatalog(c, t, org, roleId, ct);
    }, ct);

  private static HashSet<string> ValidateRolePermissionKeys(string?[]? keys,
    HashSet<string> allowed)
  {
    if (keys is null || keys.Length > 512)
      throw AdminError(400, "INVALID_ROLE_PERMISSIONS", "Die Berechtigungsliste fehlt oder ist zu groß.");
    var result = new HashSet<string>(StringComparer.Ordinal);
    foreach (var key in keys)
    {
      if (key is null || key.Length > 150 || !allowed.Contains(key) || !result.Add(key))
        throw AdminError(400, "INVALID_ROLE_PERMISSIONS", "Die Liste enthält ungültige oder doppelte Berechtigungen.");
    }
    return result;
  }

  public Task<bool> UpdateOrganizationRolePermissionsAsync(ulong actorId, ulong org,
    ulong roleId, UpdateOrganizationRolePermissionsRequest request, CancellationToken ct) =>
    WriteAdmin<bool>(actorId, org, async (c, t) =>
    {
      await RequireRoleDefinitionScope(c, t, actorId, org, ct);
      await RequireCustomRole(c, t, org, roleId, ct);
      var catalog = await ReadRolePermissionCatalog(c, t, org, roleId, ct);
      var allowed = catalog.Select(p => p.Key).ToHashSet(StringComparer.Ordinal);
      var current = catalog.Where(p => p.Assigned).Select(p => p.Key).ToHashSet(StringComparer.Ordinal);
      // Validate both complete sets before any mutation; only exact organization catalog keys are accepted.
      var desired = ValidateRolePermissionKeys(request.PermissionKeys, allowed);
      var expected = ValidateRolePermissionKeys(request.ExpectedPermissionKeys, allowed);
      if (!current.SetEquals(expected))
        throw AdminError(409, "ROLE_PERMISSION_CONFLICT", "Die Berechtigungen wurden zwischenzeitlich geändert. Lade die Matrix neu.");
      if (current.SetEquals(desired)) return false;

      var removed = current.Except(desired).OrderBy(key => key, StringComparer.Ordinal).ToArray();
      var added = desired.Except(current).OrderBy(key => key, StringComparer.Ordinal).ToArray();
      foreach (var key in removed)
        await Exec(c, t, """
          DELETE rp FROM role_permissions rp
          JOIN roles r ON r.id = rp.role_id AND r.organization_id = @org
          JOIN permissions p ON p.id = rp.permission_id AND p.scope = 'Organization'
          WHERE rp.role_id = @role AND rp.scope = 'Organization' AND p.permission_key = @key;
          """, ct, ("@org", org), ("@role", roleId), ("@key", key));
      foreach (var key in added)
        await Exec(c, t, """
          INSERT INTO role_permissions (role_id, permission_id, scope)
          SELECT r.id, p.id, 'Organization' FROM roles r
          JOIN permissions p ON p.scope = 'Organization' AND p.permission_key = @key
          WHERE r.id = @role AND r.organization_id = @org AND r.is_system = 0;
          """, ct, ("@org", org), ("@role", roleId), ("@key", key));

      var details = JsonSerializer.Serialize(new { added, removed });
      await Exec(c, t, """
        INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
        VALUES (@org, @actor, 'Role.permissions.update', 'role', @target, @details);
        """, ct, ("@org", org), ("@actor", actorId), ("@target", IdText(roleId)), ("@details", details));
      return true;
    }, ct);
}
