using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace OrganizationAccessSmoke;

// Der Datenschutz- und Sicherheitshinweis, den Admins vor jeder Verwaltung bestätigen.
internal static partial class Smoke
{
  private const string NoticeRoute = "/api/admin-notice";
  private const string NoticeRequired = "403 ADMIN_NOTICE_REQUIRED";

  // Nur so viel Inhalt, dass die Anfrage die Aktion erreicht.
  private static object? NoticeBody(string route) => route switch
  {
    "POST api/platform/organizations" => new { name = "Neu", slug = "neu" },
    "POST api/platform/content/branding/preview" => new { svg = "<svg/>" },
    "PATCH api/platform/users/{id}/status" => new { isActive = true },
    "PATCH api/platform/users/{id}/platform-admin" => new { isAdmin = true },
    _ => route.StartsWith("P", StringComparison.Ordinal) ? new { } : null,
  };

  private static async Task CheckAdminNoticeAsync()
  {
    await using var api = new TestApi(connectionString);

    var adminId = await api.SeedUserAsync("hinweis-t@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("hinweis-a@example.org");
    var viewerId = await api.SeedUserAsync("hinweis-v@example.org");
    var suspendedId = await api.SeedUserAsync("hinweis-s@example.org");
    var archivedId = await api.SeedUserAsync("hinweis-x@example.org");
    var auditorId = await api.SeedUserAsync("hinweis-p@example.org");
    var organization = await api.SeedOrganizationAsync("hinweis-eigene");
    var foreign = await api.SeedOrganizationAsync("hinweis-fremde");
    var archived = await api.SeedOrganizationAsync("hinweis-archiv", "archived");
    await api.SeedMembershipAsync(organization, organizationAdminId, organizationAdmin: true);
    await api.SeedMembershipAsync(organization, viewerId);
    await api.SeedMembershipAsync(organization, suspendedId, "suspended", organizationAdmin: true);
    await api.SeedMembershipAsync(archived, archivedId, organizationAdmin: true);

    // V darf nur das Protokoll sehen und trägt keine Adminrolle.
    var viewerRole = await InsertAsync(
      $"INSERT INTO roles (organization_id, role_key, name) VALUES ({organization}, 'Protokoll', 'Protokoll')");
    await ExecuteAsync($"INSERT INTO role_permissions (role_id, permission_id) SELECT {viewerRole}, id FROM permissions WHERE permission_key = 'AuditLog.view'");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({organization}, {viewerId}, {viewerRole})");
    var auditorRole = await InsertAsync("INSERT INTO platform_roles (role_key, name) VALUES ('HinweisAuditor', 'Prüfung')");
    await ExecuteAsync($"INSERT INTO user_platform_roles (user_id, role_id) VALUES ({auditorId}, {auditorRole})");

    Task<ApiSession> SignIn(string name, bool confirmPassword = true) =>
      api.SignInAsync($"hinweis-{name}@example.org", confirmPassword, acknowledgeNotice: false);
    async Task Answers(string expected, Task<ApiResponse> request, string name)
    {
      var response = await request;
      Equal(expected, response.ErrorCode is null ? response.Status.ToString() : $"{response.Status} {response.ErrorCode}", name);
    }
    async Task<uint> Revision(ApiSession session) =>
      uint.Parse((await session.GetAsync(NoticeRoute)).Text("revision") ?? "0", CultureInfo.InvariantCulture);
    Task<ApiResponse> Acknowledge(ApiSession session, uint revision) =>
      session.PostAsync(NoticeRoute + "/acknowledge", new { revision });
    Task<string> Count(ulong user) => ScalarAsync($"SELECT COUNT(*) FROM admin_notice_acknowledgements WHERE user_id = {user}");
    var auditLog = $"/api/organizations/{organization}/audit-log";
    var members = $"/api/organizations/{organization}/users";

    var start = await ScalarAsync("SELECT MAX(id) FROM audit_logs");
    var admin = await SignIn("t");
    var organizationAdmin = await SignIn("a");

    // Jede gesperrte Aktion, auch die drei zur Freigabe, und zwar vor Rechten, Freigabe und Protokoll.
    var routes = GuardedRoutes(1, 1, viewerId)
      .Select(route => (route.Method, Path: string.Format(route.Path, foreign), Body: route.Body is null ? null
        : (object)JsonSerializer.Deserialize<JsonElement>(JsonSerializer.Serialize(route.Body).Replace("{0}", foreign.ToString()))))
      .Concat(RoutesWithoutGrant.Select(route => (Method: route.Split(' ')[0],
        Path: Regex.Replace(route.Split(" api/")[1], @"\{\w+\}", foreign.ToString()), Body: NoticeBody(route))))
      .ToArray();
    foreach (var (method, path, body) in routes)
    {
      await Answers(NoticeRequired, admin.SendAsync(new HttpMethod(method), "/api/" + path, body), $"T ohne Hinweis: {method} {path}");
      await Answers(NoticeRequired, organizationAdmin.SendAsync(new HttpMethod(method), "/api/" + path, body), $"A ohne Hinweis: {method} {path}");
    }
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE id > {start} AND action NOT LIKE 'Auth.%'"),
      "ohne Hinweis kein Protokolleintrag");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM organization_access_grants WHERE user_id = {adminId}"), "ohne Hinweis keine Freigabe");

    // Die Passwortbestätigung kommt zuerst, der Hinweis selbst braucht sie nicht.
    var unconfirmed = await SignIn("t", confirmPassword: false);
    await Answers("403 PASSWORD_CONFIRMATION_REQUIRED", unconfirmed.GetAsync("/api/platform/organizations"), "erst das Passwort");
    var notice = await unconfirmed.GetAsync(NoticeRoute);
    Equal(200, notice.Status, "Hinweis ohne Passwortbestätigung");
    Equal("True", notice.Text("required"), "Hinweis erforderlich");
    Equal(await ScalarAsync("SELECT body FROM platform_legal_documents WHERE document_key = 'admin-hinweis'"), notice.Text("body"), "Hinweistext");
    Equal("True", (await (await SignIn("p")).GetAsync(NoticeRoute)).Text("required"), "andere Plattformrolle");
    await Answers(NoticeRequired, (await SignIn("p")).GetAsync("/api/platform/organizations"), "andere Plattformrolle gesperrt");

    // Ohne Adminrolle: keine Abfrage, kein Text, keine Bestätigung.
    foreach (var name in new[] { "v", "s", "x" })
    {
      var session = await SignIn(name);
      var response = await session.GetAsync(NoticeRoute);
      Equal("200 False ", $"{response.Status} {response.Text("required")} {response.Text("body")}", $"{name}: kein Hinweis");
      await Answers("403 ACCESS_DENIED", Acknowledge(session, await Revision(admin)), $"{name}: Bestätigen");
      await Answers("403 ACCESS_DENIED", session.GetAsync("/api/platform/organizations"), $"{name}: bisherige Prüfung");
    }
    await Answers("200", (await SignIn("v")).GetAsync(auditLog), "einzelnes Recht ohne Hinweis");
    using (var client = api.CreateClient())
    {
      Equal(401, (int)(await client.GetAsync(NoticeRoute)).StatusCode, "Hinweis ohne Anmeldung");
      Equal(404, (int)(await client.GetAsync("/api/public/legal/admin-hinweis")).StatusCode, "Hinweis nicht öffentlich");
      Equal(200, (int)(await client.GetAsync("/api/public/legal/impressum")).StatusCode, "Impressum öffentlich");
    }

    // Bestätigen, auch mit Doppelklick.
    var first = await Revision(admin);
    await Answers("400 INVALID_ADMIN_NOTICE", admin.PostAsync(NoticeRoute + "/acknowledge", new { }), "ohne Fassung");
    await Answers("409 ADMIN_NOTICE_CHANGED", Acknowledge(admin, first + 1), "künftige Fassung");
    Equal("0", await Count(adminId), "abgelehnte Bestätigung nicht gespeichert");
    var clicks = await Task.WhenAll(Acknowledge(admin, first), Acknowledge(admin, first));
    Equal("204 204", string.Join(' ', clicks.Select(click => click.Status)), "Doppelklick");
    var acknowledged = $"SELECT CONCAT(COUNT(*), ' ', MAX(acknowledged_at)) FROM admin_notice_acknowledgements WHERE user_id = {adminId}";
    var stored = await ScalarAsync(acknowledged);
    await Answers("204", Acknowledge(admin, first), "erneut bestätigen");
    Equal(stored, await ScalarAsync(acknowledged), "eine Bestätigung mit dem ersten Zeitpunkt");
    Equal("False", (await admin.GetAsync(NoticeRoute)).Text("required"), "nach der Bestätigung");
    await Answers("200", admin.GetAsync("/api/platform/organizations"), "T frei");
    await Answers("200", unconfirmed.GetAsync(NoticeRoute), "gilt für das Konto, nicht die Sitzung");
    await Answers(NoticeRequired, organizationAdmin.GetAsync(members), "gilt nur für das eigene Konto");
    await Answers("204", Acknowledge(organizationAdmin, first), "A bestätigt");
    await Answers("200", organizationAdmin.GetAsync(members), "A frei");

    // Der Tool-Admin ändert den Text; danach fragt der Hinweis alle neu, auch ihn selbst.
    const string edit = "/api/platform/content/legal/admin-hinweis";
    var content = (await admin.GetAsync("/api/platform/content")).Body.GetProperty("documents").EnumerateArray()
      .Single(document => document.GetProperty("key").GetString() == "admin-hinweis");
    Equal(first, content.GetProperty("revision").GetUInt32(), "Hinweis in den Inhalten");
    await Answers("403 ACCESS_DENIED", organizationAdmin.SendAsync(HttpMethod.Put, edit, new { body = "Neu", expectedRevision = first }), "A darf nicht ändern");
    await Answers("200", admin.SendAsync(HttpMethod.Put, edit, new { body = content.GetProperty("body").GetString(), expectedRevision = first }), "unveränderter Text");
    await Answers("200", admin.GetAsync("/api/platform/organizations"), "unveränderter Text fragt nicht neu");
    await Answers("200", admin.SendAsync(HttpMethod.Put, edit, new { body = "Neue Fassung", expectedRevision = first }), "T ändert den Text");
    await Answers(NoticeRequired, admin.GetAsync("/api/platform/organizations"), "T nach der Änderung");
    await Answers(NoticeRequired, organizationAdmin.GetAsync(members), "A nach der Änderung");
    await Answers("409 ADMIN_NOTICE_CHANGED", Acknowledge(organizationAdmin, first), "alte Fassung");
    await Answers(NoticeRequired, organizationAdmin.GetAsync(members), "alte Fassung gibt nichts frei");
    Equal("Neue Fassung", (await organizationAdmin.GetAsync(NoticeRoute)).Text("body"), "neuer Text");
    await Answers("204", Acknowledge(organizationAdmin, first + 1), "neue Fassung");
    await Answers("200", organizationAdmin.GetAsync(members), "A wieder frei");

    // Neu vergebene Adminrolle in einer laufenden Sitzung.
    var viewer = await SignIn("v");
    await Answers("200", viewer.GetAsync(auditLog), "vor der Adminrolle");
    await ExecuteAsync($"""
      INSERT INTO organization_member_roles (organization_id, user_id, role_id)
      SELECT organization_id, {viewerId}, id FROM roles WHERE organization_id = {organization} AND role_key = 'OrganizationAdmin'
      """);
    await Answers(NoticeRequired, viewer.GetAsync(auditLog), "neue Adminrolle");
    await Answers("204", Acknowledge(viewer, first + 1), "neue Adminrolle bestätigt");
    await Answers("200", viewer.GetAsync(auditLog), "neue Adminrolle frei");
  }
}
