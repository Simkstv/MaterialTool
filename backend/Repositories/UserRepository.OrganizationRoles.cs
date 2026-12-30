using Backend.DTOs.Organization;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  public Task<OrganizationRoleDto[]> ListOrganizationRolesAsync(
    ulong actorId, ulong organizationId, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actorId, organizationId, async (c, t) =>
    {
      await using var cmd = Cmd(c, t, """
        SELECT id, role_key, name, is_system
        FROM roles WHERE organization_id = @org
        ORDER BY is_system DESC, name, id;
        """, ("@org", organizationId));
      var rows = new List<OrganizationRoleDto>();
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
        rows.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1),
          reader.GetString(2), reader.GetBoolean(3)));
      return rows.ToArray();
    }, ct);

  public Task<OrganizationRoleDto> CreateOrganizationRoleAsync(
    ulong actorId, ulong organizationId, string? rawName, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto>(actorId, organizationId, async (c, t) =>
    {
      var name = rawName?.Trim() ?? "";
      if (name.Length is < 1 or > 100 || name.Any(char.IsControl))
        throw AdminError(400, "INVALID_ROLE_NAME", "Bitte gib einen Rollennamen mit 1 bis 100 Zeichen ein.");

      if (await Number(c, t, """
        SELECT COUNT(*) FROM roles WHERE organization_id = @org AND name = @name;
        """, ct, ("@org", organizationId), ("@name", name)) > 0)
        throw AdminError(409, "ROLE_NAME_EXISTS", "Eine Rolle mit diesem Namen existiert bereits.");

      // Server-generated, non-system keys cannot impersonate built-in admin roles.
      // New roles start without permissions or member assignments.
      var key = "custom-" + Guid.NewGuid().ToString("N");
      await using var cmd = Cmd(c, t, """
        INSERT INTO roles (organization_id, role_key, name, is_system)
        VALUES (@org, @key, @name, 0);
        """, ("@org", organizationId), ("@key", key), ("@name", name));
      await cmd.ExecuteNonQueryAsync(ct);
      var id = checked((ulong)cmd.LastInsertedId);
      await Exec(c, t, """
        INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
        VALUES (@org, @actor, 'Role.create', 'role', @target);
        """, ct, ("@org", organizationId), ("@actor", actorId), ("@target", IdText(id)));
      return new OrganizationRoleDto(IdText(id), key, name, false);
    }, ct);
}
