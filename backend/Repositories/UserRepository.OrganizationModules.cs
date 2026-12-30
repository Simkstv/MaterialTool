using Backend.DTOs.Organization;
using System.Text.Json;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  public async Task<Dictionary<string, bool>> GetOrganizationModulesAsync(
    ulong actorId, ulong organizationId, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c, null, actorId, null, true, ct);
    await using var cmd = Cmd(c, null,
      "SELECT disabled_modules FROM organizations WHERE id = @org AND status = 'active';",
      ("@org", organizationId));
    var value = await cmd.ExecuteScalarAsync(ct);
    if (value is null || value is DBNull)
      throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die aktive Organisation wurde nicht gefunden.");
    return OrganizationModulePolicy.Decode(Convert.ToInt32(value));
  }

  public Task<Dictionary<string, bool>> UpdateOrganizationModulesAsync(
    ulong actorId, ulong organizationId, Dictionary<string, bool> settings,
    Dictionary<string, bool> expected, CancellationToken ct) =>
    WriteAdmin<Dictionary<string, bool>>(actorId, null, async (c, t) =>
    {
      var mask = OrganizationModulePolicy.Encode(settings);
      var expectedMask = OrganizationModulePolicy.Encode(expected);
      await using (var cmd = Cmd(c, t,
        "SELECT disabled_modules FROM organizations WHERE id = @org AND status = 'active' FOR UPDATE;",
        ("@org", organizationId)))
      {
        var value = await cmd.ExecuteScalarAsync(ct);
        if (value is null || value is DBNull)
          throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die aktive Organisation wurde nicht gefunden.");
        var current = Convert.ToInt32(value);
        if ((current & 63) != expectedMask)
          throw AdminError(409, "ORGANIZATION_MODULES_CONFLICT", "Die Moduleinstellungen wurden zwischenzeitlich geändert. Lade sie erneut.");
        // Preserve flags introduced by future versions of the module catalog.
        mask |= current & ~63;
        if (mask == current) return OrganizationModulePolicy.Decode(current);
      }
      await Exec(c, t, "UPDATE organizations SET disabled_modules = @mask WHERE id = @org;",
        ct, ("@mask", mask), ("@org", organizationId));
      var result = OrganizationModulePolicy.Decode(mask);
      await Exec(c, t, """
        INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
        VALUES (@org, @actor, 'Organization.modules.update', 'organization', @target, @details);
        """, ct, ("@org", organizationId), ("@actor", actorId), ("@target", IdText(organizationId)),
        ("@details", JsonSerializer.Serialize(result)));
      return result;
    }, ct);

  // Feature endpoints still have to check the caller's organization permission.
  public async Task RequireOrganizationModuleEnabledAsync(ulong organizationId, int flag, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    if (await Number(c, null, """
      SELECT COUNT(*) FROM organizations
      WHERE id = @org AND status = 'active' AND (disabled_modules & @flag) = 0;
      """, ct, ("@org", organizationId), ("@flag", flag)) != 1)
      throw AdminError(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
  }
}
