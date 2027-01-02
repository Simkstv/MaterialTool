using System.Globalization;
using Backend.DTOs.Organization;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // This is the member-facing list, not the global administration list.
  // A platform role alone does not grant organization membership or its permissions. A running access
  // grant adds the organization with the rights of its OrganizationAdmin role and the remaining seconds.
  public async Task<OrganizationMembershipDto[]> GetActiveOrganizationMembershipsAsync(
    ulong userId, CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    const string sql = """
      SELECT o.id, o.slug, o.name, o.description, o.logo_key, o.disabled_modules, o.inventory_code, o.inventory_sequence,
             r.role_key, p.permission_key, NULL AS temporary_access_seconds
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
      LEFT JOIN organization_member_roles mr
        ON mr.organization_id = m.organization_id AND mr.user_id = m.user_id
      LEFT JOIN roles r ON r.id = mr.role_id AND r.organization_id = m.organization_id
      LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.scope = 'Organization'
      LEFT JOIN permissions p ON p.id = rp.permission_id AND p.scope = 'Organization'
      WHERE m.user_id = @userId AND m.status = 'active'
      UNION ALL
      SELECT o.id, o.slug, o.name, o.description, o.logo_key, o.disabled_modules, o.inventory_code, o.inventory_sequence,
             'OrganizationAdmin', p.permission_key,
             CEILING(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6), a.expires_at) / 1000000)
      FROM active_organization_access a
      JOIN organizations o ON o.id = a.organization_id
      LEFT JOIN roles r ON r.organization_id = a.organization_id AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
      LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.scope = 'Organization'
      LEFT JOIN permissions p ON p.id = rp.permission_id AND p.scope = 'Organization'
      WHERE a.user_id = @userId;
      """;
    await using var command = new MySqlCommand(sql, connection);
    command.Parameters.AddWithValue("@userId", userId);
    await using var reader = await command.ExecuteReaderAsync(ct);
    var memberships = new Dictionary<ulong, (OrganizationMembershipDto Data, SortedSet<string> Roles, SortedSet<string> Permissions)>();
    while (await reader.ReadAsync(ct))
    {
      var id = reader.GetUInt64("id");
      if (!memberships.TryGetValue(id, out var item))
      {
        item = (new OrganizationMembershipDto(
          id.ToString(CultureInfo.InvariantCulture),
          reader.GetString("slug"), reader.GetString("name"),
          reader.IsDBNull(reader.GetOrdinal("description")) ? null : reader.GetString("description"),
          reader.IsDBNull(reader.GetOrdinal("logo_key")) ? null : reader.GetString("logo_key"),
          Array.Empty<string>(), Array.Empty<string>(),
          OrganizationModulePolicy.Decode(reader.GetInt32("disabled_modules")),
          reader.IsDBNull(reader.GetOrdinal("temporary_access_seconds"))
            ? null : Convert.ToInt32(reader["temporary_access_seconds"], CultureInfo.InvariantCulture),
          reader.IsDBNull(reader.GetOrdinal("inventory_code")) ? null : reader.GetString("inventory_code"),
          reader.GetUInt64("inventory_sequence") != 0
        ), new SortedSet<string>(StringComparer.Ordinal), new SortedSet<string>(StringComparer.Ordinal));
        memberships.Add(id, item);
      }
      if (!reader.IsDBNull(reader.GetOrdinal("role_key"))) item.Roles.Add(reader.GetString("role_key"));
      if (!reader.IsDBNull(reader.GetOrdinal("permission_key"))) item.Permissions.Add(reader.GetString("permission_key"));
    }
    return memberships.Values.Select(item => item.Data with
    {
      Roles = item.Roles.ToArray(),
      Permissions = item.Permissions.ToArray(),
    }).OrderBy(item => item.Name, StringComparer.OrdinalIgnoreCase)
      .ThenBy(item => item.Id, StringComparer.Ordinal).ToArray();
  }
}
