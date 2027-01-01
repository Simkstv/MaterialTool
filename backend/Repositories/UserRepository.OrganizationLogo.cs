using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // Authorization is checked again inside the shared admin transaction.
  public Task<string> UpdateOrganizationLogoAsync(ulong actorId, ulong organizationId,
    byte[] logo, CancellationToken ct, bool platform = true) =>
    WriteAdmin<string>(actorId, platform ? null : organizationId, async (c, t) =>
  {
    await using (var command = Cmd(c, t,
      "SELECT id FROM organizations WHERE id = @org AND status = 'active' FOR UPDATE;",
      ("@org", organizationId)))
    {
      if (await command.ExecuteScalarAsync(ct) is null)
        throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die aktive Organisation wurde nicht gefunden.");
    }

    // A new key changes the image URL even when the previous image is already rendered.
    var logoKey = $"upload-{IdText(organizationId)}-{Guid.NewGuid():N}";
    await Exec(c, t, """
      INSERT INTO organization_logos (organization_id, png_data) VALUES (@org, @png)
      ON DUPLICATE KEY UPDATE png_data = VALUES(png_data);
      """, ct, ("@org", organizationId), ("@png", logo));
    await Exec(c, t, "UPDATE organizations SET logo_key = @key WHERE id = @org;",
      ct, ("@key", logoKey), ("@org", organizationId));
    await Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (@org, @actor, 'Organization.logo.update', 'organization', @target);
      """, ct, ("@org", organizationId), ("@actor", actorId), ("@target", IdText(organizationId)));
    return logoKey;
  }, ct);

  public async Task<byte[]?> GetOrganizationLogoAsync(ulong actorId, ulong organizationId, CancellationToken ct)
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    // Platform administrators may view all active organizations. Other users
    // must have an active membership in this exact organization.
    await using var command = Cmd(connection, null, """
      SELECT l.png_data
      FROM organization_logos l
      JOIN organizations o ON o.id = l.organization_id AND o.status = 'active'
      JOIN users u ON u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE o.id = @org AND (o.logo_key = CONCAT('upload-', o.id)
        OR o.logo_key LIKE CONCAT('upload-', o.id, '-%')) AND (
        EXISTS (SELECT 1 FROM organization_members m
          WHERE m.organization_id = o.id AND m.user_id = u.id AND m.status = 'active')
        OR EXISTS (SELECT 1 FROM user_platform_roles ur JOIN platform_roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.role_key = 'PlatformAdmin' AND r.is_system = 1)
        OR EXISTS (SELECT 1 FROM effective_platform_permissions p WHERE p.user_id = u.id
          AND p.permission_key IN ('Organization.view', 'Organization.all'))
      );
      """, ("@actor", actorId), ("@org", organizationId));
    return await command.ExecuteScalarAsync(ct) as byte[];
  }
}
