using System.Text.Json;
using Backend.Services;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace OrganizationAccessSmoke;

// Die Sperre der Verwaltungsendpunkte für Tool-Admins ohne aktive Mitgliedschaft.
internal static partial class Smoke
{
  private const string Required = "403 ORGANIZATION_ACCESS_REQUIRED";
  private const ulong Unknown = 999_999;

  // Jede gesperrte Route: {0} ist die Organisation. Unbekannte Ziele, damit auch mit Freigabe nichts passiert.
  private sealed record GuardedRoute(string Method, string Template, string Path, string? Target = null, object? Body = null);

  private static GuardedRoute[] GuardedRoutes(ulong accountRequest, ulong auditEntry, ulong account)
  {
    const string platform = "api/platform/organizations/{organizationId}";
    const string own = "api/organizations/{organizationId}";
    var details = new { name = "Neu", slug = "neu", expected = new { name = "Alt", slug = "alt" } };
    var logo = new { logoPngBase64 = "AAAA" };
    var modules = new { settings = new { }, expected = new { } };
    var noRoles = new { roleIds = Array.Empty<string>(), expectedRoleIds = Array.Empty<string>() };
    var person = new { firstName = "Neu", lastName = "Person", email = "neu@example.org", initialPassword = "kurz-aber-15-Zeichen" };
    return
    [
      new("GET", platform, "platform/organizations/{0}"),
      new("PUT", platform, "platform/organizations/{0}", null, details),
      new("PUT", platform + "/status", "platform/organizations/{0}/status", null, new { status = "active", expectedStatus = "archived" }),
      new("PUT", platform + "/logo", "platform/organizations/{0}/logo", null, logo),
      new("GET", platform + "/modules", "platform/organizations/{0}/modules"),
      new("PUT", platform + "/modules", "platform/organizations/{0}/modules", null, modules),
      new("PUT", own + "/details", "organizations/{0}/details", null, details),
      new("PUT", own + "/logo", "organizations/{0}/logo", null, logo),

      new("GET", own + "/users", "organizations/{0}/users?search=Geheim"),
      new("GET", own + "/users/{id}", "organizations/{0}/users/888888", "888888"),
      new("POST", own + "/users", "organizations/{0}/users", null, person),
      new("PUT", own + "/users/{id}", "organizations/{0}/users/888888", "888888",
        new { firstName = "Neu", lastName = "Person", email = "neu@example.org" }),
      new("PUT", own + "/users/{id}/roles", "organizations/{0}/users/888888/roles", "888888", noRoles),
      new("DELETE", own + "/users/{id}", "organizations/{0}/users/888888", "888888"),
      new("POST", "api/platform/users/{id}/organizations/{organizationId}", "platform/users/888888/organizations/{0}", "888888",
        new { isAdmin = false }),

      new("GET", own + "/roles", "organizations/{0}/roles"),
      new("POST", own + "/roles", "organizations/{0}/roles", null, new { name = "" }),
      new("PUT", own + "/roles/{roleId}", "organizations/{0}/roles/777777", "777777", new { name = "Neu", expectedName = "Alt" }),
      new("DELETE", own + "/roles/{roleId}", "organizations/{0}/roles/777777", "777777"),
      new("GET", own + "/roles/{roleId}/members", "organizations/{0}/roles/777777/members", "777777"),
      new("PUT", own + "/roles/{roleId}/members/{memberId}", "organizations/{0}/roles/777777/members/888888", "888888",
        new { assigned = true }),
      new("GET", own + "/roles/{roleId}/permissions", "organizations/{0}/roles/777777/permissions", "777777"),
      new("PUT", own + "/roles/{roleId}/permissions", "organizations/{0}/roles/777777/permissions", "777777",
        new { permissionKeys = Array.Empty<string>(), expectedPermissionKeys = Array.Empty<string>() }),

      new("GET", own + "/account-requests", "organizations/{0}/account-requests"),
      new("POST", own + "/account-requests/{requestId}/approve", "organizations/{0}/account-requests/666666/approve", "666666", new { }),
      new("POST", own + "/account-requests/{requestId}/reject", "organizations/{0}/account-requests/666666/reject", "666666", new { }),
      // Organisation aus der gespeicherten Anfrage.
      new("POST", "api/platform/account-requests/{requestId}/approve", $"platform/account-requests/{accountRequest}/approve",
        accountRequest.ToString(), new { name = "Neue Gruppe", slug = "neue-gruppe" }),
      new("POST", "api/platform/account-requests/{requestId}/reject", $"platform/account-requests/{accountRequest}/reject",
        accountRequest.ToString(), new { }),
      new("DELETE", "api/platform/account-requests/{requestId}", $"platform/account-requests/{accountRequest}", accountRequest.ToString()),

      new("GET", own + "/audit-log", "organizations/{0}/audit-log"),
      new("GET", own + "/audit-log/filters", "organizations/{0}/audit-log/filters"),
      new("GET", own + "/audit-log/{id}", "organizations/{0}/audit-log/555555", "555555"),
      new("GET", "api/platform/audit-log", "platform/audit-log?organizationId={0}&search=Geheim"),
      new("GET", "api/platform/audit-log/filters", "platform/audit-log/filters?organizationId={0}"),
      // Organisation aus dem gespeicherten Eintrag.
      new("GET", "api/platform/audit-log/{id}", $"platform/audit-log/{auditEntry}", auditEntry.ToString()),

      new("GET", own + "/access-history", "organizations/{0}/access-history"),
      new("GET", own + "/access-history/{grantId}/activities", "organizations/{0}/access-history/333333/activities", "333333"),

      new("GET", own + "/master-data/locations", "organizations/{0}/master-data/locations"),
      new("POST", own + "/master-data/locations", "organizations/{0}/master-data/locations", null, new { name = "Keller" }),
      new("PUT", own + "/master-data/locations/{id}", "organizations/{0}/master-data/locations/444444", "444444",
        new { name = "Keller", revision = 1 }),
      new("PUT", own + "/master-data/locations/{id}/state", "organizations/{0}/master-data/locations/444444/state", "444444",
        new { archived = true, revision = 1 }),
      // Organisationen aus den Mitgliedschaften des Kontos.
      new("PUT", "api/platform/users/{id}", $"platform/users/{account}", account.ToString(),
        new { firstName = "Neu", lastName = "Person", email = "filter-k-neu@example.org" }),
      // Organisation aus dem Request-Body.
      new("POST", "api/platform/users", "platform/users", null, new
      {
        organizationId = "{0}", firstName = "Neu", lastName = "Person", email = "neu@example.org", initialPassword = "kurz-aber-15-Zeichen",
      }),
    ];
  }

