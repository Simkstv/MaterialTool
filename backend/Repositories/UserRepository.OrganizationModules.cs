using Backend.DTOs.Organization;
using MySqlConnector;
using System.Text.Json;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private const int KnownModuleFlags = 63;
  private sealed record ModuleMasks(int Locked, int OrganizationDisabled);

  private static async Task<ModuleMasks> ReadModuleMasksAsync(
    MySqlConnection c, MySqlTransaction? t, ulong organizationId, CancellationToken ct)
  {
    await using var cmd = Cmd(c, t, """
      SELECT locked_modules, organization_disabled_modules FROM organizations
      WHERE id = @org AND status = 'active'
      """ + (t is null ? ";" : " FOR UPDATE;"), ("@org", organizationId));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct))
      throw AdminError(404, "ORGANIZATION_NOT_FOUND", "Die aktive Organisation wurde nicht gefunden.");
    return new(r.GetInt32(0), r.GetInt32(1));
  }

  // Platform view: true = released for the organization, false = locked.
  public async Task<Dictionary<string, bool>> GetReleasedModulesAsync(
    ulong actorId, ulong organizationId, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c, null, actorId, null, true, ct);
    return OrganizationModulePolicy.Decode((await ReadModuleMasksAsync(c, null, organizationId, ct)).Locked);
  }

  // Organization view: own choice plus the modules locked by the platform.
  public async Task<OrganizationModulesDto> GetOrganizationModulesAsync(
    ulong actorId, ulong organizationId, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await RequireScope(c, null, actorId, organizationId, true, ct);
    return ModulesDto(await ReadModuleMasksAsync(c, null, organizationId, ct));
  }

  public Task<ModuleUpdate<Dictionary<string, bool>>> UpdateReleasedModulesAsync(
    ulong actorId, ulong organizationId, Dictionary<string, bool> settings,
    Dictionary<string, bool> expected, CancellationToken ct) =>
    WriteAdmin(actorId, null, async (c, t) =>
    {
      var current = await ReadModuleMasksAsync(c, t, organizationId, ct);
      var locked = NextMask(current.Locked, settings, expected);
      if (locked != current.Locked)
        await SaveModuleMasksAsync(c, t, actorId, organizationId,
          current with { Locked = locked }, "Organization.modules.release", OrganizationModulePolicy.Decode(locked), ct);
      return new ModuleUpdate<Dictionary<string, bool>>(
        OrganizationModulePolicy.Decode(locked), locked | current.OrganizationDisabled);
    }, ct);

  public Task<ModuleUpdate<OrganizationModulesDto>> UpdateOrganizationModulesAsync(
    ulong actorId, ulong organizationId, Dictionary<string, bool> settings,
    Dictionary<string, bool> expected, CancellationToken ct) =>
    WriteAdmin(actorId, organizationId, async (c, t) =>
    {
      var current = await ReadModuleMasksAsync(c, t, organizationId, ct);
      var disabled = NextMask(current.OrganizationDisabled, settings, expected);
      // Locked modules stay off either way; reject the attempt instead of hiding it.
      if (((disabled ^ current.OrganizationDisabled) & current.Locked) != 0)
        throw AdminError(403, "MODULE_LOCKED", "Dieses Modul wurde von der Tool-Verwaltung gesperrt. Lade die Module neu.");
      var next = current with { OrganizationDisabled = disabled };
      if (next != current)
        await SaveModuleMasksAsync(c, t, actorId, organizationId,
          next, "Organization.modules.update", OrganizationModulePolicy.Decode(disabled), ct);
      return new ModuleUpdate<OrganizationModulesDto>(ModulesDto(next), next.Locked | next.OrganizationDisabled);
    }, ct);

  private static OrganizationModulesDto ModulesDto(ModuleMasks masks) => new(
    OrganizationModulePolicy.Decode(masks.OrganizationDisabled),
    OrganizationModulePolicy.Decode(~masks.Locked));

  private static int NextMask(int current, Dictionary<string, bool> settings, Dictionary<string, bool> expected)
  {
    var mask = OrganizationModulePolicy.Encode(settings);
    if ((current & KnownModuleFlags) != OrganizationModulePolicy.Encode(expected))
      throw AdminError(409, "ORGANIZATION_MODULES_CONFLICT", "Die Moduleinstellungen wurden zwischenzeitlich geändert. Lade sie erneut.");
    // Preserve flags introduced by future versions of the module catalog.
    return mask | (current & ~KnownModuleFlags);
  }

  private static async Task SaveModuleMasksAsync(MySqlConnection c, MySqlTransaction t, ulong actorId,
    ulong organizationId, ModuleMasks masks, string action, Dictionary<string, bool> details, CancellationToken ct)
  {
    await Exec(c, t, """
      UPDATE organizations SET locked_modules = @locked, organization_disabled_modules = @own,
        disabled_modules = @effective WHERE id = @org;
      """, ct, ("@locked", masks.Locked), ("@own", masks.OrganizationDisabled),
      ("@effective", masks.Locked | masks.OrganizationDisabled), ("@org", organizationId));
    await Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'organization', @target, @details);
      """, ct, ("@org", organizationId), ("@actor", actorId), ("@action", action),
      ("@target", IdText(organizationId)), ("@details", JsonSerializer.Serialize(details)));
  }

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
