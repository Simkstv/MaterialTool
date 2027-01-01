using System.Globalization;
using Backend.DTOs.Organization;
using Backend.DTOs.User;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  public Task<OrganizationRoleDto[]> ListOrganizationRolesAsync(
    ulong actorId, ulong organizationId, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actorId, organizationId, async (c, t) =>
    {
      await using var cmd = Cmd(c, t, """
        SELECT r.id, r.role_key, r.name, r.is_system,
          (SELECT COUNT(*) FROM organization_member_roles mr
            WHERE mr.organization_id = r.organization_id AND mr.role_id = r.id)
        FROM roles r WHERE r.organization_id = @org
        ORDER BY r.is_system DESC, (r.role_key LIKE 'custom-%'), r.name, r.id;
        """, ("@org", organizationId));
      var rows = new List<OrganizationRoleDto>();
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
        rows.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1),
          reader.GetString(2), reader.GetBoolean(3), reader.GetInt32(4)));
      return rows.ToArray();
    }, ct);

  public Task<OrganizationRoleDto> CreateOrganizationRoleAsync(
    ulong actorId, ulong organizationId, string? rawName, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto>(actorId, organizationId, async (c, t) =>
    {
      await RequireRoleDefinitionScope(c, t, actorId, organizationId, ct);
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
    var role = await RequireRole(c, t, org, roleId, ct);
    if (role.IsSystem || !role.RoleKey.StartsWith("custom-", StringComparison.Ordinal))
      throw AdminError(403, "ROLE_PROTECTED", "Diese Standard- oder Systemrolle ist geschützt.");
    return role;
  }

  // Every role of the organization can be assigned, only custom roles can be changed.
  private static async Task<OrganizationRoleDto> RequireRole(
    MySqlConnection c, MySqlTransaction t, ulong org, ulong roleId, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t, """
      SELECT id, role_key, name, is_system FROM roles
      WHERE organization_id = @org AND id = @role FOR UPDATE;
      """, ("@org", org), ("@role", roleId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw AdminError(404, "ROLE_NOT_FOUND", "Die Rolle wurde nicht gefunden.");
    return new OrganizationRoleDto(IdText(reader.GetUInt64(0)), reader.GetString(1),
      reader.GetString(2), reader.GetBoolean(3));
  }

  // Which roles exist and what they may do is decided inside the organization. Platform admins
  // manage members everywhere, but change roles only where they are an active member themselves.
  private static async Task RequireRoleDefinitionScope(MySqlConnection c, MySqlTransaction t,
    ulong actor, ulong org, CancellationToken ct)
  {
    // WriteAdmin has already required an organization admin or platform admin.
    if (await Number(c, t, """
      SELECT COUNT(*) FROM organization_members
      WHERE organization_id = @org AND user_id = @actor AND status = 'active';
      """, ct, ("@org", org), ("@actor", actor)) != 1) throw Denied();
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
      await RequireRoleDefinitionScope(c, t, actorId, org, ct);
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
      await RequireRoleDefinitionScope(c, t, actorId, org, ct);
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
      await RequireRole(c, t, org, roleId, ct);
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
      var role = await RequireRole(c, t, org, roleId, ct);
      var member = await FindAdminUser(c, t, org, memberId, ct);
      if (member.Roles.Any(item => item.Id == role.Id) == assigned) return false;
      await ChangeMemberRole(c, t, actorId, org, member, role, assigned, ct);
      await EnsureMemberHasRole(c, t, org, memberId, ct);
      return true;
    }, ct);

  // Replaces all roles of a member at once, so a switch never leaves the member without access.
  public Task<UserManagementDto> SetMemberRolesAsync(ulong actorId, ulong org, ulong memberId,
    IReadOnlySet<ulong> roleIds, IReadOnlySet<ulong> expectedRoleIds, CancellationToken ct) =>
    WriteAdmin<UserManagementDto>(actorId, org, async (c, t) =>
    {
      var member = await FindAdminUser(c, t, org, memberId, ct);
      var current = member.Roles.Select(item => ulong.Parse(item.Id, CultureInfo.InvariantCulture)).ToHashSet();
      if (!current.SetEquals(expectedRoleIds))
        throw AdminError(409, "MEMBER_ROLES_CONFLICT", "Die Rollen wurden zwischenzeitlich geändert. Öffne den Dialog erneut.");
      foreach (var roleId in roleIds.Except(current).Order())
        await ChangeMemberRole(c, t, actorId, org, member, await RequireRole(c, t, org, roleId, ct), true, ct);
      foreach (var roleId in current.Except(roleIds).Order())
        await ChangeMemberRole(c, t, actorId, org, member, await RequireRole(c, t, org, roleId, ct), false, ct);
      await EnsureMemberHasRole(c, t, org, memberId, ct);
      return await FindAdminUser(c, t, org, memberId, ct);
    }, ct);

  // Callers hold the admin lock and have checked that the role belongs to the organization.
  private static async Task ChangeMemberRole(MySqlConnection c, MySqlTransaction t, ulong actorId,
    ulong org, UserManagementDto member, OrganizationRoleDto role, bool assigned, CancellationToken ct)
  {
    var memberId = ulong.Parse(member.Id, CultureInfo.InvariantCulture);
    var roleId = ulong.Parse(role.Id, CultureInfo.InvariantCulture);
    if (assigned && (!member.IsActive || member.MembershipStatus != "active"))
      throw AdminError(409, "ROLE_MEMBER_NOT_AVAILABLE", "Nur aktive Mitglieder können neue Rollen erhalten.");
    if (role.IsSystem)
    {
      if (assigned && !member.HasPassword)
        throw Conflict("Nur aktive Mitglieder mit Passwort können Organisationsadmin werden.");
      if (!assigned) await ProtectOrgAdmin(c, t, actorId, org, memberId, ct);
    }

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
  }

  private static async Task EnsureMemberHasRole(
    MySqlConnection c, MySqlTransaction t, ulong org, ulong memberId, CancellationToken ct)
  {
    if (await Number(c, t, """
      SELECT COUNT(*) FROM organization_member_roles WHERE organization_id = @org AND user_id = @member;
      """, ct, ("@org", org), ("@member", memberId)) == 0)
      throw AdminError(409, "MEMBER_ROLE_REQUIRED", "Jedes Mitglied braucht mindestens eine Rolle.");
  }
}
