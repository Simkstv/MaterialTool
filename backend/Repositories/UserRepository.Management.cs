using System.Globalization;
using System.Text.Json;
using Backend.DTOs.User;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);
  private static AppException AdminError(int status, string code, string message) => new(status, code, message);
  private static AppException MissingUser() => AdminError(404, "USER_NOT_FOUND", "Der Benutzer wurde nicht gefunden.");
  private static AppException Denied() => AdminError(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");
  private static AppException Conflict(string message) => AdminError(409, "USER_CONFLICT", message);

  private static MySqlCommand Cmd(MySqlConnection c, MySqlTransaction? t, string sql, params (string Name, object? Value)[] parameters)
  {
    var cmd = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
    return cmd;
  }
  private static async Task<long> Number(MySqlConnection c, MySqlTransaction? t, string sql, CancellationToken ct, params (string, object?)[] p)
  {
    await using var cmd = Cmd(c, t, sql, p);
    return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }
  private static async Task Exec(MySqlConnection c, MySqlTransaction? t, string sql, CancellationToken ct, params (string, object?)[] p)
  {
    await using var cmd = Cmd(c, t, sql, p);
    await cmd.ExecuteNonQueryAsync(ct);
  }
  private static async Task<bool> PlatformAllowed(MySqlConnection c, MySqlTransaction? t, ulong actor, bool write, CancellationToken ct) =>
    await Number(c, t, """
      SELECT COUNT(*) FROM users u WHERE u.id=@actor AND u.is_active=1 AND u.deleted_at IS NULL AND (
        EXISTS(SELECT 1 FROM user_platform_roles p JOIN platform_roles r ON r.id=p.role_id WHERE p.user_id=u.id AND r.role_key='PlatformAdmin' AND r.is_system=1)
        OR (@write=0 AND EXISTS(SELECT 1 FROM effective_platform_permissions e WHERE e.user_id=u.id AND e.permission_key IN ('Platform.all','Platform.users.view'))));
      """, ct, ("@actor", actor), ("@write", write)) > 0;

  // OrganizationAdmin is scoped to an active membership in the exact organization.
  private static async Task<bool> OrgAdmin(MySqlConnection c, MySqlTransaction? t, ulong actor, ulong org, CancellationToken ct) =>
    await Number(c, t, """
      SELECT COUNT(*) FROM organization_members m
      JOIN users u ON u.id=m.user_id AND u.is_active=1 AND u.deleted_at IS NULL
      JOIN organizations o ON o.id=m.organization_id AND o.status='active'
      JOIN organization_member_roles mr ON mr.organization_id=m.organization_id AND mr.user_id=m.user_id
      JOIN roles r ON r.id=mr.role_id AND r.organization_id=m.organization_id AND r.role_key='OrganizationAdmin' AND r.is_system=1
      WHERE m.user_id=@actor AND m.organization_id=@org AND m.status='active';
      """, ct, ("@actor", actor), ("@org", org)) > 0;

  private static async Task RequireScope(MySqlConnection c, MySqlTransaction? t, ulong actor, ulong? org, bool write, CancellationToken ct)
  {
    if (org is null) { if (!await PlatformAllowed(c,t,actor,write,ct)) throw Denied(); return; }
    if (await PlatformAllowed(c,t,actor,true,ct) || await OrgAdmin(c,t,actor,org.Value,ct))
    {
      if (await Number(c,t,"SELECT COUNT(*) FROM organizations WHERE id=@org AND status='active';",ct,("@org",org)) == 1) return;
    }
    throw Denied();
  }

  public async Task ValidateAdminScopeAsync(ulong actor, ulong? org, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c, null, actor, org, true, ct);
  }

  public async Task<ManagedOrganizationDto[]> GetManagedOrganizationsAsync(ulong actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    var global = await PlatformAllowed(c,null,actor,true,ct);
    await using var cmd = Cmd(c,null,"""
      SELECT o.id,o.name,o.logo_key FROM organizations o WHERE o.status='active' AND (@global=1 OR EXISTS(
        SELECT 1 FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_active=1 AND u.deleted_at IS NULL
        JOIN organization_member_roles mr ON mr.organization_id=m.organization_id AND mr.user_id=m.user_id
        JOIN roles r ON r.organization_id=m.organization_id AND r.id=mr.role_id AND r.role_key='OrganizationAdmin' AND r.is_system=1
        WHERE m.organization_id=o.id AND m.user_id=@actor AND m.status='active')) ORDER BY o.name,o.id;
      """,("@global",global),("@actor",actor));
    var rows = new List<ManagedOrganizationDto>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while(await reader.ReadAsync(ct)) rows.Add(new(IdText(reader.GetUInt64(0)),reader.GetString(1),
      reader.IsDBNull(2) ? null : reader.GetString(2)));
    return rows.ToArray();
  }

  private const string ManagementSelect = """
    SELECT u.id,u.firstname,u.lastname,u.email,u.avatar_key,u.is_active,
      (u.password_hash IS NOT NULL AND u.password_hash<>'') AS has_password,
      EXISTS(SELECT 1 FROM user_platform_roles p WHERE p.user_id=u.id) AS has_platform_role,
      EXISTS(SELECT 1 FROM user_platform_roles p JOIN platform_roles r ON r.id=p.role_id WHERE p.user_id=u.id AND r.role_key='PlatformAdmin' AND r.is_system=1) AS is_platform_admin,
      EXISTS(SELECT 1 FROM organization_member_roles mr JOIN roles r ON r.id=mr.role_id AND r.organization_id=mr.organization_id WHERE mr.user_id=u.id AND mr.organization_id=@org AND r.role_key='OrganizationAdmin' AND r.is_system=1) AS is_org_admin,
      (SELECT JSON_ARRAYAGG(JSON_OBJECT('id',CAST(r.id AS CHAR),'name',r.name) ORDER BY r.is_system DESC,r.name,r.id)
        FROM organization_member_roles mr JOIN roles r ON r.id=mr.role_id AND r.organization_id=mr.organization_id
        WHERE mr.user_id=u.id AND mr.organization_id=@org) AS roles,
      IF(@org IS NULL,(SELECT JSON_ARRAYAGG(JSON_OBJECT('id',CAST(o.id AS CHAR),'name',o.name) ORDER BY o.name,o.id)
        FROM organization_members om JOIN organizations o ON o.id=om.organization_id WHERE om.user_id=u.id),NULL) AS member_organizations,
      m.status AS membership_status,
      COALESCE((SELECT GROUP_CONCAT(o.name ORDER BY o.name SEPARATOR ', ') FROM organization_members om JOIN organizations o ON o.id=om.organization_id WHERE om.user_id=u.id AND (@org IS NULL OR om.organization_id=@org)), '') AS organizations,
      u.email_verified_at,u.last_login_at,u.created_at,u.updated_at
    FROM users u LEFT JOIN organization_members m ON m.user_id=u.id AND m.organization_id=@org
    WHERE u.deleted_at IS NULL AND (@org IS NULL OR m.user_id IS NOT NULL)
    """;
  private static DateTime? ReadDate(MySqlDataReader r,string name) => r.IsDBNull(r.GetOrdinal(name)) ? null : DateTime.SpecifyKind(r.GetDateTime(name),DateTimeKind.Utc);
  private static UserManagementDto ReadManagement(MySqlDataReader r, bool global) => new(
    IdText(r.GetUInt64("id")),r.GetString("firstname"),r.GetString("lastname"),r.GetString("email"),
    r.IsDBNull(r.GetOrdinal("avatar_key")) ? null : r.GetString("avatar_key"),
    r.GetBoolean("is_active"),r.GetBoolean("has_password"),global && r.GetBoolean("has_platform_role"),global && r.GetBoolean("is_platform_admin"),
    r.GetBoolean("is_org_admin"),r.IsDBNull(r.GetOrdinal("membership_status")) ? null : r.GetString("membership_status"),r.GetString("organizations"),
    global ? ReadDate(r,"email_verified_at") : null,global ? ReadDate(r,"last_login_at") : null,
    ReadDate(r,"created_at")!.Value,ReadDate(r,"updated_at")!.Value,
    r.IsDBNull(r.GetOrdinal("roles")) ? [] : JsonSerializer.Deserialize<ManagedRoleDto[]>(r.GetString("roles"),JsonSerializerOptions.Web)!,
    r.IsDBNull(r.GetOrdinal("member_organizations")) ? [] : JsonSerializer.Deserialize<ManagedOrganizationDto[]>(r.GetString("member_organizations"),JsonSerializerOptions.Web)!);

  public async Task<UserPageDto> GetAdminPageAsync(ulong actor, ulong? org, string? search, bool? active, ulong? cursor, int pageSize, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c,null,actor,org,false,ct);
    await using var cmd = Cmd(c,null,ManagementSelect+"""
      AND (@cursor IS NULL OR u.id>@cursor) AND (@active IS NULL OR u.is_active=@active)
      AND (@search IS NULL OR LOCATE(@search,CONCAT(u.firstname,' ',u.lastname))>0 OR LOCATE(@search,u.email)>0)
      ORDER BY u.id LIMIT @limit;
      """,("@org",org),("@cursor",cursor),("@active",active),("@search",string.IsNullOrWhiteSpace(search)?null:search.Trim()),("@limit",pageSize+1));
    var rows = new List<UserManagementDto>();
    await using var r=await cmd.ExecuteReaderAsync(ct);
    while(await r.ReadAsync(ct)) rows.Add(ReadManagement(r,org is null));
    var items=rows.Take(pageSize).ToArray();
    return new(items,rows.Count>pageSize?items[^1].Id:null);
  }
  private static async Task<UserManagementDto> FindAdminUser(MySqlConnection c,MySqlTransaction? t,ulong? org,ulong id,CancellationToken ct)
  {
    await using var cmd=Cmd(c,t,ManagementSelect+" AND u.id=@id;",("@org",org),("@id",id));
    await using var r=await cmd.ExecuteReaderAsync(ct);
    return await r.ReadAsync(ct)?ReadManagement(r,org is null):throw MissingUser();
  }
  public async Task<UserManagementDto> GetAdminUserAsync(ulong actor,ulong? org,ulong id,CancellationToken ct)
  {
    await using var c=await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c,null,actor,org,false,ct);
    return await FindAdminUser(c,null,org,id,ct);
  }

  // Every management mutation takes the same durable row lock. ReadCommitted ensures
  // a waiting transaction rechecks actor rights and the last-admin invariant after acquiring it.
  private async Task<T> WriteAdmin<T>(ulong actor,ulong? org,Func<MySqlConnection,MySqlTransaction,Task<T>> work,CancellationToken ct)
  {
    await using var c=await _databaseService.OpenConnectionAsync(ct);
    await using var t=await c.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted,ct);
    await using(var lockCmd=Cmd(c,t,"SELECT id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 FOR UPDATE;"))
    {
      if(await lockCmd.ExecuteScalarAsync(ct) is null) throw AdminError(503,"ADMIN_ROLE_MISSING","Die Administratorrolle fehlt.");
    }
    await RequireScope(c,t,actor,org,true,ct);
    var result=await work(c,t);
    await t.CommitAsync(ct);
    return result;
  }
  private static Task Audit(MySqlConnection c,MySqlTransaction t,ulong actor,ulong? org,ulong target,string action,CancellationToken ct) => Exec(c,t,
    "INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id) VALUES (@org,@actor,@action,'user',@target);",ct,("@org",org),("@actor",actor),("@action",action),("@target",IdText(target)));
  private static async Task SetOrgRole(MySqlConnection c,MySqlTransaction t,ulong org,ulong id,string role,bool grant,CancellationToken ct)
  {
    var roleId=await Number(c,t,"SELECT COALESCE(MAX(id),0) FROM roles WHERE organization_id=@org AND role_key=@role AND (@role<>'OrganizationAdmin' OR is_system=1);",ct,("@org",org),("@role",role));
    if(roleId==0) throw Conflict("Die benötigte Organisationsrolle fehlt.");
    if(grant) await Exec(c,t,"INSERT INTO organization_member_roles (organization_id,user_id,role_id) VALUES (@org,@id,@role) ON DUPLICATE KEY UPDATE role_id=VALUES(role_id);",ct,("@org",org),("@id",id),("@role",roleId));
    else await Exec(c,t,"DELETE FROM organization_member_roles WHERE organization_id=@org AND user_id=@id AND role_id=@role;",ct,("@org",org),("@id",id),("@role",roleId));
  }
  private static async Task SetPlatformRole(MySqlConnection c,MySqlTransaction t,ulong id,bool grant,CancellationToken ct)
  {
    if(grant) await Exec(c,t,"INSERT INTO user_platform_roles (user_id,role_id) SELECT @id,id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 ON DUPLICATE KEY UPDATE role_id=VALUES(role_id);",ct,("@id",id));
    else await Exec(c,t,"DELETE p FROM user_platform_roles p JOIN platform_roles r ON r.id=p.role_id WHERE p.user_id=@id AND r.role_key='PlatformAdmin' AND r.is_system=1;",ct,("@id",id));
  }
  private static async Task AddMembership(MySqlConnection c,MySqlTransaction t,ulong org,ulong id,bool admin,CancellationToken ct)
  {
    if(await Number(c,t,"SELECT COUNT(*) FROM organizations WHERE id=@org AND status='active';",ct,("@org",org))!=1) throw Conflict("Die Organisation ist nicht aktiv oder existiert nicht.");
    await Exec(c,t,"INSERT INTO organization_members (organization_id,user_id,status) VALUES (@org,@id,'active');",ct,("@org",org),("@id",id));
    await SetOrgRole(c,t,org,id,"Mitglied",true,ct);
    if(admin) await SetOrgRole(c,t,org,id,"OrganizationAdmin",true,ct);
  }
  public Task<UserManagementDto> CreateAdminUserAsync(ulong actor,ulong? scope,ulong? organization,string first,string last,string email,string hash,bool orgAdmin,bool platformAdmin,CancellationToken ct) =>
    WriteAdmin(actor,scope,async(c,t)=>{
      await using var cmd=Cmd(c,t,"INSERT INTO users (firstname,lastname,email,password_hash,is_active) VALUES (@first,@last,@email,@hash,1);",("@first",first),("@last",last),("@email",email),("@hash",hash));
      await cmd.ExecuteNonQueryAsync(ct); var id=checked((ulong)cmd.LastInsertedId);
      if(organization is ulong org) await AddMembership(c,t,org,id,orgAdmin,ct);
      if(platformAdmin) await SetPlatformRole(c,t,id,true,ct);
      await Audit(c,t,actor,organization,id,scope is null?"Platform.users.create":"User.create",ct);
      if(orgAdmin) await Audit(c,t,actor,organization,id,"User.assignRole.OrganizationAdmin",ct);
      if(platformAdmin) await Audit(c,t,actor,null,id,"Platform.users.assignAdmin",ct);
      return await FindAdminUser(c,t,scope,id,ct);
    },ct);

  public Task<UserManagementDto> UpdateAdminUserAsync(ulong actor,ulong? org,ulong id,string first,string last,string email,CancellationToken ct) =>
    WriteAdmin(actor,org,async(c,t)=>{
      var old=await FindAdminUser(c,t,org,id,ct);
      // An organization admin must not change the identity of a shared/platform account.
      if(org is not null && !await PlatformAllowed(c,t,actor,true,ct) &&
        (await Number(c,t,"SELECT COUNT(*) FROM organization_members WHERE user_id=@id;",ct,("@id",id))!=1 ||
         await Number(c,t,"SELECT COUNT(*) FROM user_platform_roles WHERE user_id=@id;",ct,("@id",id))>0))
        throw Conflict("Dieses globale oder organisationsübergreifende Konto kann nur ein Plattformadministrator bearbeiten.");
      var changed=!string.Equals(old.Email,email,StringComparison.Ordinal);
      await Exec(c,t,"UPDATE users SET firstname=@first,lastname=@last,email_verified_at=IF(@changed,NULL,email_verified_at),session_version=session_version+IF(@changed,1,0),email=@email WHERE id=@id;",ct,("@first",first),("@last",last),("@changed",changed),("@email",email),("@id",id));
      await Audit(c,t,actor,org,id,org is null?"Platform.users.edit":"User.edit",ct);
      return await FindAdminUser(c,t,org,id,ct);
    },ct);

  private static async Task ProtectLastPlatformAdmin(MySqlConnection c,MySqlTransaction t,ulong actor,ulong id,CancellationToken ct)
  {
    if(actor==id) throw Conflict("Du kannst dein eigenes Konto nicht sperren, löschen oder als Plattformadmin abberufen.");
    if(await Number(c,t,"SELECT COUNT(*) FROM user_platform_roles p JOIN platform_roles r ON r.id=p.role_id WHERE p.user_id=@id AND r.role_key='PlatformAdmin' AND r.is_system=1;",ct,("@id",id))==0) return;
    if(await Number(c,t,"SELECT COUNT(DISTINCT u.id) FROM users u JOIN user_platform_roles p ON p.user_id=u.id JOIN platform_roles r ON r.id=p.role_id WHERE u.id<>@id AND u.is_active=1 AND u.deleted_at IS NULL AND u.password_hash IS NOT NULL AND u.password_hash<>'' AND r.role_key='PlatformAdmin' AND r.is_system=1;",ct,("@id",id))==0)
      throw Conflict("Mindestens ein aktiver Plattformadministrator muss erhalten bleiben.");
  }
  public Task<UserManagementDto> SetGlobalStatusAsync(ulong actor,ulong id,bool active,CancellationToken ct) => WriteAdmin(actor,null,async(c,t)=>{
    await FindAdminUser(c,t,null,id,ct);
    if(!active) { await ProtectLastPlatformAdmin(c,t,actor,id,ct); await ProtectOrgsLosingAccount(c,t,id,ct); }
    await Exec(c,t,"UPDATE users SET session_version=session_version+IF(is_active<>@active,1,0),is_active=@active WHERE id=@id;",ct,("@active",active),("@id",id));
    await Audit(c,t,actor,null,id,active?"Platform.users.unlock":"Platform.users.lock",ct);
    return await FindAdminUser(c,t,null,id,ct);
  },ct);
  public Task<UserManagementDto> SetGlobalAdminAsync(ulong actor,ulong id,bool grant,CancellationToken ct) => WriteAdmin(actor,null,async(c,t)=>{
    var target=await FindAdminUser(c,t,null,id,ct);
    if(grant && (!target.IsActive || !target.HasPassword)) throw Conflict("Nur aktive Benutzer mit Passwort können Plattformadmin werden.");
    if(!grant) await ProtectLastPlatformAdmin(c,t,actor,id,ct);
    await SetPlatformRole(c,t,id,grant,ct);
    await Exec(c,t,"UPDATE users SET session_version=session_version+1 WHERE id=@id;",ct,("@id",id));
    await Audit(c,t,actor,null,id,grant?"Platform.users.assignAdmin":"Platform.users.revokeAdmin",ct);
    return await FindAdminUser(c,t,null,id,ct);
  },ct);
  public Task<bool> DeleteGlobalUserAsync(ulong actor,ulong id,CancellationToken ct) => WriteAdmin(actor,null,async(c,t)=>{
    await FindAdminUser(c,t,null,id,ct); await ProtectLastPlatformAdmin(c,t,actor,id,ct); await ProtectOrgsLosingAccount(c,t,id,ct);
    await Exec(c,t,"DELETE FROM user_platform_roles WHERE user_id=@id;",ct,("@id",id));
    await Exec(c,t,"DELETE FROM organization_members WHERE user_id=@id;",ct,("@id",id));
    await Exec(c,t,"UPDATE users SET is_active=0,deleted_at=UTC_TIMESTAMP(6),session_version=session_version+1,password_hash=NULL WHERE id=@id;",ct,("@id",id));
    await Audit(c,t,actor,null,id,"Platform.users.delete",ct); return true;
  },ct);
  private static async Task<bool> OtherOrgAdminRemains(MySqlConnection c,MySqlTransaction t,ulong org,ulong id,CancellationToken ct) =>
    await Number(c,t,"""
      SELECT COUNT(DISTINCT m.user_id) FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_active=1 AND u.deleted_at IS NULL AND u.password_hash IS NOT NULL AND u.password_hash<>''
      JOIN organization_member_roles mr ON mr.organization_id=m.organization_id AND mr.user_id=m.user_id
      JOIN roles r ON r.organization_id=mr.organization_id AND r.id=mr.role_id AND r.role_key='OrganizationAdmin' AND r.is_system=1
      WHERE m.organization_id=@org AND m.status='active' AND m.user_id<>@id;
      """,ct,("@org",org),("@id",id))>0;
  private static async Task ProtectOrgAdmin(MySqlConnection c,MySqlTransaction t,ulong actor,ulong org,ulong id,CancellationToken ct)
  {
    if(!await PlatformAllowed(c,t,actor,true,ct) && actor==id) throw Conflict("Du kannst deine eigene Administrationsrolle oder Mitgliedschaft nicht entfernen.");
    if(!await OrgAdmin(c,t,id,org,ct)) return;
    if(!await OtherOrgAdminRemains(c,t,org,id,ct)) throw Conflict("Mindestens ein aktiver Organisationsadministrator muss erhalten bleiben.");
  }
  // Global lock and delete take the account out of every organization at once.
  private static async Task ProtectOrgsLosingAccount(MySqlConnection c,MySqlTransaction t,ulong id,CancellationToken ct)
  {
    var organizations=new List<(ulong Id,string Name)>();
    await using(var cmd=Cmd(c,t,"SELECT o.id,o.name FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=@id ORDER BY o.name,o.id;",("@id",id)))
    await using(var reader=await cmd.ExecuteReaderAsync(ct))
      while(await reader.ReadAsync(ct)) organizations.Add((reader.GetUInt64(0),reader.GetString(1)));
    foreach(var (org,name) in organizations)
      if(await OrgAdmin(c,t,id,org,ct) && !await OtherOrgAdminRemains(c,t,org,id,ct))
        throw Conflict($"„{name}“ hätte dann keinen aktiven Organisationsadministrator mehr. Bitte zuerst einen weiteren Administrator bestimmen.");
  }
  public Task<bool> RemoveOrganizationMemberAsync(ulong actor,ulong org,ulong id,CancellationToken ct) => WriteAdmin(actor,org,async(c,t)=>{
    await FindAdminUser(c,t,org,id,ct); await ProtectOrgAdmin(c,t,actor,org,id,ct);
    await Exec(c,t,"DELETE FROM organization_members WHERE organization_id=@org AND user_id=@id;",ct,("@org",org),("@id",id));
    await Audit(c,t,actor,org,id,"User.removeMembership",ct); return true;
  },ct);
  public Task<UserManagementDto> AddExistingMemberAsync(ulong actor,ulong org,ulong id,bool admin,CancellationToken ct) => WriteAdmin(actor,null,async(c,t)=>{
    // Niemand trägt sich selbst in eine fremde Organisation ein, auch nicht mit Freigabe.
    if(actor==id && await Number(c,t,"""
      SELECT COUNT(*) FROM organizations o WHERE o.id=@org AND NOT EXISTS(
        SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=@actor AND m.status='active');
      """,ct,("@org",org),("@actor",actor))>0)
      throw AdminError(409,"SELF_ASSIGNMENT_BLOCKED","Du kannst dich nicht selbst in eine fremde Organisation eintragen.");
    var target=await FindAdminUser(c,t,null,id,ct);
    if(!target.IsActive || (admin && !target.HasPassword)) throw Conflict("Das Konto ist nicht für diese Zuordnung geeignet.");
    await AddMembership(c,t,org,id,admin,ct);
    await Audit(c,t,actor,org,id,"User.addMembership",ct);
    if(admin) await Audit(c,t,actor,org,id,"User.assignRole.OrganizationAdmin",ct);
    return await FindAdminUser(c,t,org,id,ct);
  },ct);
}
