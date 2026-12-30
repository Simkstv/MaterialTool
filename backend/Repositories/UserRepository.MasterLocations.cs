using System.Data;
using System.Text.Json;
using Backend.DTOs.MasterData;
using Backend.DTOs.Organization;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task RequireMasterLocationPermission(MySqlConnection c, MySqlTransaction t,
    ulong actor, ulong org, string permission, bool suggestions, CancellationToken ct)
  {
    var allowed = await Number(c, t, """
      SELECT COUNT(*) FROM users u
      JOIN organization_members m ON m.user_id = u.id AND m.organization_id = @org AND m.status = 'active'
      JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
      WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM effective_organization_permissions p
          WHERE p.user_id = u.id AND p.organization_id = @org
          AND p.permission_key IN (@view, @wildcard))
        AND EXISTS (SELECT 1 FROM effective_organization_permissions p
          WHERE p.user_id = u.id AND p.organization_id = @org
          AND p.permission_key IN (@permission, @wildcard))
        AND (@suggestions = 0 OR (o.disabled_modules & @module) = 0);
      """, ct, ("@actor", actor), ("@org", org),
      ("@view", suggestions ? "Material.view" : "MasterData.view"),
      ("@wildcard", suggestions ? "Material.all" : "MasterData.all"),
      ("@permission", permission), ("@suggestions", suggestions),
      ("@module", OrganizationModulePolicy.Material));
    if (allowed != 1) throw Denied();
  }

  private static MasterLocationDto ReadMasterLocation(MySqlDataReader r) =>
    new(IdText(r.GetUInt64(0)), r.GetString(1), r.GetUInt32(2), r.GetBoolean(3));

  public async Task<MasterLocationDto[]> ListMasterLocationsAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    await RequireMasterLocationPermission(c, t, actor, org, "MasterData.view", false, ct);
    var rows = new List<MasterLocationDto>();
    await using (var cmd = Cmd(c, t, """
      SELECT id, name, revision, archived_at IS NOT NULL FROM master_data_locations
      WHERE organization_id = @org ORDER BY archived_at IS NOT NULL, name, id;
      """, ("@org", org)))
    await using (var r = await cmd.ExecuteReaderAsync(ct))
      while (await r.ReadAsync(ct)) rows.Add(ReadMasterLocation(r));
    await t.CommitAsync(ct);
    return rows.ToArray();
  }

  public async Task<string[]> ListMaterialLocationSuggestionsAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    await RequireMasterLocationPermission(c, t, actor, org, "Material.view", true, ct);
    var rows = new List<string>();
    await using (var cmd = Cmd(c, t, """
      SELECT name FROM master_data_locations
      WHERE organization_id = @org AND archived_at IS NULL ORDER BY name, id;
      """, ("@org", org)))
    await using (var r = await cmd.ExecuteReaderAsync(ct))
      while (await r.ReadAsync(ct)) rows.Add(r.GetString(0));
    await t.CommitAsync(ct);
    return rows.ToArray();
  }

  private async Task<T> WriteMasterLocation<T>(ulong actor, ulong org, string permission,
    Func<MySqlConnection, MySqlTransaction, Task<T>> work, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    // Match the administration lock order, then serialize organization writes.
    await using (var guard = Cmd(c, t,
      "SELECT id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 FOR UPDATE;"))
      if (await guard.ExecuteScalarAsync(ct) is null)
        throw AdminError(503, "ADMIN_ROLE_MISSING", "Die Administratorrolle fehlt.");
    await using (var guard = Cmd(c, t,
      "SELECT id FROM organizations WHERE id = @org AND status = 'active' FOR UPDATE;", ("@org", org)))
      if (await guard.ExecuteScalarAsync(ct) is null) throw Denied();
    await RequireMasterLocationPermission(c, t, actor, org, permission, false, ct);
    var result = await work(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  private static string ValidateMasterLocationName(string? raw)
  {
    var name = raw?.Trim() ?? "";
    if (name.Length is < 1 or > 255 || raw!.Length > 255 || raw.Any(char.IsControl))
      throw AdminError(400, "INVALID_LOCATION_NAME", "Bitte gib einen Lagerort mit 1 bis 255 Zeichen ohne Steuerzeichen ein.");
    return name;
  }

  private static async Task EnsureMasterLocationUnique(MySqlConnection c, MySqlTransaction t,
    ulong org, string name, ulong? id, CancellationToken ct)
  {
    if (await Number(c, t, """
      SELECT COUNT(*) FROM master_data_locations WHERE organization_id = @org
        AND name = @name AND (@id IS NULL OR id <> @id);
      """, ct, ("@org", org), ("@name", name), ("@id", id)) > 0)
      throw AdminError(409, "LOCATION_EXISTS", "Dieser Lagerort existiert bereits, möglicherweise im Archiv.");
  }

  private static async Task<MasterLocationDto> LockMasterLocation(MySqlConnection c, MySqlTransaction t,
    ulong org, ulong id, uint? revision, CancellationToken ct)
  {
    if (revision is null or 0) throw AdminError(400, "INVALID_LOCATION_REVISION", "Eine gültige Version ist erforderlich.");
    await using var cmd = Cmd(c, t, """
      SELECT id, name, revision, archived_at IS NOT NULL FROM master_data_locations
      WHERE organization_id = @org AND id = @id FOR UPDATE;
      """, ("@org", org), ("@id", id));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct)) throw AdminError(404, "LOCATION_NOT_FOUND", "Der Lagerort wurde nicht gefunden.");
    var row = ReadMasterLocation(r);
    if (row.Revision != revision) throw AdminError(409, "LOCATION_CONFLICT", "Der Lagerort wurde zwischenzeitlich geändert. Lade die Liste neu.");
    if (row.Revision == uint.MaxValue) throw AdminError(409, "LOCATION_REVISION_LIMIT", "Der Lagerort kann derzeit nicht geändert werden.");
    return row;
  }

  private static Task MasterLocationAudit(MySqlConnection c, MySqlTransaction t, ulong actor, ulong org,
    ulong id, string action, CancellationToken ct) =>
    Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (@org, @actor, @action, 'master_data_location', @target);
      """, ct, ("@org", org), ("@actor", actor), ("@action", action), ("@target", IdText(id)));

  public Task<MasterLocationDto> CreateMasterLocationAsync(ulong actor, ulong org,
    MasterLocationCreateRequest request, CancellationToken ct) =>
    WriteMasterLocation<MasterLocationDto>(actor, org, "MasterData.create", async (c, t) =>
    {
      var name = ValidateMasterLocationName(request.Name);
      await EnsureMasterLocationUnique(c, t, org, name, null, ct);
      await using var cmd = Cmd(c, t, "INSERT INTO master_data_locations (organization_id, name) VALUES (@org, @name);",
        ("@org", org), ("@name", name));
      await cmd.ExecuteNonQueryAsync(ct);
      var id = checked((ulong)cmd.LastInsertedId);
      await MasterLocationAudit(c, t, actor, org, id, "MasterData.location.create", ct);
      return new(IdText(id), name, 1, false);
    }, ct);

  public Task<MasterLocationDto> UpdateMasterLocationAsync(ulong actor, ulong org, ulong id,
    MasterLocationUpdateRequest request, CancellationToken ct) =>
    WriteMasterLocation<MasterLocationDto>(actor, org, "MasterData.edit", async (c, t) =>
    {
      var row = await LockMasterLocation(c, t, org, id, request.Revision, ct);
      if (row.Archived) throw AdminError(409, "LOCATION_ARCHIVED", "Stelle den Lagerort zuerst wieder her.");
      var name = ValidateMasterLocationName(request.Name);
      if (name == row.Name) return row;
      await EnsureMasterLocationUnique(c, t, org, name, id, ct);
      await Exec(c, t, """
        UPDATE master_data_locations SET name = @name, revision = revision + 1
        WHERE organization_id = @org AND id = @id;
        """, ct, ("@name", name), ("@org", org), ("@id", id));
      await MasterLocationAudit(c, t, actor, org, id, "MasterData.location.update", ct);
      return row with { Name = name, Revision = row.Revision + 1 };
    }, ct);

  public Task<MasterLocationDto> SetMasterLocationStateAsync(ulong actor, ulong org, ulong id,
    MasterLocationStateRequest request, CancellationToken ct) =>
    WriteMasterLocation<MasterLocationDto>(actor, org, "MasterData.delete", async (c, t) =>
    {
      if (!request.Archived.HasValue) throw AdminError(400, "INVALID_LOCATION_STATE", "Bitte gib einen gültigen Archivstatus an.");
      var row = await LockMasterLocation(c, t, org, id, request.Revision, ct);
      if (row.Archived == request.Archived.Value) return row;
      await Exec(c, t, """
        UPDATE master_data_locations
        SET archived_at = CASE WHEN @archived = 1 THEN UTC_TIMESTAMP(6) ELSE NULL END,
          revision = revision + 1 WHERE organization_id = @org AND id = @id;
        """, ct, ("@archived", request.Archived.Value), ("@org", org), ("@id", id));
      await MasterLocationAudit(c, t, actor, org, id,
        request.Archived.Value ? "MasterData.location.archive" : "MasterData.location.restore", ct);
      return row with { Archived = request.Archived.Value, Revision = row.Revision + 1 };
    }, ct);
}
