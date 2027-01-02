using System.Globalization;
using System.Text.Json;
using Backend.Repositories;
using Backend.Services;
using Microsoft.Extensions.DependencyInjection;

namespace OrganizationAccessSmoke;

internal static partial class Smoke
{
  private const string GrantList = "/api/platform/access-grants";
  private const string MembershipList = "/api/platform/access-memberships";
  private const string ValidReason = "Rückfrage zum Lager";

  private static string GrantRoute(ulong organization) => $"/api/platform/organizations/{organization}/access-grant";

  private static async Task CheckAccessGrantEndpointsAsync()
  {
    await using var api = new TestApi(connectionString);

    // Tool-Admin T, Organisations-Admin A und Mitglied M in Org 1, Org 2 ohne T.
    var adminId = await api.SeedUserAsync("t@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("a@example.org");
    var memberId = await api.SeedUserAsync("m@example.org");
    var own = await api.SeedOrganizationAsync("eigene");
    var foreign = await api.SeedOrganizationAsync("fremde");
    var suspended = await api.SeedOrganizationAsync("gesperrte", "suspended");
    var invited = await api.SeedOrganizationAsync("eingeladen");
    await api.SeedMembershipAsync(own, adminId);
    await api.SeedMembershipAsync(invited, adminId, "invited");
    await api.SeedMembershipAsync(own, organizationAdminId, organizationAdmin: true);
    await api.SeedMembershipAsync(own, memberId);

    // Aktive Mitgliedschaften in Organisationen, die das Konto nicht nennt, und eine gesperrte Mitgliedschaft.
    var ownSuspended = await api.SeedOrganizationAsync("eigene-gesperrte", "suspended");
    var ownArchived = await api.SeedOrganizationAsync("eigene-archivierte", "archived");
    var blocked = await api.SeedOrganizationAsync("mitgliedschaft-gesperrt");
    await api.SeedMembershipAsync(ownSuspended, adminId);
    await api.SeedMembershipAsync(ownArchived, adminId);
    await api.SeedMembershipAsync(blocked, adminId, "suspended");

    var admin = await api.SignInAsync("t@example.org");

    Task<ApiResponse> Create(ulong organization, string? reason = ValidReason, int? minutes = 30) =>
      admin.PostAsync(GrantRoute(organization), new { reason, minutes });

    async Task Rejects(Task<ApiResponse> request, int status, string code, string name)
    {
      var response = await request;
      Equal($"{status} {code}", $"{response.Status} {response.ErrorCode}", name);
    }

    var unconfirmed = await api.SignInAsync("t@example.org", confirmPassword: false);
    foreach (var (method, path) in new[]
    {
      (HttpMethod.Get, GrantList), (HttpMethod.Get, MembershipList), (HttpMethod.Post, GrantRoute(foreign)), (HttpMethod.Delete, GrantRoute(foreign)),
    })
      await Rejects(unconfirmed.SendAsync(method, path, method == HttpMethod.Post ? new { reason = ValidReason, minutes = 30 } : null),
        403, "PASSWORD_CONFIRMATION_REQUIRED", $"ohne Passwortbestätigung: {method} {path}");

    // Wer kein Tool-Admin ist, erfährt auch nicht, welche Organisationen es gibt.
    foreach (var email in new[] { "a@example.org", "m@example.org" })
    {
      var other = await api.SignInAsync(email);
      foreach (var organization in new[] { own, foreign, 999_999UL })
      {
        await Rejects(other.PostAsync(GrantRoute(organization), new { reason = ValidReason, minutes = 30 }),
          403, "ACCESS_DENIED", $"{email}: Freigabe für {organization}");
        await Rejects(other.DeleteAsync(GrantRoute(organization)), 403, "ACCESS_DENIED", $"{email}: Beenden für {organization}");
      }
      await Rejects(other.GetAsync(GrantList), 403, "ACCESS_DENIED", $"{email}: Liste");
      await Rejects(other.GetAsync(MembershipList), 403, "ACCESS_DENIED", $"{email}: Mitgliedschaften");
    }

    foreach (var (reason, name) in new (string?, string)[]
    {
      (null, "ohne Grund"), ("123456789", "9 Zeichen"), ("   123456789   ", "9 Zeichen mit Rand"),
      (new string(' ', 20), "nur Leerzeichen"), (new string('x', 501), "501 Zeichen"),
      ("Lager\u0000 prüfen bitte", "Nullzeichen"), ("Lager prüfen\nund Rest", "Zeilenumbruch"), ("Lager\tprüfen bitte", "Tabulator"),
    })
      await Rejects(Create(foreign, reason), 400, "INVALID_ACCESS_REASON", $"Grund: {name}");

    foreach (var minutes in new int?[] { null, 0, 29, 31, 241 })
      await Rejects(Create(foreign, minutes: minutes), 400, "INVALID_ACCESS_DURATION", $"Minuten: {minutes?.ToString() ?? "null"}");

    await Rejects(Create(999_999), 404, "ORGANIZATION_NOT_FOUND", "unbekannte Organisation");
    await Rejects(Create(own), 409, "ORGANIZATION_ACCESS_NOT_NEEDED", "eigene Organisation");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM organization_access_grants WHERE user_id = {adminId}"),
      "abgelehnte Anfragen legen nichts an");

    var memberships = await admin.GetAsync(MembershipList);
    Equal($"""200 ["{own}","{ownSuspended}","{ownArchived}"]""", $"{memberships.Status} {memberships.Body}",
      "aktive Mitgliedschaften unabhängig vom Status der Organisation");
    var account = await admin.GetAsync("/api/auth/me");
    Equal(own.ToString(), string.Join(',', account.Body.GetProperty("user").GetProperty("organizations").EnumerateArray()
      .Select(organization => organization.GetProperty("id").ToString())), "das Konto nennt nur aktive Organisationen");
    foreach (var organization in new[] { ownSuspended, ownArchived })
    {
      await Rejects(Create(organization), 409, "ORGANIZATION_ACCESS_NOT_NEEDED", "Mitglied einer nicht aktiven Organisation");
      Equal(403, (await admin.GetAsync($"/api/organizations/{organization}/actions")).Status, "nicht aktive Organisation bleibt zu");
    }

    Equal(201, (await Create(suspended)).Status, "gesperrte Organisation");
    Equal(201, (await Create(invited)).Status, "nur eingeladen gilt als fremd");
    Equal(204, (await admin.DeleteAsync(GrantRoute(suspended))).Status, "gesperrte Freigabe beenden");
    Equal(204, (await admin.DeleteAsync(GrantRoute(invited))).Status, "Freigabe der Einladung beenden");

    foreach (var (reason, stored) in new[]
    {
      ("1234567890", "1234567890"), ("  Lagerliste  \n", "Lagerliste"), (new string('x', 500), new string('x', 500)),
    })
    {
      var response = await Create(foreign, reason);
      Equal(201, response.Status, $"Grund mit {stored.Length} Zeichen");
      Equal(stored, response.Text("reason"), "Grund ohne Rand gespeichert");
    }

    foreach (var minutes in new[] { 30, 60, 240 })
    {
      var response = await Create(foreign, minutes: minutes);
      Equal(201, response.Status, $"{minutes} Minuten");
      var remaining = int.Parse(response.Text("remainingSeconds") ?? "-1", CultureInfo.InvariantCulture);
      Equal(true, remaining > minutes * 60 - 10 && remaining <= minutes * 60, $"{minutes} Minuten: {remaining} Sekunden übrig");
      Equal(foreign.ToString(), response.Text("organizationId"), "Organisation als Text");
      Equal(JsonValueKind.String, response.Body.ValueKind == JsonValueKind.Object
        && response.Body.TryGetProperty("id", out var id) ? id.ValueKind : default, "ID als Text");
      var created = response.Text("createdAt") ?? "";
      var expires = response.Text("expiresAt") ?? "";
      Equal(true, created.EndsWith('Z') && expires.EndsWith('Z'), "Zeitpunkte mit Z");
      if (created.Length > 0 && expires.Length > 0)
        Equal(TimeSpan.FromMinutes(minutes), DateTimeOffset.Parse(expires, CultureInfo.InvariantCulture)
          - DateTimeOffset.Parse(created, CultureInfo.InvariantCulture), $"{minutes} Minuten zwischen Anlage und Ablauf");
    }

    string ActiveCount() => $"""
      SELECT COUNT(*) FROM organization_access_grants
      WHERE user_id = {adminId} AND organization_id = {foreign} AND ended_at IS NULL AND expires_at > UTC_TIMESTAMP(6)
      """;

    // Zwei Tabs: mehrfach, damit sich die Anfragen wirklich überschneiden.
    for (var round = 1; round <= 5; round++)
    {
      var parallel = await Task.WhenAll(Create(foreign), Create(foreign));
      Equal("201 201", string.Join(' ', parallel.Select(r => r.Status)), $"parallele Freigaben, Lauf {round}");
      Equal("1", await ScalarAsync(ActiveCount()), $"nur eine aktive Freigabe, Lauf {round}");
    }

    var older = (await Create(foreign, "Erster Anlass hier")).Text("id");
    var newer = (await Create(foreign, "Zweiter Anlass hier")).Text("id");
    var list = await admin.GetAsync(GrantList);
    Equal(200, list.Status, "Liste");
    Equal(newer, list.Body.ValueKind == JsonValueKind.Array
      ? string.Join(',', list.Body.EnumerateArray().Select(g => g.GetProperty("id").GetString())) : null,
      "Liste zeigt nur die neuere Freigabe");
    Equal("1", await ScalarAsync($"SELECT COUNT(*) FROM organization_access_grants WHERE id = {older ?? "0"} AND ended_at IS NOT NULL"),
      "ältere Freigabe beendet");

    Equal(204, (await admin.DeleteAsync(GrantRoute(foreign))).Status, "Freigabe beenden");
    Equal("[]", (await admin.GetAsync(GrantList)).Body.ToString(), "leere Liste nach dem Beenden");
    var ends = await ScalarAsync("SELECT COUNT(*) FROM audit_logs WHERE action = 'OrganizationAccess.end'");
    Equal(204, (await admin.DeleteAsync(GrantRoute(foreign))).Status, "zweites Beenden");
    Equal(ends, await ScalarAsync("SELECT COUNT(*) FROM audit_logs WHERE action = 'OrganizationAccess.end'"),
      "zweites Beenden ohne Eintrag");

    // Genau ein Eintrag je Anlage und je Beendigung, ohne Grundtext.
    var grants = await ScalarAsync($"SELECT COUNT(*) FROM organization_access_grants WHERE user_id = {adminId}");
    foreach (var action in new[] { "OrganizationAccess.grant", "OrganizationAccess.end" })
      Equal(grants, await ScalarAsync($$"""
        SELECT COUNT(DISTINCT g.id) FROM organization_access_grants g
        JOIN audit_logs a ON a.action = '{{action}}' AND a.target_type = 'organization_access_grant'
          AND a.target_id = g.id AND a.organization_id = g.organization_id AND a.actor_user_id = g.user_id
          AND a.details = CONCAT('{"grantId":"', g.id, '"}')
        WHERE g.user_id = {{adminId}}
        """), $"Protokoll {action} je Freigabe");
    Equal((2 * int.Parse(grants, CultureInfo.InvariantCulture)).ToString(), await ScalarAsync(
      $"SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = {adminId} AND action LIKE 'OrganizationAccess.%'"),
      "keine weiteren Zugriffseinträge");

    CheckAccessPolicy();
    await CheckAccessQueriesAsync(api, admin, adminId, memberId, own, foreign, invited);
  }

