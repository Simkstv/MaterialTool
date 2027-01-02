using Backend.Exceptions;

namespace Backend.Services;

// Regeln für den befristeten Zugriff von Tool-Admins auf fremde Organisationen.
public static class OrganizationAccessPolicy
{
  public const string RequiredCode = "ORGANIZATION_ACCESS_REQUIRED";
  public const string ReadAction = "OrganizationAccess.read";

  public static string NormalizeReason(string? reason)
  {
    var text = reason?.Trim() ?? "";
    if (text.Length is < 10 or > 500 || text.Any(char.IsControl))
      throw new AppException(400, "INVALID_ACCESS_REASON",
        "Bitte begründe den Zugriff mit 10 bis 500 Zeichen ohne Zeilenumbrüche und Steuerzeichen.");
    return text;
  }

  public static int RequireMinutes(int? minutes) => minutes is 30 or 60 or 240
    ? minutes.Value
    : throw new AppException(400, "INVALID_ACCESS_DURATION", "Wähle 30 Minuten, 1 Stunde oder 4 Stunden.");

  public static string AuditAction(string httpMethod, string route) => httpMethod.ToUpperInvariant() switch
  {
    "GET" or "HEAD" => ReadAction,
    "DELETE" => "OrganizationAccess.delete",
    // Merkt sich nur, was die Person selbst schon gesehen oder für sich ausgeblendet hat.
    "POST" when route is "api/organizations/{organizationId}/news/seen"
      or "api/organizations/{organizationId}/news/dismiss"
      or "api/organizations/{organizationId}/news/restore" => ReadAction,
    _ => "OrganizationAccess.change",
  };

  // Bereich für die Historie der Organisation, abgeleitet aus der Routenvorlage.
  // Die Bezeichnungen stehen im Frontend (auditLabels.ts).
  public static string Area(string route) => route switch
  {
    "api/platform/organizations/{organizationId}"
      or "api/platform/organizations/{organizationId}/status"
      or "api/platform/organizations/{organizationId}/logo"
      or "api/organizations/{organizationId}/details"
      or "api/organizations/{organizationId}/logo" => "organization",
    // Zuerst der Scanner mit seiner Liste offener Aktionen, dann die Aktionen:
    // Unter ihnen liegen auch Aufgaben, Material und Personen.
    _ when Has(route, "scanner") => "scanner",
    _ when Has(route, "actions") || Has(route, "tasks") => "actions",
    _ when Has(route, "cookbook") => "cookbook",
    _ when Has(route, "damages") => "damages",
    _ when Has(route, "materials") || Has(route, "material-groups") || Has(route, "material-presets") => "material",
    _ when Has(route, "news") => "news",
    _ when Has(route, "access-history") => "accessHistory",
    _ when Has(route, "audit-log") => "auditLog",
    _ when Has(route, "account-requests") => "requests",
    _ when Has(route, "locations") => "locations",
    _ when Has(route, "modules") => "modules",
    _ when Has(route, "roles") => "roles",
    _ when Has(route, "users") => "members",
    _ => "other",
  };

  private static bool Has(string route, string segment) => route.Split('/').Contains(segment);
}
