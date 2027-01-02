using System.Globalization;
using System.Security.Claims;
using Backend.DTOs.User;
using Backend.Exceptions;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Backend.Services;

// Ausnahme für die Endpunkte, mit denen eine Freigabe angelegt, gelesen und beendet wird.
[AttributeUsage(AttributeTargets.Method)]
public sealed class AllowWithoutOrganizationAccessAttribute : Attribute;

// Gilt global für alle Aktionen mit [RequirePasswordConfirmation]. Zuerst bestätigen Admins den
// Sicherheitshinweis, auch vor den Endpunkten zur Freigabe. Danach gilt: Wer eine Plattformrolle, aber keine
// aktive Mitgliedschaft hat, braucht eine Freigabe, und jeder Zugriff steht vorher im Protokoll.
// Alle anderen laufen unverändert weiter zu den bestehenden Prüfungen.
// Die übrigen Aktionen einer Organisation prüfen den Zutritt selbst. Arbeitet die Person mit einer laufenden
// Freigabe, kommt hier der Eintrag dazu. Tool-Admins ohne Mitgliedschaft und Freigabe enden schon hier: Sonst
// käme eine Anfrage ohne Eintrag durch, wenn die Freigabe erst nach diesem Filter entsteht.
public sealed class OrganizationAccessFilter(OrganizationAccessRepository access, UserRepository users) : IAsyncActionFilter
{
  private const string OrganizationKey = "organizationId";
  private const string OrganizationRoute = "api/organizations/{" + OrganizationKey + "}";
  // Die technische Live-Verbindung ist kein Zugriff im Sinne des Protokolls.
  private const string EventsRoute = OrganizationRoute + "/events";
  // Das Logo zeigt auch die Organisationsliste; Tool-Admins dürfen es ohne Freigabe lesen.
  private const string LogoRoute = OrganizationRoute + "/logo";

  // Filter mit fester Bedeutung. Sie nennen das Ziel, wenn die Route selbst keine ID enthält.
  private static readonly (string Name, string Label)[] TargetFilters =
    [("materialId", "Material"), ("actionId", "Aktion"), ("actionKey", "Aktion")];

  public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
  {
    var metadata = context.ActionDescriptor.EndpointMetadata;
    if (metadata.Any(item => item is IAllowAnonymous)
      || !ulong.TryParse(context.HttpContext.User.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) || actor == 0)
    {
      await next();
      return;
    }

    if (metadata.Any(item => item is RequirePasswordConfirmationAttribute)
      && !metadata.Any(item => item is AllowWithoutPasswordConfirmationAttribute))
    {
      if (await users.AdminNoticeRequiredAsync(actor, context.HttpContext.RequestAborted))
        throw new AppException(403, "ADMIN_NOTICE_REQUIRED",
          "Bitte bestätige zuerst den Hinweis zu Datenschutz und Sicherheit und versuche es danach erneut.");
      if (!metadata.Any(item => item is AllowWithoutOrganizationAccessAttribute))
        await RequireAccessAsync(context, actor);
    }
    else await RecordTemporaryAccessAsync(context, actor);

    await next();
  }

  private async Task RecordTemporaryAccessAsync(ActionExecutingContext context, ulong actor)
  {
    var route = context.ActionDescriptor.AttributeRouteInfo?.Template ?? "";
    if (!route.StartsWith(OrganizationRoute, StringComparison.Ordinal) || route == EventsRoute
      || ReadId(Argument(context, OrganizationKey)) is not { } organization) return;
    var ct = context.HttpContext.RequestAborted;
    var (temporary, needsGrant) = await access.FindTemporaryAccessAsync(actor, organization, ct);
    if (temporary is { } grant)
      await access.RecordAccessAsync(actor, organization, grant,
        context.HttpContext.Request.Method, route, FindTarget(context, route) ?? FindFilterTarget(context), ct);
    else if (needsGrant && route != LogoRoute)
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine aktive Mitgliedschaft in dieser Organisation.");
  }

