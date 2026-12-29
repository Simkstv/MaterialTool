using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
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
      WHERE o.id = @org AND o.logo_key = CONCAT('upload-', o.id) AND (
        EXISTS (SELECT 1 FROM organization_members m
          WHERE m.organization_id = o.id AND m.user_id = u.id AND m.status = 'active')
        OR EXISTS (SELECT 1 FROM user_platform_roles ur JOIN platform_roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.role_key = 'PlatformAdmin' AND r.is_system = 1)
      );
      """, ("@actor", actorId), ("@org", organizationId));
    return await command.ExecuteScalarAsync(ct) as byte[];
  }
}