  // Bewusst ohne Freigabe (Plan, Aufgabe 3). Alles andere braucht einen Eintrag in GuardedRoutes.
  private static readonly string[] RoutesWithoutGrant =
  [
    "DELETE api/platform/organizations/{organizationId}/access-grant",
    "POST api/platform/organizations/{organizationId}/access-grant",
    "GET api/platform/access-grants", "GET api/platform/access-memberships",
    "GET api/platform/organizations", "POST api/platform/organizations",
    "GET api/platform/account-requests",
    "GET api/user-administration/organizations",
    "GET api/platform/users", "GET api/platform/users/{id}", "DELETE api/platform/users/{id}",
    "PATCH api/platform/users/{id}/status", "PATCH api/platform/users/{id}/platform-admin",
    "GET api/platform/content", "PUT api/platform/content/program-data", "PUT api/platform/content/legal/{key}",
    "GET api/platform/content/branding", "PUT api/platform/content/branding", "POST api/platform/content/branding/preview",
    "GET api/platform/settings", "PUT api/platform/settings",
  ];

  private static async Task CheckAccessFilterAsync()
  {
    await using var api = new TestApi(connectionString);

    // T ist Mitglied in „own“, nicht in „foreign“ und „other“.
    var adminId = await api.SeedUserAsync("filter-t@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("filter-a@example.org");
    var secondAdminId = await api.SeedUserAsync("filter-a2@example.org");
    var memberId = await api.SeedUserAsync("filter-m@example.org");
    var unassignedId = await api.SeedUserAsync("filter-u@example.org");
    var accountId = await api.SeedUserAsync("filter-k@example.org");
    var own = await api.SeedOrganizationAsync("filter-eigene");
    var foreign = await api.SeedOrganizationAsync("filter-fremde");
    var other = await api.SeedOrganizationAsync("filter-dritte");
    var expiring = await api.SeedOrganizationAsync("filter-ablauf");
    await api.SeedMembershipAsync(own, adminId);
    await api.SeedMembershipAsync(foreign, organizationAdminId, organizationAdmin: true);
    await api.SeedMembershipAsync(foreign, secondAdminId, organizationAdmin: true);
    await api.SeedMembershipAsync(foreign, memberId);
    await api.SeedMembershipAsync(foreign, accountId);
    Equal("2", await ScalarAsync($"""
      SELECT COUNT(*) FROM organization_member_roles mr JOIN roles r ON r.id = mr.role_id
      WHERE mr.organization_id = {foreign} AND r.role_key = 'OrganizationAdmin'
      """), "zwei Administratoren in einer Organisation");
    await ExecuteAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({foreign}, 'Mitglied', 'Mitglied')");

    Task<ulong> SeedRequest(ulong? organization) => InsertAsync($"""
      INSERT INTO account_requests (organization_id, requested_organization_name, firstname, lastname, email, password_hash, status)
      VALUES ({organization?.ToString() ?? "NULL"}, 'Neue Gruppe', 'Anna', 'Muster', 'filter-anfrage@example.org', 'x', 'pending')
      """);
    Task<ulong> SeedAudit(string organization) => InsertAsync(
      $"INSERT INTO audit_logs (organization_id, action) VALUES ({organization}, 'Organization.create')");
    var accountRequest = await SeedRequest(foreign);
    var globalRequest = await SeedRequest(null);
    var auditEntry = await SeedAudit(foreign.ToString());
    var globalEntry = await SeedAudit("NULL");

    // Die Schemaprüfungen hinterlassen eigene Einträge.
    var start = await ScalarAsync("SELECT MAX(id) FROM audit_logs");
    var admin = await api.SignInAsync("filter-t@example.org");
    var routes = GuardedRoutes(accountRequest, auditEntry, accountId);
    CheckRouteCoverage(api, routes);

    static object? BodyFor(object? body, ulong organization) => body is null
      ? null
      : JsonSerializer.Deserialize<JsonElement>(JsonSerializer.Serialize(body).Replace("{0}", organization.ToString()));
    Task<ApiResponse> Send(ApiSession session, GuardedRoute route, ulong organization) => session.SendAsync(
      new HttpMethod(route.Method), "/api/" + string.Format(route.Path, organization), BodyFor(route.Body, organization));
    async Task Answers(string expected, Task<ApiResponse> request, string name)
    {
      var response = await request;
      Equal(expected, response.ErrorCode is null ? response.Status.ToString() : $"{response.Status} {response.ErrorCode}", name);
    }
    string AccessCount() =>
      $"SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = {adminId} AND action REGEXP 'OrganizationAccess.(read|change|delete)'";
    string Details(ulong organization) => $"/api/platform/organizations/{organization}";
    Task Insert(ulong organization, string expires, string ended = "NULL") => ExecuteAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at, ended_at)
      VALUES ({organization}, {adminId}, '{ValidReason}', UTC_TIMESTAMP(6) - INTERVAL 30 MINUTE, {expires}, {ended})
      """);

    // Ohne Freigabe, auch nicht mit einer abgelaufenen, einer beendeten oder einer für eine andere Organisation.
    foreach (var route in routes)
      await Answers(Required, Send(admin, route, foreign), $"ohne Freigabe: {route.Method} {route.Template}");
    await Insert(foreign, "UTC_TIMESTAMP(6) - INTERVAL 1 SECOND");
    await Answers(Required, admin.GetAsync(Details(foreign)), "abgelaufene Freigabe");
    await Insert(foreign, "UTC_TIMESTAMP(6) + INTERVAL 10 MINUTE", "UTC_TIMESTAMP(6)");
    await Answers(Required, admin.GetAsync(Details(foreign)), "beendete Freigabe");

    // Die Organisation lässt sich nicht an der Prüfung vorbei benennen.
    foreach (var path in new[]
    {
      $"organizations/{own}/users?organizationId={foreign}", $"platform/organizations/{own}?ORGANIZATIONID={foreign}",
      $"platform/audit-log?organizationId={own}&organizationId={foreign}", $"platform/audit-log?organizationId={foreign}&organizationId={own}",
      $"platform/audit-log?organizationId=&organizationId={foreign}", $"platform/audit-log?OrganizationID={foreign}",
      $"platform/audit-log?organization%49d={foreign}", $"platform/audit-log?organizationId=000{foreign}",
      $"platform/audit-log?organizationId=%20{foreign}%20", $"platform/audit-log?organizationId=%2B{foreign}",
      $"platform/audit-log?organizationId=0x{foreign:x}", $"platform/audit-log?organizationId=%23{foreign:x}",
      $"platform/organizations/000{foreign}", $"platform/organizations/%20{foreign}", $"PLATFORM/Organizations/{foreign}/",
      $"platform/audit-log/{auditEntry}?organizationId={own}", $"platform/audit-log/0{auditEntry}",
    })
      await Answers(Required, admin.GetAsync("/api/" + path), $"Umgehung: {path}");
    foreach (var (path, organization) in new[]
    {
      ($"organizations/{own}/users", $"\"organizationId\":{foreign}"),
      ("platform/users", $"\"ORGANIZATIONID\":\"{foreign}\""),
      ("platform/users", $"\"organizationId\":{own},\"organizationId\":{foreign}"),
    })
      await Answers(Required, admin.PostAsync("/api/" + path, JsonSerializer.Deserialize<JsonElement>(
        "{\"firstName\":\"Neu\",\"lastName\":\"Person\",\"email\":\"neu@example.org\",\"initialPassword\":\"kurz-aber-15-Zeichen\"," + organization + "}")),
        $"Umgehung im Body: {path} {organization}");

    await ExecuteAsync($"INSERT INTO organization_members (organization_id, user_id, status) VALUES ({other}, {adminId}, 'invited')");
    await Answers(Required, admin.GetAsync(Details(other)), "nur eingeladen");
    await ExecuteAsync($"UPDATE organization_members SET status = 'suspended' WHERE organization_id = {other} AND user_id = {adminId}");
    await Answers(Required, admin.GetAsync(Details(other)), "gesperrte Mitgliedschaft");
    Equal("0", await ScalarAsync(AccessCount()), "abgelehnte Zugriffe stehen nicht als Zugriff im Protokoll");

    // Was keine fremde Organisation nennt, läuft unverändert weiter.
    await Answers("200", admin.GetAsync(Details(own)), "eigene Organisation");
    await Answers("200", admin.GetAsync($"/api/organizations/{own}/users"), "Mitglieder der eigenen Organisation");
    await Answers("404 ORGANIZATION_NOT_FOUND", admin.GetAsync(Details(Unknown)), "unbekannte Organisation");
    await Answers("403 ACCESS_DENIED", admin.GetAsync($"/api/organizations/{Unknown}/users"), "Mitglieder einer unbekannten Organisation");
    foreach (var path in new[]
    {
      "platform/organizations", "platform/users", $"platform/users/{memberId}", "platform/account-requests", "platform/audit-log",
      "platform/audit-log/filters", $"platform/audit-log/{globalEntry}", "user-administration/organizations",
    })
      await Answers("200", admin.GetAsync("/api/" + path), $"ohne Freigabe erlaubt: {path}");
    await Answers("404 AUDIT_NOT_FOUND", admin.GetAsync($"/api/platform/audit-log/{Unknown}"), "unbekannter Protokolleintrag");
    await Answers("200", admin.PostAsync($"/api/platform/account-requests/{globalRequest}/reject", new { }), "Anfrage für eine neue Organisation");
    await Answers("201", admin.PostAsync("/api/platform/organizations", new { name = "Filter neu", slug = "filter-neu" }), "Organisation anlegen");

    // Wer keine Plattformrolle hat, trifft nur auf die bisherigen Prüfungen.
    var organizationAdmin = await api.SignInAsync("filter-a@example.org");
    await Answers("200", organizationAdmin.GetAsync($"/api/organizations/{foreign}/users"), "Organisations-Admin");
    await Answers("403 ACCESS_DENIED", organizationAdmin.GetAsync($"/api/organizations/{other}/users"), "Organisations-Admin woanders");
    await Answers("403 ACCESS_DENIED", organizationAdmin.GetAsync(Details(foreign)), "Organisations-Admin auf der Plattformseite");
    var member = await api.SignInAsync("filter-m@example.org");
    await Answers("403 ACCESS_DENIED", member.GetAsync($"/api/organizations/{foreign}/users"), "Mitglied");

    await CheckOtherPlatformRoleAsync(api, unassignedId, foreign);

    Equal("0", await ScalarAsync(
      $"SELECT COUNT(*) FROM audit_logs WHERE id > {start} AND action LIKE 'OrganizationAccess.%'"),
      "ohne fremden Zugriff kein Zugriffseintrag");

    var grant = (await admin.PostAsync(GrantRoute(foreign), new { reason = ValidReason, minutes = 60 })).Text("id");

    // Mit Freigabe: genau ein Eintrag je Anfrage, mit genau den vereinbarten Angaben.
    foreach (var route in routes)
    {
      var name = $"mit Freigabe: {route.Method} {route.Template}";
      var last = await ScalarAsync("SELECT MAX(id) FROM audit_logs");
      var response = await Send(admin, route, foreign);
      Equal(false, response.ErrorCode == "ORGANIZATION_ACCESS_REQUIRED" || response.Status >= 500, $"{name} ({response.Status})");
      var kind = route.Method switch { "GET" => "read", "DELETE" => "delete", _ => "change" };
      var details = $$"""{"grantId":"{{grant}}","method":"{{route.Method}}","route":"{{route.Template}}"}""";
      Equal($"1|OrganizationAccess.{kind}|{foreign}|{route.Target ?? "-"}|{details}", await ScalarAsync($"""
        SELECT CONCAT_WS('|', COUNT(*), MAX(action), MAX(organization_id), COALESCE(MAX(target_id), '-'), MAX(details))
        FROM audit_logs WHERE id > {last} AND actor_user_id = {adminId} AND action LIKE 'OrganizationAccess.%'
        """), name);
    }

    foreach (var path in new[]
    {
      $"platform/organizations/{foreign}", $"platform/organizations/{foreign}/modules", $"organizations/{foreign}/users",
      $"organizations/{foreign}/users/{memberId}", $"organizations/{foreign}/roles", $"organizations/{foreign}/account-requests",
      $"platform/audit-log?organizationId={foreign}", $"platform/audit-log/filters?organizationId={foreign}", $"platform/audit-log/{auditEntry}",
    })
    {
      await Answers("200", admin.GetAsync("/api/" + path), $"mit Freigabe: {path}");
    }
    await Answers("200", admin.PostAsync($"/api/platform/users/{unassignedId}/organizations/{foreign}", new { isAdmin = false }),
      "bestehendes Konto mit Freigabe zuordnen");
    await Answers(Required, admin.GetAsync(Details(other)), "Freigabe gilt nicht für eine dritte Organisation");
    await Answers(Required, admin.GetAsync($"/api/organizations/{foreign}/users?organizationId={other}"), "zweite Organisation ohne Freigabe");

    // Die Freigabe läuft ab, während die Seite offen ist. Die Zeit vergeht neben den nächsten Prüfungen.
    await Insert(expiring, "UTC_TIMESTAMP(6) + INTERVAL 6 SECOND");
    await Answers("200", admin.GetAsync(Details(expiring)), "kurz vor dem Ablauf");

    await CheckSelfAssignmentAsync(admin, adminId, own, foreign, other);
    await CheckAccountChangesAsync(api, admin, adminId, own);
    await CheckFailingAccessLogAsync(admin, foreign);

    Equal(204, (await admin.DeleteAsync(GrantRoute(foreign))).Status, "Freigabe beenden");
    await Answers(Required, admin.GetAsync(Details(foreign)), "sofort nach dem Beenden");
    while (await ScalarAsync($"SELECT MAX(expires_at) > UTC_TIMESTAMP(6) FROM organization_access_grants WHERE organization_id = {expiring}") == "1")
      await Task.Delay(100);
    await Answers(Required, admin.GetAsync(Details(expiring)), "nach dem Ablauf");

    // Aktive Mitgliedschaft: kein fremder Zugriff mehr, also auch kein Eintrag.
    await ExecuteAsync($"UPDATE organization_members SET status = 'active' WHERE organization_id = {other} AND user_id = {adminId}");
    var before = await ScalarAsync(AccessCount());
    await Answers("200", admin.GetAsync(Details(other)), "aktive Mitgliedschaft");
    Equal(before, await ScalarAsync(AccessCount()), "aktive Mitgliedschaft ohne Zugriffseintrag");
  }

  // Jeder Endpunkt mit Passwortbestätigung ist entweder geprüft oder bewusst ausgenommen.
  private static void CheckRouteCoverage(TestApi api, GuardedRoute[] routes)
  {
    var actual = api.Services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
      .Where(action => action.EndpointMetadata.OfType<RequirePasswordConfirmationAttribute>().Any()
        && !action.EndpointMetadata.Any(item => item is Microsoft.AspNetCore.Authorization.IAllowAnonymous
          or AllowWithoutPasswordConfirmationAttribute))
      .Select(action => action.EndpointMetadata.OfType<Microsoft.AspNetCore.Routing.HttpMethodMetadata>().Single().HttpMethods.Single()
        + " " + action.AttributeRouteInfo!.Template)
      .Order(StringComparer.Ordinal).ToArray();
    var expected = routes.Select(route => $"{route.Method} {route.Template}").Concat(RoutesWithoutGrant)
      .Order(StringComparer.Ordinal).ToArray();
    Equal("", string.Join(", ", actual.Except(expected)), "Endpunkte ohne Prüfung");
    Equal("", string.Join(", ", expected.Except(actual)), "geprüfte Endpunkte, die es nicht gibt");
    Equal("", string.Join(", ", actual.Except(RoutesWithoutGrant).Where(route => OrganizationAccessPolicy.Area(route[(route.IndexOf(' ') + 1)..]) == "other")),
      "Endpunkte ohne Bereich in der Historie");
  }

  // Andere Plattformrollen bekommen keine Freigabe und bleiben deshalb ganz draußen.
  private static async Task CheckOtherPlatformRoleAsync(TestApi api, ulong userId, ulong foreign)
  {
    var role = await InsertAsync("INSERT INTO platform_roles (role_key, name, is_system) VALUES ('Auditor', 'Prüfung', 0)");
    await ExecuteAsync($"""
      INSERT INTO platform_role_permissions (role_id, permission_id, scope)
      SELECT {role}, id, 'Platform' FROM permissions WHERE permission_key = 'Platform.auditLog.view'
      """);
    await ExecuteAsync($"INSERT INTO user_platform_roles (user_id, role_id) VALUES ({userId}, {role})");
    var auditor = await api.SignInAsync("filter-u@example.org");
    Equal(200, (await auditor.GetAsync("/api/platform/audit-log")).Status, "andere Plattformrolle: globales Protokoll");
    Equal("ORGANIZATION_ACCESS_REQUIRED", (await auditor.GetAsync($"/api/platform/audit-log?organizationId={foreign}")).ErrorCode,
      "andere Plattformrolle: fremde Organisation");
    await ExecuteAsync($"DELETE FROM user_platform_roles WHERE user_id = {userId}");
  }

  // „foreign“ mit Freigabe, „other“ ohne Freigabe und nur mit gesperrter Mitgliedschaft.
  private static async Task CheckSelfAssignmentAsync(ApiSession admin, ulong adminId, ulong own, ulong foreign, ulong other)
  {
    async Task Assign(ulong organization, bool isAdmin, string expected, string name)
    {
      var response = await admin.PostAsync($"/api/platform/users/{adminId}/organizations/{organization}", new { isAdmin });
      Equal(expected, $"{response.Status} {response.ErrorCode}", name);
    }

    foreach (var isAdmin in new[] { false, true })
    {
      await Assign(foreign, isAdmin, "409 SELF_ASSIGNMENT_BLOCKED", "Selbsteintragung mit Freigabe");
      await Assign(other, isAdmin, Required, "Selbsteintragung ohne Freigabe");
    }
    await Assign(own, false, "409 USER_CONFLICT", "schon Mitglied");
    await Assign(Unknown, false, "409 USER_CONFLICT", "Selbsteintragung in eine unbekannte Organisation");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM organization_members WHERE organization_id = {foreign} AND user_id = {adminId}"),
      "keine Mitgliedschaft durch Selbsteintragung");

    // Gesperrte Mitgliedschaft: auch mit Freigabe kein Weg zurück über sich selbst.
    await admin.PostAsync(GrantRoute(other), new { reason = ValidReason, minutes = 30 });
    await Assign(other, true, "409 SELF_ASSIGNMENT_BLOCKED", "Selbsteintragung trotz gesperrter Mitgliedschaft");
    await admin.DeleteAsync(GrantRoute(other));
  }

  // Name und E-Mail eines Kontos: Sonst ließe sich ein fremdes Konto über „Passwort vergessen“ übernehmen.
  private static async Task CheckAccountChangesAsync(TestApi api, ApiSession admin, ulong adminId, ulong own)
  {
    var first = await api.SeedOrganizationAsync("filter-konto-1");
    var second = await api.SeedOrganizationAsync("filter-konto-2");
    var archived = await api.SeedOrganizationAsync("filter-konto-3", "archived");
    async Task<ulong> Account(string name, params (ulong Organization, string Status)[] memberships)
    {
      var id = await api.SeedUserAsync($"konto-{name}@example.org");
      foreach (var (organization, status) in memberships)
        await api.SeedMembershipAsync(organization, id, status, organizationAdmin: organization == first);
      return id;
    }
    async Task Change(ulong id, string expected, string name, ulong? organization = null)
    {
      var path = organization is null ? $"/api/platform/users/{id}" : $"/api/organizations/{organization}/users/{id}";
      var before = await ScalarAsync($"SELECT CONCAT(firstname, ' ', email) FROM users WHERE id = {id}");
      var after = $"Neu konto-{Guid.NewGuid():N}@example.org";
      var response = await admin.SendAsync(HttpMethod.Put, path, new { firstName = "Neu", lastName = "Person", email = after[4..] });
      Equal(expected, response.ErrorCode is null ? response.Status.ToString() : $"{response.Status} {response.ErrorCode}", name);
      Equal(expected == "200" ? after : before, await ScalarAsync($"SELECT CONCAT(firstname, ' ', email) FROM users WHERE id = {id}"),
        $"{name}: Konto in der Datenbank");
    }
    Task<string> Entries(ulong id) => ScalarAsync($"""
      SELECT COALESCE(GROUP_CONCAT(CONCAT(organization_id, ' ', action) ORDER BY organization_id), '') FROM audit_logs
      WHERE actor_user_id = {adminId} AND target_id = '{id}' AND action LIKE 'OrganizationAccess.%'
      """);

    var foreignAdmin = await Account("admin", (first, "active"));
    var both = await Account("beide", (first, "active"), (second, "active"));
    var shared = await Account("geteilt", (own, "active"), (second, "active"));
    var invited = await Account("eingeladen", (second, "invited"));
    var suspended = await Account("gesperrt", (second, "suspended"));
    var inArchived = await Account("archiviert", (archived, "active"));
    var ownMember = await Account("eigen", (own, "active"));
    var free = await Account("frei");

    // Die Oberfläche fragt für jede dieser Organisationen nach einer Freigabe. Nur plattformweit sichtbar.
    static string Members(System.Text.Json.JsonElement user) => string.Join(",", user.GetProperty("memberOrganizations")
      .EnumerateArray().Select(item => $"{item.GetProperty("id").GetString()} {item.GetProperty("name").GetString()}"));
    async Task<string> Name(ulong organization) =>
      $"{organization} {await ScalarAsync($"SELECT name FROM organizations WHERE id = {organization}")}";
    foreach (var (id, organizations) in new (ulong, ulong[])[]
      { (both, [first, second]), (invited, [second]), (suspended, [second]), (inArchived, [archived]), (free, []) })
      Equal(string.Join(",", await Task.WhenAll(organizations.Select(Name))),
        Members((await admin.GetAsync($"/api/platform/users/{id}")).Body), $"Organisationen des Kontos {id}");
    Equal(string.Join(",", await Name(first), await Name(second)),
      Members((await admin.GetAsync("/api/platform/users?search=konto-beide")).Body.GetProperty("items")[0]), "Organisationen in der Liste");
    Equal("", Members((await admin.GetAsync($"/api/organizations/{own}/users/{shared}")).Body), "in der Organisation keine fremden");

    await Change(foreignAdmin, Required, "fremder Organisations-Admin ohne Freigabe");
    await Change(invited, Required, "fremd eingeladenes Konto");
    await Change(suspended, Required, "fremd gesperrte Mitgliedschaft");
    await Change(inArchived, Required, "Konto einer archivierten Organisation");
    await Change(shared, Required, "geteiltes Konto global");
    await Change(shared, Required, "geteiltes Konto über die eigene Organisation", own);
    await Change(free, "200", "Konto ohne Mitgliedschaft");
    await Change(ownMember, "200", "Konto nur in der eigenen Organisation");
    await Change(ownMember, "200", "Konto nur in der eigenen Organisation, dort geändert", own);

    await admin.PostAsync(GrantRoute(first), new { reason = ValidReason, minutes = 30 });
    await Change(foreignAdmin, "200", "fremder Organisations-Admin mit Freigabe");
    Equal($"{first} OrganizationAccess.change", await Entries(foreignAdmin), "Eintrag in der fremden Organisation");
    await Change(both, Required, "zwei fremde Organisationen, eine Freigabe");
    Equal("", await Entries(both), "abgelehnte Änderung ohne Eintrag");
    await admin.PostAsync(GrantRoute(second), new { reason = ValidReason, minutes = 30 });
    await Change(both, "200", "zwei fremde Organisationen, zwei Freigaben");
    Equal($"{first} OrganizationAccess.change,{second} OrganizationAccess.change", await Entries(both), "Eintrag je Organisation");
    await Change(shared, "200", "geteiltes Konto mit Freigabe über die eigene Organisation", own);
    Equal($"{second} OrganizationAccess.change", await Entries(shared), "Eintrag nur in der fremden Organisation");
    await admin.DeleteAsync(GrantRoute(first));
    await admin.DeleteAsync(GrantRoute(second));

    // Das eigene Konto bleibt frei, auch mit gesperrter Mitgliedschaft woanders. Gleiche E-Mail, damit die Sitzung gilt.
    Equal("1", await ScalarAsync($"SELECT COUNT(*) FROM organization_members WHERE user_id = {adminId} AND status = 'suspended'"),
      "eigenes Konto hat eine fremde Mitgliedschaft");
    Equal(200, (await admin.SendAsync(HttpMethod.Put, $"/api/platform/users/{adminId}",
      new { firstName = "Selbst", lastName = "Person", email = "filter-t@example.org" })).Status, "eigenes Konto");

    Equal(200, (await admin.GetAsync($"/api/platform/users/{foreignAdmin}")).Status, "Kontodetails ohne Freigabe");
    Equal(200, (await admin.SendAsync(HttpMethod.Patch, $"/api/platform/users/{foreignAdmin}/status", new { isActive = false })).Status,
      "Sperren ohne Freigabe");
    Equal(200, (await admin.SendAsync(HttpMethod.Patch, $"/api/platform/users/{foreignAdmin}/status", new { isActive = true })).Status,
      "Entsperren ohne Freigabe");
    Equal(204, (await admin.DeleteAsync($"/api/platform/users/{foreignAdmin}")).Status, "Löschen ohne Freigabe");
  }

  // Ohne Protokolleintrag keine Ausführung.
  private static async Task CheckFailingAccessLogAsync(ApiSession admin, ulong foreign)
  {
    var path = $"/api/platform/organizations/{foreign}/modules";
    var current = (await admin.GetAsync(path)).Body;
    var changed = current.EnumerateObject().ToDictionary(item => item.Name, item => item.Name != "scanner" && item.Value.GetBoolean());
    Task<ApiResponse> Change() => admin.SendAsync(HttpMethod.Put, path, new { settings = changed, expected = current });
    string Mask() => $"SELECT disabled_modules FROM organizations WHERE id = {foreign}";
    var before = await ScalarAsync(Mask());

    await ExecuteAsync($"""
      CREATE TRIGGER trg_smoke_access_log BEFORE INSERT ON audit_logs FOR EACH ROW
      BEGIN
        IF NEW.action = 'OrganizationAccess.change' THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '{TestApi.ExpectedError}';
        END IF;
      END
      """);
    try
    {
      Equal(500, (await Change()).Status, "Zugriffsprotokoll schlägt fehl");
      Equal(before, await ScalarAsync(Mask()), "Änderung ohne Protokolleintrag nicht ausgeführt");
    }
    finally
    {
      await ExecuteAsync("DROP TRIGGER trg_smoke_access_log");
    }
    Equal(200, (await Change()).Status, "dieselbe Änderung mit Protokolleintrag");
    Equal(false, before == await ScalarAsync(Mask()), "Änderung mit Protokolleintrag ausgeführt");
  }
}
