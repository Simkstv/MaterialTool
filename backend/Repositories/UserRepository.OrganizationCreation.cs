using Backend.DTOs.Organization;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task RequirePlatformOrganizationRead(MySqlConnection c, MySqlTransaction t, ulong actor, CancellationToken ct)
  {
    if (await PlatformAllowed(c, t, actor, true, ct)) return;
    if (await Number(c, t, """
      SELECT COUNT(*) FROM users u WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM effective_platform_permissions p WHERE p.user_id = u.id
          AND p.permission_key IN ('Organization.view', 'Organization.all'));
      """, ct, ("@actor", actor)) != 1) throw Denied();
  }

  public async Task<CreatedOrganizationDto[]> ListPlatformOrganizationsAsync(ulong actorId, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
    await RequirePlatformOrganizationRead(c, t, actorId, ct);
    var rows = new List<CreatedOrganizationDto>();
    await using (var cmd = Cmd(c, t, """
      SELECT id, name, slug, description, status, logo_key, inventory_code, inventory_sequence
      FROM organizations ORDER BY name, id;
      """))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
      while (await reader.ReadAsync(ct)) rows.Add(ReadOrganizationRow(reader));
    await t.CommitAsync(ct);
    return rows.ToArray();
  }

  private static CreatedOrganizationDto ReadOrganizationRow(MySqlDataReader reader) =>
    new(IdText(reader.GetUInt64(0)), reader.GetString(1), reader.GetString(2),
      reader.IsDBNull(3) ? null : reader.GetString(3), reader.GetString(4),
      reader.IsDBNull(5) ? null : reader.GetString(5),
      reader.IsDBNull(6) ? null : reader.GetString(6), reader.GetUInt64(7) != 0);

  public Task<CreatedOrganizationDto> UpdateOrganizationStatusAsync(
    ulong actorId, ulong organizationId, string status, string expectedStatus, CancellationToken ct) =>
    WriteAdmin<CreatedOrganizationDto>(actorId, null, async (c, t) =>
    {
      var previous = await ReadOrganizationDetailsAsync(c, t, organizationId, ct, activeOnly: false);
      if (previous.Status != expectedStatus)
        throw AdminError(409, "ORGANIZATION_STATUS_CONFLICT", "Der Organisationsstatus wurde zwischenzeitlich geändert. Aktualisiere die Liste.");
      if (previous.Status == status) return previous;

      await Exec(c, t, "UPDATE organizations SET status = @status WHERE id = @org;",
        ct, ("@status", status), ("@org", organizationId));
      await Exec(c, t, """
        INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
        VALUES (@org, @actor, @action, 'organization', @target);
        """, ct, ("@org", organizationId), ("@actor", actorId),
        ("@action", "Organization.status." + status), ("@target", IdText(organizationId)));
      return await ReadOrganizationDetailsAsync(c, t, organizationId, ct, activeOnly: false);
    }, ct);

  private static async Task<CreatedOrganizationDto> ReadOrganizationDetailsAsync(
    MySqlConnection c, MySqlTransaction t, ulong organizationId, CancellationToken ct, bool activeOnly = true)
  {
    await using var command = Cmd(c, t, """
      SELECT id, name, slug, description, status, logo_key, inventory_code, inventory_sequence
      FROM organizations WHERE id = @org AND (@activeOnly = 0 OR status = 'active') FOR UPDATE;
      """, ("@org", organizationId), ("@activeOnly", activeOnly));
    await using var reader = await command.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die Organisation wurde nicht gefunden.");
    return ReadOrganizationRow(reader);
  }

  public Task<CreatedOrganizationDto> GetOrganizationDetailsAsync(
    ulong actorId, ulong organizationId, CancellationToken ct) =>
    WriteAdmin<CreatedOrganizationDto>(actorId, null,
      (c, t) => ReadOrganizationDetailsAsync(c, t, organizationId, ct), ct);

  public Task<CreatedOrganizationDto> UpdateOrganizationDetailsAsync(
    ulong actorId, ulong organizationId, string name, string slug, string? description,
    OrganizationDetailsSnapshot expected, CancellationToken ct, bool platform = true, string? inventoryCode = null) =>
    WriteAdmin<CreatedOrganizationDto>(actorId, platform ? null : organizationId, async (c, t) =>
    {
      var previous = await ReadOrganizationDetailsAsync(c, t, organizationId, ct);
      // Only platform admins change the slug.
      if (!platform && slug != previous.Slug) throw Denied();
      if (previous.Name != expected.Name || previous.Slug != expected.Slug || previous.Description != expected.Description)
        throw AdminError(409, "ORGANIZATION_DETAILS_CONFLICT", "Die Organisationsdaten wurden zwischenzeitlich geändert. Lade die Seite neu.");
      if (inventoryCode is not null && previous.InventoryCode != expected.InventoryCode)
        throw AdminError(409, "ORGANIZATION_DETAILS_CONFLICT", "Das Inventarkürzel wurde zwischenzeitlich geändert.");
      if (inventoryCode is not null && previous.InventoryCodeLocked && inventoryCode != previous.InventoryCode)
        throw AdminError(409, "INVENTORY_CODE_LOCKED", "Das Inventarkürzel kann nach der ersten Nummernvergabe nicht geändert werden.");
      if (previous.Name == name && previous.Slug == slug && previous.Description == description && (inventoryCode is null || inventoryCode == previous.InventoryCode))
        return previous;
      try
      {
        await Exec(c, t, """
          UPDATE organizations SET name = @name, slug = @slug, description = @description,
            inventory_code = COALESCE(@code, inventory_code)
          WHERE id = @org AND status = 'active';
          """, ct, ("@name", name), ("@slug", slug), ("@description", description), ("@org", organizationId), ("@code", inventoryCode));
      }
      catch (MySqlException ex) when (ex.Number == 1062)
      {
        throw new AppException(409, "ORGANIZATION_IDENTIFIER_EXISTS", "Die Organisationskennung oder das Inventarkürzel ist bereits vergeben.");
      }

      await Exec(c, t, """
        INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
        VALUES (@org, @actor, 'Organization.details.update', 'organization', @target);
        """, ct, ("@org", organizationId), ("@actor", actorId), ("@target", IdText(organizationId)));
      return await ReadOrganizationDetailsAsync(c, t, organizationId, ct);
    }, ct);

  // Reuse the same transaction, PlatformAdmin lock and server-side authorization
  // as the existing global user-management mutations. A null scope requires
  // the active system role PlatformAdmin; organization roles are not sufficient.
  public Task<CreatedOrganizationDto> CreateOrganizationAsync(
    ulong actorId, string name, string slug, string? description, byte[]? logo,
    CancellationToken ct = default
  ) => WriteAdmin<CreatedOrganizationDto>(actorId, null,
    (c, t) => InsertOrganizationAsync(c, t, actorId, name, slug, description, logo, ct), ct);

  // Callers must hold the PlatformAdmin lock and have authorized the actor.
  // Shared with the approval of requests for a new organization.
  internal static async Task<CreatedOrganizationDto> InsertOrganizationAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId,
    string name, string slug, string? description, byte[]? logo, CancellationToken ct)
  {
    ulong id;
    await using (var command = Cmd(c, t, """
      INSERT INTO organizations (name, slug, description, status)
      VALUES (@name, @slug, @description, 'active');
      """, ("@name", name), ("@slug", slug), ("@description", description)))
    {
      try
      {
        await command.ExecuteNonQueryAsync(ct);
      }
      catch (MySqlException ex) when (ex.Number == 1062)
      {
        throw new AppException(409, "ORGANIZATION_SLUG_EXISTS",
          "Diese Organisationskennung ist bereits vergeben.");
      }
      id = checked((ulong)command.LastInsertedId);
    }

    string? logoKey = null;
    if (logo is not null)
    {
      logoKey = $"upload-{IdText(id)}";
      await Exec(c, t, "INSERT INTO organization_logos (organization_id, png_data) VALUES (@org, @png);",
        ct, ("@org", id), ("@png", logo));
      await Exec(c, t, "UPDATE organizations SET logo_key = @key WHERE id = @org;",
        ct, ("@key", logoKey), ("@org", id));
    }

    // Equivalent to seed_organization_roles in the schema. Keep the statements
    // inside the existing transaction; no separate EXECUTE grant is needed.
    await Exec(c, t, """
      INSERT INTO roles (organization_id, role_key, name, color, is_system)
      SELECT @org, role_key, name, color, is_system
      FROM role_templates WHERE scope = 'Organization';
      """, ct, ("@org", id));

    await Exec(c, t, """
      INSERT INTO role_permissions (role_id, permission_id, scope)
      SELECT r.id, tp.permission_id, 'Organization'
      FROM roles r
      JOIN role_templates rt ON rt.role_key = r.role_key AND rt.scope = 'Organization'
      JOIN role_template_permissions tp ON tp.template_id = rt.id AND tp.scope = 'Organization'
      WHERE r.organization_id = @org;
      """, ct, ("@org", id));

    // Without these roles the existing AddMembership operation would fail.
    var requiredRoles = await Number(c, t, """
      SELECT COUNT(*) FROM roles
      WHERE organization_id = @org
        AND ((role_key = 'OrganizationAdmin' AND is_system = 1) OR role_key = 'Mitglied');
      """, ct, ("@org", id));
    var adminPermissions = await Number(c, t, """
      SELECT COUNT(*) FROM role_permissions rp
      JOIN roles r ON r.id = rp.role_id
      WHERE r.organization_id = @org AND r.role_key = 'OrganizationAdmin'
        AND rp.scope = 'Organization';
      """, ct, ("@org", id));
    if (requiredRoles != 2 || adminPermissions == 0)
      throw new AppException(503, "ORGANIZATION_ROLE_TEMPLATES_MISSING",
        "Die benötigten Rollenvorlagen fehlen. Die Organisation wurde nicht angelegt.");

    // Organization, standard roles, permissions and audit entry are atomic.
    await Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (@org, @actor, 'Organization.create', 'organization', @target);
      """, ct, ("@org", id), ("@actor", actorId), ("@target", IdText(id)));

    return new CreatedOrganizationDto(IdText(id), name, slug, description, "active", logoKey);
  }
}