  private static void CheckAccessPolicy()
  {
    const string actions = "api/organizations/{organizationId}/actions";
    foreach (var (method, action) in new[]
    {
      ("GET", "read"), ("HEAD", "read"), ("get", "read"), ("POST", "change"), ("PUT", "change"), ("PATCH", "change"), ("DELETE", "delete"),
    })
      Equal($"OrganizationAccess.{action}", OrganizationAccessPolicy.AuditAction(method, actions), $"Aktion für {method}");
    Equal("OrganizationAccess.read", OrganizationAccessPolicy.AuditAction("POST", "api/organizations/{organizationId}/news/seen"),
      "Neuigkeiten als gelesen markieren");
    foreach (var step in new[] { "dismiss", "restore" })
      Equal("OrganizationAccess.read", OrganizationAccessPolicy.AuditAction("POST", $"api/organizations/{{organizationId}}/news/{step}"),
        "Neuigkeiten für sich ausblenden");
    Equal("ORGANIZATION_ACCESS_REQUIRED", OrganizationAccessPolicy.RequiredCode, "Fehlercode");
  }

  // Die Abfragen, auf die sich die Sperre der Verwaltungsendpunkte stützt.
  private static async Task CheckAccessQueriesAsync(
    TestApi api, ApiSession admin, ulong adminId, ulong memberId, ulong own, ulong foreign, ulong invited)
  {
    await using var scope = api.Services.CreateAsyncScope();
    var grants = scope.ServiceProvider.GetRequiredService<OrganizationAccessRepository>();
    var ct = CancellationToken.None;

    Equal(true, await grants.IsForeignPlatformAccessAsync(adminId, foreign, ct), "ohne Mitgliedschaft fremd");
    Equal(true, await grants.IsForeignPlatformAccessAsync(adminId, invited, ct), "eingeladen ist fremd");
    Equal(false, await grants.IsForeignPlatformAccessAsync(adminId, own, ct), "eigene Organisation");
    Equal(false, await grants.IsForeignPlatformAccessAsync(memberId, foreign, ct), "kein Tool-Admin");
    Equal(false, await grants.IsForeignPlatformAccessAsync(adminId, 999_999, ct), "unbekannte Organisation");

    Equal(null, await grants.FindActiveGrantAsync(adminId, foreign, ct), "ohne Freigabe");
    // Abgelaufen, aber nie beendet.
    await ExecuteAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES ({foreign}, {adminId}, '{ValidReason}',
        UTC_TIMESTAMP(6) - INTERVAL 31 MINUTE, UTC_TIMESTAMP(6) - INTERVAL 1 MINUTE)
      """);
    Equal(null, await grants.FindActiveGrantAsync(adminId, foreign, ct), "abgelaufene Freigabe");
    Equal("[]", (await admin.GetAsync(GrantList)).Body.ToString(), "abgelaufene Freigabe nicht gelistet");

    var created = await admin.PostAsync(GrantRoute(foreign), new { reason = ValidReason, minutes = 30 });
    var id = ulong.Parse(created.Text("id") ?? "0", CultureInfo.InvariantCulture);
    Equal<ulong?>(id, await grants.FindActiveGrantAsync(adminId, foreign, ct), "aktive Freigabe");
    Equal(null, await grants.FindActiveGrantAsync(adminId, invited, ct), "Freigabe gilt nur für ihre Organisation");
    Equal(null, await grants.FindActiveGrantAsync(memberId, foreign, ct), "Freigabe gilt nur für ihre Person");

    // Entzogene Adminrolle: die noch laufende Freigabe zählt nicht mehr.
    await ExecuteAsync($"DELETE FROM user_platform_roles WHERE user_id = {adminId}");
    Equal(null, await grants.FindActiveGrantAsync(adminId, foreign, ct), "Freigabe nach Entzug der Adminrolle");
    Equal(false, await grants.IsForeignPlatformAccessAsync(adminId, foreign, ct), "nach Entzug kein Plattformzugriff");
    var list = await admin.GetAsync(GrantList);
    Equal("403 ACCESS_DENIED", $"{list.Status} {list.ErrorCode}", "Liste nach Entzug der Adminrolle");
  }
}
