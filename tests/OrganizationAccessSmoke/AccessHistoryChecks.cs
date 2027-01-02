using System.Globalization;
using System.Text.Json;
using Backend.Data;
using Backend.Repositories;
using Backend.Services;
using Microsoft.Extensions.Configuration;
using MySqlConnector;

namespace OrganizationAccessSmoke;

// Historie und Neuigkeiten für Organisations-Admins, Protokollansichten und Aufbewahrung.
internal static partial class Smoke
{
  private const string Denied = "403 ACCESS_DENIED";
  private const string AccessLink = "/admin?tab=zugriffe";

  private static string Outcome(ApiResponse response) =>
    response.ErrorCode is null ? response.Status.ToString(CultureInfo.InvariantCulture) : $"{response.Status} {response.ErrorCode}";

  private static JsonElement[] Items(ApiResponse response) =>
    response.Body.ValueKind == JsonValueKind.Object && response.Body.TryGetProperty("items", out var items)
      ? items.EnumerateArray().ToArray() : [];

  private static string Field(JsonElement item, string name) =>
    item.ValueKind == JsonValueKind.Object && item.TryGetProperty(name, out var value) ? value.ToString() : "fehlt";

  private static Task<ulong> SeedGrantAsync(ulong organization, ulong user, string age, string reason = ValidReason, string ended = "NULL") =>
    InsertAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at, ended_at)
      VALUES ({organization}, {user}, '{reason}', UTC_TIMESTAMP(6) - INTERVAL {age},
        UTC_TIMESTAMP(6) - INTERVAL {age} + INTERVAL 30 MINUTE, {ended})
      """);

  private static async Task CheckAccessHistoryAsync()
  {
    CheckAccessAreas();
    await using var api = new TestApi(connectionString);

    // T ist Tool-Admin, A Organisations-Admin in Org 1 und einfaches Mitglied in Org 2, V darf nur das Protokoll sehen.
    // T2 ist Tool-Admin und zugleich Organisations-Admin in Org 1.
    var adminId = await api.SeedUserAsync("historie-t@example.org", platformAdmin: true);
    var insiderId = await api.SeedUserAsync("historie-t2@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("historie-a@example.org");
    var memberId = await api.SeedUserAsync("historie-m@example.org");
    var viewerId = await api.SeedUserAsync("historie-v@example.org");
    var suspendedId = await api.SeedUserAsync("historie-s@example.org");
    await ExecuteAsync($"UPDATE users SET firstname = 'Tina', lastname = 'Tool' WHERE id = {adminId}");
    var first = await api.SeedOrganizationAsync("historie-eins");
    var second = await api.SeedOrganizationAsync("historie-zwei");
    await api.SeedMembershipAsync(first, organizationAdminId, organizationAdmin: true);
    await api.SeedMembershipAsync(first, insiderId, organizationAdmin: true);
    await api.SeedMembershipAsync(first, suspendedId, "suspended", organizationAdmin: true);
    await api.SeedMembershipAsync(first, memberId);
    await api.SeedMembershipAsync(first, viewerId);
    await api.SeedMembershipAsync(second, organizationAdminId);
    await api.SeedMembershipAsync(second, memberId, organizationAdmin: true);
    var viewerRole = await InsertAsync(
      $"INSERT INTO roles (organization_id, role_key, name) VALUES ({first}, 'HistorieProtokoll', 'Protokoll')");
    await ExecuteAsync($"INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r JOIN permissions p ON p.permission_key = 'AuditLog.view' WHERE r.organization_id = {first}");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({first}, {viewerId}, {viewerRole})");

    static string History(ulong organization) => $"/api/organizations/{organization}/access-history";
    static string Activities(ulong organization, string grant) => $"{History(organization)}/{grant}/activities";

    var admin = await api.SignInAsync("historie-t@example.org");
    var organizationAdmin = await api.SignInAsync("historie-a@example.org");
    var member = await api.SignInAsync("historie-m@example.org");
    var viewer = await api.SignInAsync("historie-v@example.org");

    var empty = await organizationAdmin.GetAsync(History(first));
    Equal("200 0 ", $"{empty.Status} {Items(empty).Length} {empty.Text("nextCursor")}", "leere Historie");

    var expired = await SeedGrantAsync(first, adminId, "3 DAY", "Abgelaufener Zugriff");
    var ended = (await admin.PostAsync(GrantRoute(first), new { reason = "Beendeter Zugriff", minutes = 30 })).Text("id")!;
    await admin.DeleteAsync(GrantRoute(first));
    var running = (await admin.PostAsync(GrantRoute(first), new { reason = "Laufender <b>Zugriff</b>", minutes = 60 })).Text("id")!;
    var elsewhere = (await admin.PostAsync(GrantRoute(second), new { reason = ValidReason, minutes = 30 })).Text("id")!;

    // Lesen, ein abgelehnter Löschversuch und ein Zugriff woanders.
    Equal("200", Outcome(await admin.GetAsync($"/api/platform/organizations/{first}/modules")), "T liest Module");
    Equal(false, (await admin.DeleteAsync($"/api/organizations/{first}/users/888888")).Status < 400, "T löscht ein unbekanntes Mitglied");
    await admin.GetAsync($"/api/organizations/{second}/users");

    // Nur die Rolle in genau dieser Organisation zählt.
    foreach (var (session, organization, name) in new[]
    {
      (member, first, "Mitglied"), (viewer, first, "Protokollrecht"), (organizationAdmin, second, "Admin einer anderen Organisation"),
      (admin, first, "Tool-Admin mit Freigabe"), (await api.SignInAsync("historie-s@example.org"), first, "gesperrter Organisations-Admin"),
      (organizationAdmin, Unknown, "unbekannte Organisation"),
    })
    {
      Equal(Denied, Outcome(await session.GetAsync(History(organization))), $"Historie: {name}");
      Equal(Denied, Outcome(await session.GetAsync(Activities(organization, running))), $"Aktivitäten: {name}");
    }

    var history = await organizationAdmin.GetAsync(History(first));
    Equal($"{running},{ended},{expired}", string.Join(',', Items(history).Select(item => Field(item, "id"))), "Historie, neueste zuerst");
    Equal("Tina Tool|Laufender <b>Zugriff</b>", string.Join('|', Items(history).Take(1).Select(item => $"{Field(item, "personName")}|{Field(item, "reason")}")), "Person und Grund");
    // T ruft oben selbst Historie und Aktivitäten auf: zwei weitere, abgelehnte Lesezugriffe.
    Equal("4,0,0", string.Join(',', Items(history).Select(item => Field(item, "activityCount"))), "Anzahl der Aktivitäten");
    Equal("False,True,False", string.Join(',', Items(history).Select(item => Field(item, "endedAt").EndsWith('Z'))), "nur vorzeitig beendete mit Ende");
    Equal(true, Items(history).All(item => Field(item, "createdAt").EndsWith('Z') && Field(item, "expiresAt").EndsWith('Z')), "Zeitpunkte mit Z");

    var activities = await organizationAdmin.GetAsync(Activities(first, running));
    Equal("read accessHistory " + running + "|read accessHistory |delete members 888888|read modules ", string.Join('|', Items(activities)
      .Select(item => $"{Field(item, "kind")} {Field(item, "area")} {Field(item, "targetId")}")), "Aktivitäten, neueste zuerst");
    Equal(true, Items(activities).All(item => Math.Abs((DateTimeOffset.Parse(Field(item, "createdAt"), CultureInfo.InvariantCulture)
      - DateTimeOffset.UtcNow).TotalMinutes) < 5 && Field(item, "createdAt").EndsWith('Z')), "Aktivitäten in UTC");
    Equal("200 0", $"{Outcome(await organizationAdmin.GetAsync(Activities(first, ended)))} {Items(await organizationAdmin.GetAsync(Activities(first, ended))).Length}", "Freigabe ohne Aktivität");
    foreach (var grant in new[] { elsewhere, "999999" })
      Equal("404 ACCESS_GRANT_NOT_FOUND", Outcome(await organizationAdmin.GetAsync(Activities(first, grant))), $"fremde Freigabe {grant}");

    await CheckAccessAuditViewsAsync(admin, organizationAdmin, viewer, first, running);
    await CheckAccessPagingAsync(organizationAdmin, api, adminId, organizationAdminId);
    await CheckAccessNewsAsync(api, admin, organizationAdmin, member, adminId, memberId, first, running);
    await CheckManyUnseenGrantsAsync(api, organizationAdmin, adminId, organizationAdminId, visited: false);
    await CheckManyUnseenGrantsAsync(api, organizationAdmin, adminId, organizationAdminId, visited: true);
  }

  // Im Organisationsprotokoll fehlen Zugriffe ganz, im globalen Protokoll stehen sie mit ihren Angaben.
  private static async Task CheckAccessAuditViewsAsync(
    ApiSession admin, ApiSession organizationAdmin, ApiSession viewer, ulong organization, string grant)
  {
    await ExecuteAsync($"INSERT INTO audit_logs (organization_id, action) VALUES ({organization}, 'User.edit')");
    var entries = new Dictionary<string, string>();
    foreach (var kind in new[] { "grant", "end", "read", "delete" })
      entries[kind] = await ScalarAsync($"SELECT MAX(id) FROM audit_logs WHERE organization_id = {organization} AND action = 'OrganizationAccess.{kind}'");
    var own = $"/api/organizations/{organization}/audit-log";
    var global = "/api/platform/audit-log";
    foreach (var (session, name) in new[] { (organizationAdmin, "Organisations-Admin"), (viewer, "Protokollrecht") })
    {
      var list = Items(await session.GetAsync(own + "?pageSize=100")).Select(item => Field(item, "action")).ToArray();
      Equal("True False", $"{list.Contains("User.edit")} {list.Any(action => action.StartsWith("OrganizationAccess", StringComparison.Ordinal))}", $"{name}: Organisationsprotokoll");
      foreach (var query in new[] { "action=OrganizationAccess.read", "search=OrganizationAccess", "searchActions=OrganizationAccess.read&search=Daten" })
        Equal(0, Items(await session.GetAsync($"{own}?{query}")).Length, $"{name}: {query}");
      var filters = (await session.GetAsync(own + "/filters")).Body.GetProperty("actions").ToString();
      Equal("True False", $"{filters.Contains("User.edit")} {filters.Contains("OrganizationAccess")}", $"{name}: Filter");
      foreach (var (kind, id) in entries)
        Equal("404 AUDIT_NOT_FOUND", Outcome(await session.GetAsync($"{own}/{id}")), $"{name}: Eintrag {kind}");
    }

    foreach (var suffix in new[] { "", $"&organizationId={organization}" })
      Equal(true, Items(await admin.GetAsync($"{global}?action=OrganizationAccess.read{suffix}")).Length > 0, $"globales Protokoll{suffix}");
    Equal(true, (await admin.GetAsync(global + "/filters")).Body.GetProperty("actions").ToString().Contains("OrganizationAccess.grant"), "globale Filter");

    async Task<string> Details(string id)
    {
      var body = (await admin.GetAsync($"{global}/{id}")).Body;
      return $"{Field(body, "detailsRestricted")} {Field(body, "details")}";
    }
    Equal($$"""False {"grantId":"{{grant}}"}""", await Details(entries["grant"]), "Details zum Start");
    Equal(true, (await Details(entries["end"])).StartsWith("False {\"grantId\":\"", StringComparison.Ordinal), "Details zum Ende");
    Equal($$"""False {"grantId":"{{grant}}","method":"DELETE","route":"api/organizations/{organizationId}/users/{id}"}""",
      await Details(entries["delete"]), "Details zum Zugriff");
    foreach (var details in new[]
    {
      """{"grantId":"1","method":"GET"}""", """{"grantId":"0","method":"GET","route":"api/x"}""", """{"grantId":1,"method":"GET","route":"api/x"}""",
      """{"grantId":"1","method":"<b>","route":"api/x"}""", """{"grantId":"1","method":"GET","route":"api/x?search=Geheim"}""",
    })
    {
      var id = await InsertAsync($"INSERT INTO audit_logs (organization_id, action, details) VALUES ({organization}, 'OrganizationAccess.read', '{details}')");
      Equal("True ", await Details(id.ToString(CultureInfo.InvariantCulture)), $"unerwartete Details: {details}");
    }
  }

  private static async Task CheckAccessPagingAsync(ApiSession session, TestApi api, ulong adminId, ulong organizationAdminId)
  {
    var organization = await api.SeedOrganizationAsync("historie-seiten");
    await api.SeedMembershipAsync(organization, organizationAdminId, organizationAdmin: true);
    await ExecuteAsync("INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at) VALUES "
      + string.Join(',', Enumerable.Repeat($"({organization}, {adminId}, '{ValidReason}', UTC_TIMESTAMP(6) - INTERVAL 2 DAY, UTC_TIMESTAMP(6) - INTERVAL 1 DAY)", 51)));
    var grant = await ScalarAsync($"SELECT MAX(id) FROM organization_access_grants WHERE organization_id = {organization}");
    await ExecuteAsync("INSERT INTO audit_logs (organization_id, actor_user_id, action, details) VALUES "
      + string.Join(',', Enumerable.Repeat($$"""({{organization}}, {{adminId}}, 'OrganizationAccess.read', '{"grantId":"{{grant}}","method":"GET","route":"api/neu"}')""", 51)));

    foreach (var path in new[] { $"/api/organizations/{organization}/access-history", $"/api/organizations/{organization}/access-history/{grant}/activities" })
    {
      var page = await session.GetAsync(path);
      var cursor = page.Text("nextCursor");
      Equal($"50 {Items(page).Select(item => Field(item, "id")).LastOrDefault()}", $"{Items(page).Length} {cursor}", $"erste Seite: {path}");
      var next = await session.GetAsync($"{path}?beforeId={cursor}");
      Equal("1 ", $"{Items(next).Length} {next.Text("nextCursor")}", $"letzte Seite: {path}");
      Equal(51, Items(page).Concat(Items(next)).Select(item => Field(item, "id")).Distinct().Count(), $"ohne Dopplung: {path}");
      Equal("400 INVALID_CURSOR", Outcome(await session.GetAsync(path + "?beforeId=0")), $"ungültige Seite: {path}");
      if (path.EndsWith("activities", StringComparison.Ordinal))
        Equal("other", Field(Items(page).FirstOrDefault(), "area"), "unbekannte Route");
      else
        Equal("51", Field(Items(page).FirstOrDefault(), "activityCount"), "Anzahl über die Seite hinaus");
    }
  }

  private static async Task CheckAccessNewsAsync(TestApi api, ApiSession admin, ApiSession organizationAdmin, ApiSession member,
    ulong adminId, ulong memberId, ulong organization, string running)
  {
    var news = $"/api/organizations/{organization}/news";
    async Task<JsonElement[]> Access(ApiSession session) =>
      Items(await session.GetAsync(news)).Where(item => Field(item, "kind") == "access").ToArray();
    static string Ids(IEnumerable<JsonElement> items) => string.Join(',', items.Select(item => Field(item, "id")));

    // Erster Besuch: Jede noch aufbewahrte Freigabe ist neu.
    var old = await SeedGrantAsync(organization, adminId, "40 DAY");
    var items = await Access(organizationAdmin);
    Equal($"access:{running}", Field(items.FirstOrDefault(), "id"), "neueste Freigabe zuerst");
    Equal(4, items.Length, "alle Freigaben in den Neuigkeiten");
    Equal("4 True", $"{items.Count(item => Field(item, "isNew") == "True")} {Field(items.LastOrDefault(item => Field(item, "id") == $"access:{old}"), "isNew")}",
      "erster Besuch");
    Equal($"Tina Tool|hat Zugriff auf eure Organisation gestartet|Laufender <b>Zugriff</b>|{AccessLink}", string.Join('|',
      new[] { "actor", "text", "subject", "link" }.Select(name => Field(items.FirstOrDefault(), name))), "Inhalt der Neuigkeit");
    Equal(true, Field(items.FirstOrDefault(), "createdAt").EndsWith('Z'), "Zeitpunkt der Neuigkeit");
    Equal("", Ids(await Access(member)), "Mitglied sieht keine Zugriffe");
    Equal("", Ids(await Access(await api.SignInAsync("historie-v@example.org"))), "Protokollrecht zeigt keine Zugriffe");

    // Die eigene Freigabe ist keine Neuigkeit, auch wenn T später selbst Organisations-Admin wird.
    await api.SeedMembershipAsync(organization, adminId, organizationAdmin: true);
    Equal("", Ids(await Access(admin)), "eigene Freigaben");
    await ExecuteAsync($"DELETE FROM organization_member_roles WHERE organization_id = {organization} AND user_id = {adminId}");
    await ExecuteAsync($"DELETE FROM organization_members WHERE organization_id = {organization} AND user_id = {adminId}");

    // Weder viele neuere Einträge noch abgeschaltete Module verdrängen eine ungelesene Freigabe.
    await ExecuteAsync("INSERT INTO audit_logs (organization_id, actor_user_id, action, target_id, details, created_at) VALUES "
      + string.Join(',', Enumerable.Repeat($$"""({{organization}}, {{memberId}}, 'Cookbook.recipe.create', '1', '{"name":"Dal"}', CURRENT_TIMESTAMP(6) + INTERVAL 1 MINUTE)""", 310)));
    var all = Items(await organizationAdmin.GetAsync(news));
    Equal($"access:{running}", Field(all.FirstOrDefault(), "id"), "Freigabe vor neueren Neuigkeiten");
    Equal("4 34", $"{all.Count(item => Field(item, "kind") == "access" && Field(item, "isNew") == "True")} {all.Length}", "trotz voller Liste");
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 63 WHERE id = {organization}");
    Equal(4, Items(await organizationAdmin.GetAsync(news)).Length, "nur Freigaben bei abgeschalteten Modulen");
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 0 WHERE id = {organization}");

    // Gesehen gilt nur bis zum geladenen Stand: Eine Freigabe danach bleibt neu, auch wenn die Ansicht offen war.
    var loadedAt = (await organizationAdmin.GetAsync(news)).Text("loadedAt") ?? "";
    await admin.DeleteAsync(GrantRoute(organization));
    var later = (await admin.PostAsync(GrantRoute(organization), new { reason = "Späterer Zugriff", minutes = 30 })).Text("id");
    Equal(204, (await organizationAdmin.PostAsync($"{news}/seen?until={Uri.EscapeDataString(loadedAt)}", new { })).Status, "gelesen bis zum Stand");
    Equal($"access:{later}", Ids((await Access(organizationAdmin)).Where(item => Field(item, "isNew") == "True")), "danach gestartete Freigabe bleibt neu");
    Equal(204, (await organizationAdmin.PostAsync($"{news}/seen", new { })).Status, "alles gelesen");
    Equal("", Ids((await Access(organizationAdmin)).Where(item => Field(item, "isNew") == "True")), "nach dem Lesen");
    await organizationAdmin.PostAsync($"{news}/seen?until={Uri.EscapeDataString(loadedAt)}", new { });
    Equal("", Ids((await Access(organizationAdmin)).Where(item => Field(item, "isNew") == "True")), "ein älterer Stand macht nichts wieder neu");
    Equal(30, Items(await organizationAdmin.GetAsync(news)).Length, "gelesene Freigaben zählen zur Listengrenze");

    // Ein Stand in der Zukunft gilt nur bis jetzt.
    await organizationAdmin.PostAsync($"{news}/seen?until=2099-01-01T00:00:00Z", new { });
    await admin.DeleteAsync(GrantRoute(organization));
    var afterFuture = (await admin.PostAsync(GrantRoute(organization), new { reason = ValidReason, minutes = 30 })).Text("id");
    Equal($"access:{afterFuture}", Ids((await Access(organizationAdmin)).Where(item => Field(item, "isNew") == "True")), "Stand in der Zukunft verdeckt nichts");
    await admin.DeleteAsync(GrantRoute(organization));
  }

  // Viele kurze Freigaben verdecken keine ältere ungelesene, ob mit oder ohne früheren Besuch.
  private static async Task CheckManyUnseenGrantsAsync(
    TestApi api, ApiSession session, ulong adminId, ulong organizationAdminId, bool visited)
  {
    var organization = await api.SeedOrganizationAsync($"historie-viele-{visited}".ToLowerInvariant());
    await api.SeedMembershipAsync(organization, organizationAdminId, organizationAdmin: true);
    var news = $"/api/organizations/{organization}/news";
    if (visited)
      await ExecuteAsync($"INSERT INTO organization_news_reads (organization_id, user_id, last_seen_at) VALUES ({organization}, {organizationAdminId}, UTC_TIMESTAMP(6) - INTERVAL 20 DAY)");
    var buried = await SeedGrantAsync(organization, adminId, "10 DAY", "Verdeckter Zugriff");
    Task Add(int count) => ExecuteAsync("INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at) VALUES "
      + string.Join(',', Enumerable.Repeat($"({organization}, {adminId}, '{ValidReason}', UTC_TIMESTAMP(6) - INTERVAL 1 DAY, UTC_TIMESTAMP(6))", count)));
    async Task<string> State()
    {
      var items = Items(await session.GetAsync(news));
      return $"{items.Length} {items.Count(item => Field(item, "isNew") == "True")} {items.Any(item => Field(item, "id") == $"access:{buried}")} {Field(items.FirstOrDefault(), "text")}";
    }
    const string started = "hat Zugriff auf eure Organisation gestartet";

    await Add(50);
    Equal($"51 51 True {started}", await State(), $"51 ungelesene Freigaben, Besuch: {visited}");
    await Add(49);
    Equal($"100 100 True {started}", await State(), $"100 ungelesene Freigaben, Besuch: {visited}");
    await Add(1);
    Equal("101 101 False Es gibt 1 weiteren Zugriff auf eure Organisation", await State(), $"101 ungelesene Freigaben, Besuch: {visited}");
    await Add(2);
    Equal("101 101 False Es gibt 3 weitere Zugriffe auf eure Organisation", await State(), $"103 ungelesene Freigaben, Besuch: {visited}");
    var hint = Items(await session.GetAsync(news)).FirstOrDefault();
    Equal($"access:more|access|||{AccessLink}", string.Join('|', new[] { "id", "kind", "actor", "subject", "link" }.Select(name => Field(hint, name))), "Hinweis auf weitere Zugriffe");
    await session.PostAsync($"{news}/seen", new { });
    Equal($"30 0 False {started}", await State(), $"nach dem Lesen, Besuch: {visited}");
  }

  private static void CheckAccessAreas()
  {
    const string own = "api/organizations/{organizationId}";
    const string platform = "api/platform/organizations/{organizationId}";
    foreach (var (route, area) in new[]
    {
      (platform, "organization"), (platform + "/status", "organization"), (platform + "/logo", "organization"),
      (own + "/details", "organization"), (own + "/logo", "organization"), (platform + "/modules", "modules"),
      (own + "/users/{id}", "members"), (own + "/users/{id}/roles", "roles"), ("api/platform/users", "members"),
      ("api/platform/users/{id}/organizations/{organizationId}", "members"), (own + "/roles/{roleId}/members/{memberId}", "roles"),
      (own + "/account-requests", "requests"), ("api/platform/account-requests/{requestId}/approve", "requests"),
      (own + "/audit-log/filters", "auditLog"), ("api/platform/audit-log/{id}", "auditLog"),
      (own + "/access-history/{grantId}/activities", "accessHistory"), (own + "/master-data/locations/{id}/state", "locations"),
      (own + "/neu", "other"), (platform + "/neu", "other"), ("", "other"),
    })
      Equal(area, OrganizationAccessPolicy.Area(route), $"Bereich: {route}");
  }

  private static (OrganizationAccessRepository Access, AuditLogRepository Audit) RetentionRepositories()
  {
    var configuration = new ConfigurationBuilder()
      .AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:MaterialTool"] = connectionString })
      .Build();
    var database = new DatabaseService(new Database(configuration));
    return (new(database), new(database));
  }

  private static async Task CheckAccessRetentionAsync()
  {
    var user = await InsertUserAsync("aufbewahrung@example.org");
    var organization = await InsertOrganizationAsync("aufbewahrung");
    Task<ulong> Activity(ulong grant, string age, string kind = "read") => InsertAsync($$"""
      INSERT INTO audit_logs (organization_id, actor_user_id, action, details, created_at)
      VALUES ({{organization}}, {{user}}, 'OrganizationAccess.{{kind}}', '{"grantId":"{{grant}}"}', CURRENT_TIMESTAMP(6) - INTERVAL {{age}})
      """);
    async Task<string> Remaining(string table, params ulong[] ids) =>
      await ScalarAsync($"SELECT COALESCE(GROUP_CONCAT(id ORDER BY id), '') FROM {table} WHERE id IN ({string.Join(',', ids)})");

    var old = await SeedGrantAsync(organization, user, "13 MONTH");
    var younger = await SeedGrantAsync(organization, user, "11 MONTH");
    // An der Grenze: Die Freigabe ist gerade abgelaufen, ihre letzte Aktivität noch nicht.
    var boundary = await SeedGrantAsync(organization, user, "12 MONTH");
    var oldEntries = new List<ulong>();
    foreach (var kind in new[] { "grant", "read", "change", "delete", "end" }) oldEntries.Add(await Activity(old, "13 MONTH", kind));
    var youngerEntry = await Activity(younger, "11 MONTH");
    var boundaryEntry = await InsertAsync($$"""
      INSERT INTO audit_logs (organization_id, actor_user_id, action, details, created_at)
      VALUES ({{organization}}, {{user}}, 'OrganizationAccess.read', '{"grantId":"{{boundary}}"}', CURRENT_TIMESTAMP(6) - INTERVAL 12 MONTH + INTERVAL 1 HOUR)
      """);
    var edit = await InsertAsync($"INSERT INTO audit_logs (organization_id, action, created_at) VALUES ({organization}, 'User.edit', CURRENT_TIMESTAMP(6) - INTERVAL 13 MONTH)");

    await RetentionRepositories().Access.DeleteExpiredAccessDataAsync(CancellationToken.None);
    Equal($"{younger},{boundary}", await Remaining("organization_access_grants", old, younger, boundary), "Freigaben nach der Aufbewahrung");
    Equal($"{youngerEntry},{boundaryEntry},{edit}", await Remaining("audit_logs", [.. oldEntries, youngerEntry, boundaryEntry, edit]),
      "Protokoll nach der Aufbewahrung");
    Equal("0", await ScalarAsync("SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'OrganizationAccess.%' AND created_at < SYSDATE(6) - INTERVAL 12 MONTH"),
      "keine abgelaufenen Zugriffe");

    // Scheitert eine der beiden Aufgaben, läuft die andere trotzdem.
    foreach (var (table, operation, action) in new[]
    {
      ("audit_logs", "UPDATE", "Auth.login.failed"), ("audit_logs", "DELETE", "OrganizationAccess.read"),
    })
    {
      var login = await InsertAuditAsync("Auth.login.failed", "31 DAY");
      var access = await InsertAuditAsync("OrganizationAccess.read", "13 MONTH");
      await ExecuteAsync($"""
        CREATE TRIGGER trg_smoke_retention BEFORE {operation} ON {table} FOR EACH ROW
        BEGIN
          IF OLD.action = '{action}' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '{TestApi.ExpectedError}';
          END IF;
        END
        """);
      try
      {
        await using var api = new TestApi(connectionString);
        _ = api.Services;
        var expected = operation == "UPDATE" ? "1 0" : "0 1";
        var state = $"SELECT CAST(CONCAT((SELECT COUNT(*) FROM audit_logs WHERE id = {login} AND details IS NOT NULL), ' ', (SELECT COUNT(*) FROM audit_logs WHERE id = {access})) AS CHAR)";
        for (var attempt = 0; attempt < 50 && await ScalarAsync(state) != expected; attempt++) await Task.Delay(100);
        Equal(expected, await ScalarAsync(state), $"Hintergrunddienst bei fehlerhaftem {operation}");
      }
      finally
      {
        await ExecuteAsync("DROP TRIGGER trg_smoke_retention");
      }
      await RetentionRepositories().Access.DeleteExpiredAccessDataAsync(CancellationToken.None);
      await RetentionRepositories().Audit.DeleteExpiredClientIpsAsync(30);
    }
  }
}