  private async Task RequireAccessAsync(ActionExecutingContext context, ulong actor)
  {
    var ct = context.HttpContext.RequestAborted;
    var route = context.ActionDescriptor.AttributeRouteInfo?.Template ?? "";

    // Erst alle genannten Organisationen prüfen, dann protokollieren.
    var granted = new List<(ulong Organization, ulong Grant)>();
    foreach (var organization in await FindOrganizationsAsync(context, actor, route, ct))
    {
      if (!await access.IsForeignPlatformAccessAsync(actor, organization, ct)) continue;
      var grant = await access.FindActiveGrantAsync(actor, organization, ct)
        ?? throw new AppException(403, OrganizationAccessPolicy.RequiredCode,
          "Für diese Organisation brauchst du eine Freigabe mit Begründung.");
      granted.Add((organization, grant));
    }

    // Schlägt das Protokoll fehl, läuft die Aktion nicht.
    foreach (var (organization, grant) in granted)
      await access.RecordAccessAsync(actor, organization, grant,
        context.HttpContext.Request.Method, route, FindTarget(context, route), ct);
  }

  // Maßgeblich sind die Werte, die die Aktion wirklich erhält. Zusätzlich zählt jede weitere
  // Nennung in Route oder Query, damit keine zweite Angabe an der Prüfung vorbeikommt.
  private async Task<HashSet<ulong>> FindOrganizationsAsync(
    ActionExecutingContext context, ulong actor, string route, CancellationToken ct)
  {
    var organizations = new HashSet<ulong>();
    void Add(object? value)
    {
      if (ReadId(value) is { } id) organizations.Add(id);
    }

    Add(Argument(context, OrganizationKey));
    Add(context.RouteData.Values[OrganizationKey]);
    foreach (var value in context.HttpContext.Request.Query[OrganizationKey]) Add(value);
    foreach (var request in context.ActionArguments.Values.OfType<CreateUserRequest>()) Add(request.OrganizationId);

    if (route.StartsWith("api/platform/account-requests/{requestId}", StringComparison.Ordinal)
      && ReadId(Argument(context, "requestId")) is { } requestId)
      Add(await access.FindAccountRequestOrganizationAsync(requestId, ct));
    if (route == "api/platform/audit-log/{id}" && ReadId(Argument(context, "id")) is { } auditId)
      Add(await access.FindAuditOrganizationAsync(auditId, ct));

    // Mit einer geänderten E-Mail ließe sich ein Konto über „Passwort vergessen“ übernehmen.
    // Deshalb zählt jede Organisation des Kontos, außer beim eigenen.
    if (HttpMethods.IsPut(context.HttpContext.Request.Method)
      && route is "api/platform/users/{id}" or "api/organizations/{organizationId}/users/{id}"
      && ReadId(Argument(context, "id")) is { } userId && userId != actor)
      organizations.UnionWith(await access.FindMembershipOrganizationsAsync(userId, ct));
    return organizations;
  }

  // Die letzte andere ID der Route ist die genaueste: bei roles/{roleId}/members/{memberId} das Mitglied.
  // Textschlüssel und Daten zählen nicht, dort bleibt die ID davor.
  private static string? FindTarget(ActionExecutingContext context, string route) =>
    route.Split('/')
      .Where(segment => segment.StartsWith('{') && segment != "{" + OrganizationKey + "}")
      .Select(segment => ReadId(Argument(context, segment.Trim('{', '}'))))
      .LastOrDefault(id => id is not null)?.ToString(CultureInfo.InvariantCulture);

  // Mit Bezeichnung, damit Material 5 und Aktion 5 verschiedene Ziele sind. Nur Zahlen, nie freier Text.
  private static string? FindFilterTarget(ActionExecutingContext context)
  {
    var targets = TargetFilters
      .Select(filter => (Id: ReadId(Argument(context, filter.Name)), filter.Label))
      .Where(filter => filter.Id is not null)
      .Select(filter => $"{filter.Id!.Value.ToString(CultureInfo.InvariantCulture)} ({filter.Label})").ToArray();
    return targets.Length == 0 ? null : string.Join(", ", targets);
  }

  private static object? Argument(ActionExecutingContext context, string name) =>
    context.ActionArguments.TryGetValue(name, out var value) ? value : null;

  // Text nehmen die Aktionen nur als reine Zahl an; die großzügigere Lesart schadet hier nicht.
  private static ulong? ReadId(object? value) => value switch
  {
    ulong id when id != 0 => id,
    uint id when id != 0 => id,
    string text when ulong.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var id) && id != 0 => id,
    _ => null,
  };
}
