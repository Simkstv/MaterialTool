using System.Data;
using System.Text.Json;
using Backend.DTOs.Settings;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task RequirePlatformSettingsPermission(
    MySqlConnection c, MySqlTransaction t, ulong actor, bool write, CancellationToken ct)
  {
    // Writers need BOTH view and edit rights; organization Settings.* never suffices.
    if (await Number(c, t, """
      SELECT COUNT(*) FROM users u WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM effective_platform_permissions p WHERE p.user_id = u.id
          AND p.permission_key IN ('Platform.settings.view', 'Platform.all'))
        AND (@write = 0 OR EXISTS (SELECT 1 FROM effective_platform_permissions p WHERE p.user_id = u.id
          AND p.permission_key IN ('Platform.settings.edit', 'Platform.all')));
      """, ct, ("@actor", actor), ("@write", write)) != 1)
      throw Denied();
  }

  // Shared with account-request creation, which locks the same singleton row.
  internal static async Task<PlatformSettingsDto> ReadPlatformSettingsRowAsync(
    MySqlConnection c, MySqlTransaction? t, bool lockRow, CancellationToken ct)
  {
    const string sql = "SELECT signup_enabled, organization_signup_enabled, signup_notice, revision, updated_at FROM platform_settings WHERE id = 1";
    await using var cmd = Cmd(c, t, sql + (lockRow ? " FOR UPDATE;" : ";"));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct))
      throw AdminError(503, "PLATFORM_SETTINGS_MISSING", "Die Systemeinstellungen sind derzeit nicht verfügbar.");
    return new(r.GetBoolean(0), r.GetBoolean(1), r.GetString(2), r.GetUInt32(3),
      r.IsDBNull(4) ? null : DateTime.SpecifyKind(r.GetDateTime(4), DateTimeKind.Utc));
  }

  public async Task<PlatformSettingsDto> GetPlatformSettingsAsync(ulong actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    await RequirePlatformSettingsPermission(c, t, actor, false, ct);
    var result = await ReadPlatformSettingsRowAsync(c, t, false, ct);
    await t.CommitAsync(ct);
    return result;
  }

  public async Task<PublicRegistrationSettingsDto> GetPublicRegistrationSettingsAsync(CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    var result = await ReadPlatformSettingsRowAsync(c, null, false, ct);
    // Only the intentionally public registration values, never admin metadata.
    return new(result.SignupEnabled, result.OrganizationSignupEnabled, result.SignupNotice);
  }

  public async Task<PlatformSettingsDto> UpdatePlatformSettingsAsync(
    ulong actor, UpdatePlatformSettingsRequest request, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    // Serialize with the existing admin role/membership mutation protocol.
    await using (var guard = Cmd(c, t,
      "SELECT id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 FOR UPDATE;"))
    {
      if (await guard.ExecuteScalarAsync(ct) is null)
        throw AdminError(503, "ADMIN_ROLE_MISSING", "Die Administratorrolle fehlt.");
    }
    await RequirePlatformSettingsPermission(c, t, actor, true, ct);
    if (request.SignupEnabled is null || request.OrganizationSignupEnabled is null || request.SignupNotice is null
        || request.ExpectedRevision is null or 0
        || request.SignupNotice.Length > 500 || request.SignupNotice.Any(char.IsControl))
      throw AdminError(400, "INVALID_PLATFORM_SETTINGS", "Bitte überprüfe die Einstellungen. Der Hinweis darf höchstens 500 Zeichen ohne Steuerzeichen enthalten.");
    var notice = request.SignupNotice.Trim();
    var current = await ReadPlatformSettingsRowAsync(c, t, true, ct);
    if (current.Revision != request.ExpectedRevision.Value)
      throw AdminError(409, "PLATFORM_SETTINGS_CONFLICT", "Die Einstellungen wurden zwischenzeitlich geändert. Lade sie neu.");

    if (current.SignupEnabled == request.SignupEnabled.Value
        && current.OrganizationSignupEnabled == request.OrganizationSignupEnabled.Value
        && current.SignupNotice == notice)
    {
      await t.CommitAsync(ct);
      return current;
    }
    if (current.Revision == uint.MaxValue)
      throw AdminError(409, "PLATFORM_SETTINGS_REVISION_LIMIT", "Die Einstellungen können derzeit nicht geändert werden.");
    await Exec(c, t, """
      UPDATE platform_settings SET signup_enabled = @enabled,
        organization_signup_enabled = @organizationEnabled, signup_notice = @notice,
        revision = revision + 1, updated_at = UTC_TIMESTAMP(6)
      WHERE id = 1 AND revision = @expected;
      """, ct, ("@enabled", request.SignupEnabled.Value),
      ("@organizationEnabled", request.OrganizationSignupEnabled.Value), ("@notice", notice), ("@expected", current.Revision));
    // Do not copy arbitrary free text into the audit log.
    var details = JsonSerializer.Serialize(new {
      signupEnabledBefore = current.SignupEnabled,
      signupEnabledAfter = request.SignupEnabled.Value,
      organizationSignupEnabledBefore = current.OrganizationSignupEnabled,
      organizationSignupEnabledAfter = request.OrganizationSignupEnabled.Value,
      signupNoticeChanged = current.SignupNotice != notice
    });
    await Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (NULL, @actor, 'Platform.settings.update', 'platform_settings', '1', @details);
      """, ct, ("@actor", actor), ("@details", details));
    var result = await ReadPlatformSettingsRowAsync(c, t, false, ct);
    await t.CommitAsync(ct);
    return result;
  }
}
