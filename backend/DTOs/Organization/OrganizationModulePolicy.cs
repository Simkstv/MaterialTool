using Backend.Exceptions;

namespace Backend.DTOs.Organization;

// Keep these persisted flags stable. API keys match the frontend module catalog.
internal static class OrganizationModulePolicy
{
  public const int Actions = 1;
  public const int Cookbook = 2;
  public const int Material = 4;
  public const int MaterialGroups = 8;
  public const int Scanner = 16;
  public const int Damages = 32;
  private static readonly Dictionary<string, int> Flags = new(StringComparer.Ordinal)
  {
    ["actions"] = Actions,
    ["cookbook"] = Cookbook,
    ["material"] = Material,
    ["materialGroups"] = MaterialGroups,
    ["scanner"] = Scanner,
    ["damages"] = Damages,
  };

  public static Dictionary<string, bool> Decode(int disabledMask) =>
    Flags.ToDictionary(pair => pair.Key, pair => (disabledMask & pair.Value) == 0, StringComparer.Ordinal);

  public static int Encode(Dictionary<string, bool> settings)
  {
    // Reject partial requests and unknown keys rather than silently changing defaults.
    if (settings.Count != Flags.Count || settings.Keys.Any(key => !Flags.ContainsKey(key)))
      throw new AppException(400, "INVALID_MODULE_SETTINGS", "Bitte übermittle die Einstellungen aller verfügbaren Module.");
    var mask = 0;
    foreach (var (key, flag) in Flags)
      if (!settings[key]) mask |= flag;
    return mask;
  }
}
