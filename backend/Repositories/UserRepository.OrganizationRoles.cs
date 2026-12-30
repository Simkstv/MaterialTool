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
      var name = ValidateCustomRoleName(rawName);
      await EnsureUniqueRoleName(c, t, organizationId, name, null, ct);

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

  private static string ValidateCustomRoleName(string? rawName)
  {
    var name = rawName?.Trim() ?? "";
    if (name.Length is < 1 or > 100 || name.Any(char.IsControl))
      throw AdminError(400, "INVALID_ROLE_NAME", "Bitte gib einen Rollennamen mit 1 bis 100 Zeichen ein.");
    return name;
  }

  private static async Task EnsureUniqueRoleName(MySqlConnection c, MySqlTransaction t,
    ulong org, string name, ulong? exceptId, CancellationToken ct)
  {
    if (await Number(c, t, """
      SELECT COUNT(*) FROM roles
      WHERE organization_id = @org AND name = @name AND (@except IS NULL OR id <> @except);
      """, ct, ("@org", org), ("@name", name), ("@except", exceptId)) > 0)
      throw AdminError(409, "ROLE_NAME_EXISTS", "Eine Rolle mit diesem Namen existiert bereits.");
  }

  // Scope every lookup to the organization. Built-in non-system template roles
  // (e.g. Mitglied) are protected too; only server-created custom roles are mutable.
  private static async Task<OrganizationRoleDto> RequireCustomRole(
    MySqlConnection c, MySqlTransaction t, ulong org, ulong roleId, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t, """
      SELECT id, role_key, name, is_system FROM roles
      WHERE organization_id = @org AND id = @role FOR UPDATE;
      """, ("@org", org), ("@role", roleId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw AdminError(404, "ROLE_NOT_FOUND", "Die Rolle wurde nicht gefunden.");
    var role = new OrganizationRoleDto(IdText(reader.GetUInt64(0)), reader.GetString(1),
      reader.GetString(2), reader.GetBoolean(3));
    if (role.IsSystem || !role.RoleKey.StartsWith("custom-", StringComparison.Ordinal))
      throw AdminError(403, "ROLE_PROTECTED", "Diese Standard- oder Systemrolle ist geschützt.");
    return role;
  }

  private static Task WriteRoleAudit(MySqlConnection c, MySqlTransaction t,
    ulong actor, ulong org, ulong roleId, string action, ulong? memberId, CancellationToken ct) =>
    Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'role', @target,
        CASE WHEN @member IS NULL THEN NULL ELSE JSON_OBJECT('memberId', @member) END);
      """, ct, ("@org", org), ("@actor", actor), ("@action", action),
      ("@target", IdText(roleId)), ("@member", memberId.HasValue ? IdText(memberId.Value) : null));

  public Task<OrganizationRoleDto> RenameOrganizationRoleAsync(ulong actorId, ulong org,
    ulong roleId, string? rawName, string? expectedName, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto>(actorId, org, async (c, t) =>
    {
      var role = await RequireCustomRole(c, t, org, roleId, ct);
      if (!string.Equals(role.Name, expectedName, StringComparison.Ordinal))
        throw AdminError(409, "ROLE_CONFLICT", "Die Rolle wurde zwischenzeitlich geändert. Aktualisiere die Liste.");
      var name = ValidateCustomRoleName(rawName);
      if (role.Name == name) return role;
      await EnsureUniqueRoleName(c, t, org, name, roleId, ct);
      await Exec(c, t, """
        UPDATE roles SET name = @name WHERE organization_id = @org AND id = @role AND is_system = 0;
        """, ct, ("@name", name), ("@org", org), ("@role", roleId));
      await WriteRoleAudit(c, t, actorId, org, roleId, "Role.update", null, ct);
      return role with { Name = name };
    }, ct);

  public Task<bool> DeleteOrganizationRoleAsync(ulong actorId, ulong org, ulong roleId,
    CancellationToken ct) =>
    WriteAdmin<bool>(actorId, org, async (c, t) =>
    {
      await RequireCustomRole(c, t, org, roleId, ct);
      if (await Number(c, t, """
        SELECT COUNT(*) FROM organization_member_roles WHERE organization_id = @org AND role_id = @role;
        """, ct, ("@org", org), ("@role", roleId)) > 0)
        throw AdminError(409, "ROLE_IN_USE", "Entferne zuerst alle Mitgliederzuweisungen dieser Rolle.");
      // The schema cascades role_permissions only after the assignment check.
      await Exec(c, t, """
        DELETE FROM roles WHERE organization_id = @org AND id = @role AND is_system = 0;
        """, ct, ("@org", org), ("@role", roleId));
      await WriteRoleAudit(c, t, actorId, org, roleId, "Role.delete", null, ct);
      return true;
    }, ct);

  public Task<OrganizationRoleMemberPageDto> ListOrganizationRoleMembersAsync(
    ulong actorId, ulong org, ulong roleId, string? search, ulong? afterId, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleMemberPageDto>(actorId, org, async (c, t) =>
    {
      await RequireCustomRole(c, t, org, roleId, ct);
      var term = search?.Trim() ?? "";
      if (term.Length > 150)
        throw AdminError(400, "INVALID_SEARCH", "Die Suche darf höchstens 150 Zeichen enthalten.");
      await using var cmd = Cmd(c, t, """
        SELECT u.id, u.firstname, u.lastname,
          (m.status = 'active' AND u.is_active = 1 AND u.deleted_at IS NULL) AS can_assign,
          EXISTS(SELECT 1 FROM organization_member_roles mr
            WHERE mr.organization_id = @org AND mr.user_id = u.id AND mr.role_id = @role) AS assigned
        FROM organization_members m JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = @org AND (@after IS NULL OR u.id > @after)
          AND (@search = '' OR LOCATE(@search, CONCAT(u.firstname, ' ', u.lastname)) > 0)
        ORDER BY u.id LIMIT 51;
        """, ("@org", org), ("@role", roleId), ("@after", afterId), ("@search", term));
      var rows = new List<OrganizationRoleMemberDto>();
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
        rows.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1), reader.GetString(2),
          reader.GetBoolean(3), reader.GetBoolean(4)));
      var items = rows.Take(50).ToArray();
      return new OrganizationRoleMemberPageDto(items, rows.Count > 50 ? items[^1].Id : null);
    }, ct);

  public Task<bool> SetOrganizationRoleMemberAsync(ulong actorId, ulong org, ulong roleId,
    ulong memberId, bool assigned, CancellationToken ct) =>
    WriteAdmin<bool>(actorId, org, async (c, t) =>
    {
      await RequireCustomRole(c, t, org, roleId, ct);
      if (await Number(c, t, """
        SELECT COUNT(*) FROM organization_members m JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = @org AND m.user_id = @member
          AND (@grant = 0 OR (m.status = 'active' AND u.is_active = 1 AND u.deleted_at IS NULL));
        """, ct, ("@org", org), ("@member", memberId), ("@grant", assigned)) != 1)
        throw AdminError(404, "ROLE_MEMBER_NOT_AVAILABLE", "Das Mitglied ist in dieser Organisation nicht verfügbar.");

      var exists = await Number(c, t, """
        SELECT COUNT(*) FROM organization_member_roles
        WHERE organization_id = @org AND user_id = @member AND role_id = @role;
        """, ct, ("@org", org), ("@member", memberId), ("@role", roleId)) > 0;
      if (exists == assigned) return false;

      if (assigned)
        await Exec(c, t, """
          INSERT INTO organization_member_roles (organization_id, user_id, role_id)
          VALUES (@org, @member, @role);
          """, ct, ("@org", org), ("@member", memberId), ("@role", roleId));
      else
        await Exec(c, t, """
          DELETE FROM organization_member_roles
          WHERE organization_id = @org AND user_id = @member AND role_id = @role;
          """, ct, ("@org", org), ("@member", memberId), ("@role", roleId));
      await WriteRoleAudit(c, t, actorId, org, roleId, assigned ? "Role.assign" : "Role.revoke", memberId, ct);
      return true;
    }, ct);
}
