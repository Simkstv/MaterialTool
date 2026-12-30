using System.Globalization;
using Backend.DTOs.Organization;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // Use the shared administrator transaction and exact organization scope.
  // The organization lock also serializes role changes with lifecycle changes.
  private static async Task LockRoleOrganizationAsync(MySqlConnection c, MySqlTransaction t, ulong org, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t,
      "SELECT id FROM organizations WHERE id=@org AND status='active' FOR UPDATE;", ("@org", org));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die aktive Organisation wurde nicht gefunden.");
  }

  private static async Task EnsureRoleMemberAsync(MySqlConnection c, MySqlTransaction t, ulong org, ulong member, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t, """
      SELECT m.user_id FROM organization_members m
      JOIN users u ON u.id=m.user_id AND u.is_active=1 AND u.deleted_at IS NULL
      WHERE m.organization_id=@org AND m.user_id=@member AND m.status='active' FOR UPDATE;
      """, ("@org", org), ("@member", member));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw AdminError(404, "ACTIVE_MEMBER_NOT_FOUND", "Das aktive Mitglied wurde nicht gefunden.");
  }

  private static async Task<OrganizationRoleDto[]> ReadOrganizationRolesAsync(
    MySqlConnection c, MySqlTransaction t, ulong org, ulong? member, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t, """
      SELECT r.id, r.role_key, r.name, r.is_system,
        (r.is_system=1 OR r.role_key IN ('OrganizationAdmin','Mitglied','PlatformAdmin') OR EXISTS(
          SELECT 1 FROM role_templates rt WHERE rt.scope='Organization' AND rt.role_key=r.role_key)) AS protected_role,
        (r.is_system=0 AND r.role_key NOT IN ('OrganizationAdmin','Mitglied','PlatformAdmin')) AS can_assign,
        (SELECT COUNT(*) FROM organization_member_roles mr WHERE mr.organization_id=r.organization_id AND mr.role_id=r.id) AS member_count,
        (SELECT COUNT(*) FROM role_permissions rp WHERE rp.role_id=r.id AND rp.scope='Organization') AS permission_count,
        EXISTS(SELECT 1 FROM organization_member_roles mr WHERE mr.organization_id=r.organization_id
          AND mr.role_id=r.id AND mr.user_id=@member) AS assigned
      FROM roles r WHERE r.organization_id=@org ORDER BY r.name,r.id;
      """, ("@org", org), ("@member", member));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    var roles = new List<OrganizationRoleDto>();
    while (await reader.ReadAsync(ct))
      roles.Add(new OrganizationRoleDto(IdText(reader.GetUInt64(0)), reader.GetString(1), reader.GetString(2),
        reader.GetBoolean(3), reader.GetBoolean(4), reader.GetBoolean(5),
        reader.GetInt64(6), reader.GetInt64(7), reader.GetBoolean(8)));
    return roles.ToArray();
  }

  private static string ValidateRoleName(string? raw)
  {
    var name = raw?.Trim() ?? "";
    if (name.Length is < 1 or > 100 || name.Any(char.IsControl))
      throw AdminError(400, "INVALID_ROLE_NAME", "Bitte gib einen gültigen Rollennamen mit maximal 100 Zeichen ein.");
    return name;
  }

  private static async Task EnsureUniqueRoleNameAsync(
    MySqlConnection c, MySqlTransaction t, ulong org, string name, ulong? except, CancellationToken ct)
  {
    if (await Number(c,t,"SELECT COUNT(*) FROM roles WHERE organization_id=@org AND name=@name AND (@except IS NULL OR id<>@except);",
      ct, ("@org",org), ("@name",name), ("@except",except)) > 0)
      throw AdminError(409, "ROLE_NAME_EXISTS", "Eine Rolle mit diesem Namen existiert bereits.");
  }

  private static OrganizationRoleDto RequireEditableRole(IEnumerable<OrganizationRoleDto> roles, ulong id)
  {
    var role = roles.SingleOrDefault(r => r.Id == IdText(id))
      ?? throw AdminError(404, "ROLE_NOT_FOUND", "Die Rolle wurde nicht gefunden.");
    if (role.IsProtected)
      throw AdminError(403, "PROTECTED_ROLE", "Standard- und Systemrollen können hier nicht verändert werden.");
    return role;
  }

  private static Task AuditOrganizationRoleAsync(MySqlConnection c, MySqlTransaction t, ulong actor, ulong org,
    string action, ulong target, string targetType, CancellationToken ct) =>
    Exec(c,t,"""
      INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id)
      VALUES (@org,@actor,@action,@type,@target);
      """,ct,("@org",org),("@actor",actor),("@action",action),("@type",targetType),("@target",IdText(target)));

  public Task<OrganizationRoleDto[]> GetOrganizationRolesAsync(ulong actor, ulong org, ulong? member, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actor, org, async(c,t) => {
      await LockRoleOrganizationAsync(c,t,org,ct);
      if (member.HasValue) await EnsureRoleMemberAsync(c,t,org,member.Value,ct);
      return await ReadOrganizationRolesAsync(c,t,org,member,ct);
    },ct);

  public Task<OrganizationRoleDto[]> CreateOrganizationRoleAsync(ulong actor, ulong org, string rawName, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actor,org,async(c,t) => {
      await LockRoleOrganizationAsync(c,t,org,ct);
      var name = ValidateRoleName(rawName);
      await EnsureUniqueRoleNameAsync(c,t,org,name,null,ct);
      if (await Number(c,t,"SELECT COUNT(*) FROM roles WHERE organization_id=@org;",ct,("@org",org)) >= 100)
        throw AdminError(409,"ROLE_LIMIT_REACHED","Pro Organisation sind maximal 100 Rollen möglich.");
      // Stable opaque key; a rename never changes existing role assignments.
      await using var cmd = Cmd(c,t,"INSERT INTO roles (organization_id,role_key,name,is_system) VALUES (@org,@key,@name,0);",
        ("@org",org),("@key","custom-" + Guid.NewGuid().ToString("N")),("@name",name));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditOrganizationRoleAsync(c,t,actor,org,"Organization.role.create",checked((ulong)cmd.LastInsertedId),"role",ct);
      return await ReadOrganizationRolesAsync(c,t,org,null,ct);
    },ct);

  public Task<OrganizationRoleDto[]> RenameOrganizationRoleAsync(ulong actor, ulong org, ulong roleId, string rawName, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actor,org,async(c,t) => {
      await LockRoleOrganizationAsync(c,t,org,ct);
      var role = RequireEditableRole(await ReadOrganizationRolesAsync(c,t,org,null,ct),roleId);
      var name = ValidateRoleName(rawName);
      if (role.Name == name) return await ReadOrganizationRolesAsync(c,t,org,null,ct);
      await EnsureUniqueRoleNameAsync(c,t,org,name,roleId,ct);
      await Exec(c,t,"UPDATE roles SET name=@name WHERE organization_id=@org AND id=@role AND is_system=0;",
        ct,("@name",name),("@org",org),("@role",roleId));
      await AuditOrganizationRoleAsync(c,t,actor,org,"Organization.role.rename",roleId,"role",ct);
      return await ReadOrganizationRolesAsync(c,t,org,null,ct);
    },ct);

  public Task<OrganizationRoleDto[]> DeleteOrganizationRoleAsync(ulong actor, ulong org, ulong roleId, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actor,org,async(c,t) => {
      await LockRoleOrganizationAsync(c,t,org,ct);
      var role = RequireEditableRole(await ReadOrganizationRolesAsync(c,t,org,null,ct),roleId);
      if (role.MemberCount != 0)
        throw AdminError(409,"ROLE_IN_USE","Entferne zuerst alle Zuordnungen dieser Rolle.");
      // FK cascades remove only this role's permission links; no member or account is deleted.
      await Exec(c,t,"DELETE FROM roles WHERE organization_id=@org AND id=@role AND is_system=0;",ct,("@org",org),("@role",roleId));
      await AuditOrganizationRoleAsync(c,t,actor,org,"Organization.role.delete",roleId,"role",ct);
      return await ReadOrganizationRolesAsync(c,t,org,null,ct);
    },ct);

  private static HashSet<ulong> ParseRoleIds(string[]? ids)
  {
    if (ids is null || ids.Length > 100)
      throw AdminError(400,"INVALID_ROLE_IDS","Ungültige Rollenauswahl.");
    var result = new HashSet<ulong>();
    foreach (var id in ids)
      if (!ulong.TryParse(id,NumberStyles.None,CultureInfo.InvariantCulture,out var parsed)
        || parsed == 0 || IdText(parsed) != id || !result.Add(parsed))
        throw AdminError(400,"INVALID_ROLE_IDS","Ungültige oder doppelte Rollen-ID.");
    return result;
  }

  public Task<OrganizationRoleDto[]> SetOrganizationMemberRolesAsync(ulong actor, ulong org, ulong member,
    OrganizationRoleAssignmentRequest request, CancellationToken ct) =>
    WriteAdmin<OrganizationRoleDto[]>(actor,org,async(c,t) => {
      await LockRoleOrganizationAsync(c,t,org,ct);
      await EnsureRoleMemberAsync(c,t,org,member,ct);
      var desired = ParseRoleIds(request.RoleIds);
      var expected = ParseRoleIds(request.ExpectedRoleIds);
      var roles = await ReadOrganizationRolesAsync(c,t,org,member,ct);
      var assignable = roles.Where(r => r.CanAssign).Select(r => ulong.Parse(r.Id,CultureInfo.InvariantCulture)).ToHashSet();
      var current = roles.Where(r => r.CanAssign && r.Assigned).Select(r => ulong.Parse(r.Id,CultureInfo.InvariantCulture)).ToHashSet();
      if (!current.SetEquals(expected))
        throw AdminError(409,"ROLE_ASSIGNMENT_CONFLICT","Die Rollenzuordnung wurde zwischenzeitlich geändert. Lade sie erneut.");
      if (!desired.IsSubsetOf(assignable))
        throw AdminError(400,"INVALID_ROLE_IDS","Die Auswahl enthält eine nicht zuweisbare Rolle dieser Organisation.");
      // Never replace protected membership/admin role links.
      foreach (var id in current.Except(desired))
        await Exec(c,t,"DELETE FROM organization_member_roles WHERE organization_id=@org AND user_id=@member AND role_id=@role;",
          ct,("@org",org),("@member",member),("@role",id));
      foreach (var id in desired.Except(current))
        await Exec(c,t,"INSERT INTO organization_member_roles (organization_id,user_id,role_id) VALUES (@org,@member,@role);",
          ct,("@org",org),("@member",member),("@role",id));
      if (!current.SetEquals(desired))
        await AuditOrganizationRoleAsync(c,t,actor,org,"Organization.role.assign",member,"user",ct);
      return await ReadOrganizationRolesAsync(c,t,org,member,ct);
    },ct);
}
