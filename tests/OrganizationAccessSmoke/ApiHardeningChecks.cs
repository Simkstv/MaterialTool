using System.Net;
using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace OrganizationAccessSmoke;

// Eingaben, Fehlerantworten, Herkunft, CORS, Anfragegrenzen und Protokollinhalte gegen das echte Backend.
internal static partial class Smoke
{
  private const string FrontendOrigin = "https://localhost";
  private const string ForeignOrigin = "https://boese.example.org";

  private static async Task CheckApiHardeningAsync()
  {
    await using var api = new TestApi(connectionString);
    var adminId = await api.SeedUserAsync("haertung-t@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("haertung-a@example.org");
    var organization = await api.SeedOrganizationAsync("haertung");
    await api.SeedMembershipAsync(organization, adminId);
    await api.SeedMembershipAsync(organization, organizationAdminId, organizationAdmin: true);
    await GrantAllPermissionsAsync(organization);
    await ExecuteAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({organization}, 'Mitglied', 'Mitglied')");
    var admin = await api.SignInAsync("haertung-t@example.org");
    var session = await api.SignInAsync("haertung-a@example.org");

    await CheckOriginAsync(api, session, organization);
    await CheckCorsAsync(api);
    await CheckFailedSignInLogAsync(admin);
    await CheckHostileRequestsAsync(api, admin, session, organization);
    await CheckHostileFieldsAsync(session, organization);
    await CheckSqlTextAsync(session, organization);
    await CheckFileHeadersAsync(api, admin, session, organization);
    await CheckAuditWithoutSecretsAsync();
  }

  // Schreibende Anfragen brauchen genau die Herkunft des Frontends, auch mit gültigem Sitzungscookie.
  private static async Task CheckOriginAsync(TestApi api, ApiSession session, ulong organization)
  {
    async Task<int> SendAsync(HttpMethod method, string path, string? origin, HttpContent? content = null)
    {
      using var request = new HttpRequestMessage(method, path) { Content = content };
      session.Client.DefaultRequestHeaders.Remove("Origin");
      if (origin is not null) request.Headers.TryAddWithoutValidation("Origin", origin);
      try
      {
        using var response = await session.Client.SendAsync(request);
        return (int)response.StatusCode;
      }
      finally { session.Client.DefaultRequestHeaders.Add("Origin", FrontendOrigin); }
    }

    var material = Organization(organization, "materials");
    HttpContent Body() => new StringContent(JsonSerializer.Serialize(MaterialBody("Herkunft")), Encoding.UTF8, "application/json");
    foreach (var origin in new string?[]
      { null, "", "null", ForeignOrigin, "http://localhost", "https://localhost:444", "https://localhost.example.org", "https://localhost/", "https://localhost, https://localhost" })
    {
      Equal(403, await SendAsync(HttpMethod.Post, material, origin, Body()), $"POST mit Origin {origin ?? "(fehlt)"}");
      Equal(403, await SendAsync(HttpMethod.Put, material + "/1?revision=1", origin, Body()), $"PUT mit Origin {origin ?? "(fehlt)"}");
      Equal(403, await SendAsync(HttpMethod.Patch, material, origin, Body()), $"PATCH mit Origin {origin ?? "(fehlt)"}");
      Equal(403, await SendAsync(HttpMethod.Delete, material + "/1?revision=1", origin), $"DELETE mit Origin {origin ?? "(fehlt)"}");
    }
    Equal(403, await SendAsync(HttpMethod.Post, "/API" + material[4..], ForeignOrigin, Body()), "Großschreibung im Pfad");
    Equal(403, await SendAsync(HttpMethod.Post, "/api/auth/logout", null), "fremde Seite meldet niemanden ab");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM materials WHERE organization_id = {organization}"), "nichts angelegt");

    // Ein Formular einer fremden Seite kann kein JSON senden; selbst mit richtiger Herkunft wird es nicht gelesen.
    Equal(415, await SendAsync(HttpMethod.Post, material, FrontendOrigin,
      new StringContent(JsonSerializer.Serialize(MaterialBody("Formular")), Encoding.UTF8, "text/plain")), "nur JSON");
    Equal(201, await SendAsync(HttpMethod.Post, material, FrontendOrigin, Body()), "eigene Herkunft");
    Equal(200, await SendAsync(HttpMethod.Get, material, ForeignOrigin), "Lesen ändert nichts, CORS verbirgt die Antwort");

    var routes = api.Services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items;
    Equal("", string.Join(", ", routes.Select(action => action.AttributeRouteInfo?.Template ?? "?")
      .Where(route => !route.StartsWith("api/", StringComparison.Ordinal))), "Endpunkte außerhalb der Herkunftsprüfung");
  }

  private static async Task CheckCorsAsync(TestApi api)
  {
    using var client = api.CreateClient();
    async Task<HttpResponseMessage> PreflightAsync(string origin, string method, string headers)
    {
      using var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/me");
      request.Headers.Add("Origin", origin);
      request.Headers.Add("Access-Control-Request-Method", method);
      request.Headers.Add("Access-Control-Request-Headers", headers);
      return await client.SendAsync(request);
    }
    static string Header(HttpResponseMessage response, string name) =>
      response.Headers.TryGetValues("Access-Control-Allow-" + name, out var values) ? string.Join(",", values) : "-";

    using var own = await PreflightAsync(FrontendOrigin, "PUT", "content-type,x-client-id");
    Equal(FrontendOrigin, Header(own, "Origin"), "CORS: eigene Herkunft");
    Equal("-", Header(own, "Credentials"), "CORS: keine Cookies von anderen Seiten");
    foreach (var method in new[] { "POST", "PUT", "PATCH", "DELETE" })
    {
      using var allowed = await PreflightAsync(FrontendOrigin, method, "content-type");
      Equal(true, Header(allowed, "Methods").Contains(method, StringComparison.Ordinal), $"CORS: {method} erlaubt");
    }
    using var header = await PreflightAsync(FrontendOrigin, "POST", "authorization,x-forwarded-for");
    Equal(false, Header(header, "Headers").Contains("x-forwarded-for", StringComparison.OrdinalIgnoreCase), "CORS: nur benötigte Kopfzeilen");
    using var trace = await PreflightAsync(FrontendOrigin, "TRACE", "content-type");
    Equal(false, Header(trace, "Methods").Contains("TRACE", StringComparison.Ordinal), "CORS: nur benötigte Methoden");
    foreach (var origin in new[] { ForeignOrigin, "null", "http://localhost" })
    {
      using var foreign = await PreflightAsync(origin, "POST", "content-type");
      Equal("-/-/-", $"{Header(foreign, "Origin")}/{Header(foreign, "Methods")}/{Header(foreign, "Headers")}", $"CORS: {origin}");
    }
  }

  private static readonly string[] HostileValues =
    ["0", "-1", "abc", "1.5", "18446744073709551615", "99999999999999999999999", "1' OR '1'='1", "1;DROP TABLE users", "%00", "%", "..%2F..%2Fetc%2Fpasswd", "\u202E\U0001F600", new('9', 2_000)];

  private static readonly string[] HostileBodies =
    ["", "null", "[]", "1", "\"x\"", "{", "{}", "{\"a\":1}{", "{\"revision\":-1}", "{\"revision\":1e999}", new string('[', 200), "{\"\u0000\":1}"];

  // Jeder Endpunkt: unpassende Werte enden mit einer 4xx-Antwort und verraten nichts über den Server.
  private static async Task CheckHostileRequestsAsync(TestApi api, ApiSession admin, ApiSession member, ulong organization)
  {
    // Live-Verbindungen enden nicht, das Abmelden beendet die Testsitzung, und E-Mail-Wege
    // sowie der zweite Faktor sind abgeschaltet und antworten deshalb mit 503.
    string[] skipped = ["api/organizations/{organizationId}/events", "api/auth/logout", "api/auth/2fa/", "api/auth/email-change/", "api/auth/password-reset/"];
    var actions = api.Services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
      .Where(action => !skipped.Any(route => action.AttributeRouteInfo!.Template!.StartsWith(route, StringComparison.Ordinal))).ToArray();
    Equal(true, actions.Length > 100, "alle Endpunkte gefunden");
    var problems = new SortedSet<string>(StringComparer.Ordinal);

    await Parallel.ForEachAsync(actions, InParallel, async (action, _) =>
    {
      var method = new HttpMethod(action.EndpointMetadata.OfType<HttpMethodMetadata>().Single().HttpMethods.Single());
      var template = action.AttributeRouteInfo!.Template!;
      string Fill(string value, bool realOrganization) => "/" + string.Join('/', template.Split('/').Select(segment =>
        !segment.StartsWith('{') ? segment : realOrganization && segment == "{organizationId}" ? organization.ToString() : value));
      var query = action.Parameters.Where(parameter => parameter.BindingInfo?.BindingSource == BindingSource.Query)
        .SelectMany(parameter => QueryNames(parameter.Name, parameter.ParameterType)).ToArray();
      var hasBody = action.Parameters.Any(parameter => parameter.BindingInfo?.BindingSource == BindingSource.Body);

      var session = template.StartsWith("api/platform/", StringComparison.Ordinal) ? admin : member;
      foreach (var value in HostileValues)
      {
        var escaped = value.Contains('%') ? value : Uri.EscapeDataString(value);
        // Ein Nullzeichen im Pfad lehnt schon der Webserver ab.
        if (value != "%00")
          foreach (var realOrganization in new[] { false, true })
            await ProbeAsync(session, method, Fill(escaped, realOrganization), hasBody ? "{}" : null, problems, template);
        foreach (var name in query)
          await ProbeAsync(session, method, Fill("4000000000", true) + $"?{name}={escaped}", hasBody ? "{}" : null, problems, $"{template}?{name}");
      }
      if (!hasBody) return;
      foreach (var body in HostileBodies)
        await ProbeAsync(session, method, Fill("4000000000", true) + "?revision=1", body, problems, $"{template} [{body[..Math.Min(body.Length, 12)]}]");
    });

    Equal("", string.Join("\n  ", problems), "unpassende Werte je Endpunkt");
  }

  private static IEnumerable<string> QueryNames(string name, Type type) =>
    type.IsClass && type != typeof(string) ? type.GetProperties().Select(property => property.Name) : [name];

  private static readonly ParallelOptions InParallel = new() { MaxDegreeOfParallelism = 4 };
  private static int probes;

  private static async Task ProbeAsync(
    ApiSession session, HttpMethod method, string path, string? body, SortedSet<string> problems, string name)
  {
    using var request = new HttpRequestMessage(method, path);
    if (body is not null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");
    // Jede Anfrage von einer anderen Adresse, damit die Login-Grenze nicht dazwischenkommt.
    var number = Interlocked.Increment(ref probes);
    request.Headers.Add("X-Forwarded-For", $"198.18.{number / 256 % 256}.{number % 256}");
    using var response = await session.Client.SendAsync(request);
    var status = (int)response.StatusCode;
    var text = status < 400 ? "" : await response.Content.ReadAsStringAsync();
    var leak = Leaks.FirstOrDefault(part => text.Contains(part, StringComparison.Ordinal));
    lock (problems)
    {
      if (status >= 500) problems.Add($"{status} {method} {name} {text}");
      if (leak is not null) problems.Add($"verrät „{leak}“: {method} {name} {text}");
    }
  }

  private static readonly string[] Leaks =
    ["Exception", "MySql", "SELECT ", "   at ", "Backend.", "System.", "backend\\\\", ".cs:", "StackTrace"];

  // Gültige Anfragen, in denen genau ein Feld unpassend ist: So kommen die Werte hinter die erste Prüfung.
  private static async Task CheckHostileFieldsAsync(ApiSession session, ulong organization)
  {
    var action = await CreateActionAsync(session, organization, "Härtung");
    var material = (await session.PostAsync(Organization(organization, "materials"), MaterialBody("Axt"))).Text("id") ?? "0";
    await ExecuteAsync($"UPDATE materials SET qr_code = 'HAERTUNG' WHERE id = {material}");
    var problems = new SortedSet<string>(StringComparer.Ordinal);
    var recipe = new
    {
      name = "Suppe", category = "Hauptgericht", dietForm = "Vegan", tags = new[] { "a" }, portions = 4, imageDataUrl = (string?)null,
      ingredients = new[] { new { name = "Wasser", amount = "1 l", category = "", type = "" } },
      steps = new[] { new { title = "Kochen", lines = new[] { new[] { new { text = "x" } } } } },
    };
    await Parallel.ForEachAsync(new (string Path, object Body)[]
    {
      ("materials", MaterialBody("Seil")),
      ("material-groups", GroupBody("Kiste", material)),
      ("material-presets", new { name = "Vorlage", category = "zelt", items = new[] { new { name = "Hering", amount = 2, isPool = false } } }),
      ($"materials/{material}/logs", new { entryType = "note", body = "Text", isImportant = false, materialStatus = (string?)null }),
      ("actions", ActionBody("Lager")),
      ($"actions/{action}/workgroups", new { name = "AK Test", icon = "tent", color = "blue", kind = "custom", position = 1 }),
      ($"actions/{action}/tasks", new { title = "Aufgabe", isDone = false, dueDate = "2027-07-01", workgroupId = (string?)null, assigneeUserId = (string?)null }),
      ($"actions/{action}/notes", new { title = "Notiz", body = "Text", isPinned = false }),
      ($"actions/{action}/materials", new { materialId = uint.Parse(material), quantity = 1, note = "", position = 1 }),
      ($"actions/{action}/planner/blocks", BlockBody()),
      ("cookbook/recipes", recipe),
      ("cookbook/custom-ingredients", new { name = "Curry", category = "Gewürze" }),
      ("cookbook/shopping-lists", new { actionKey = "frei", name = "Liste", portions = 4, recipeIds = Array.Empty<string>() }),
      ("master-data/locations", new { name = "Keller" }),
      ("damages", new { materialId = uint.Parse(material), title = "Riss", description = "x", materialStatus = "Beschädigt", updateMaterialStatus = false, photos = Array.Empty<object>() }),
      ("scanner/returns", new { materialId = uint.Parse(material), materialRevision = 1, status = "Im Lager" }),
      ("roles", new { name = "Rolle" }),
      ("users", new { firstName = "Neu", lastName = "Person", email = "haertung-neu@example.org", initialPassword = "kurz-aber-15-Zeichen" }),
    }, InParallel, async (entry, _) =>
    {
      var (path, body) = entry;
      // Ohne gültige Vorlage scheitert alles schon an der ersten Prüfung.
      var valid = await session.PostAsync(Organization(organization, path), body);
      lock (problems) if (valid.Status is not (200 or 201)) problems.Add($"{path}: gültige Vorlage abgelehnt: {valid.Status} {valid.Body}");
      var fields = JsonSerializer.SerializeToElement(body).EnumerateObject().ToArray();
      foreach (var field in fields)
        foreach (var value in HostileFieldValues)
        {
          var text = "{" + string.Join(",", fields.Select(item =>
            $"{JsonSerializer.Serialize(item.Name)}:{(item.Name == field.Name ? value : item.Value.GetRawText())}")) + "}";
          await ProbeAsync(session, HttpMethod.Post, Organization(organization, path), text, problems, $"{path} {field.Name}={value[..Math.Min(value.Length, 30)]}");
        }
    });
    Equal("", string.Join("\n  ", problems), "unpassende Werte je Feld");
  }

  private static object BlockBody(string title = "Block", string? notes = null) => new
  {
    blockDate = "2027-07-02", startMinutes = 600, endMinutes = 660, title, blockType = "Programm", notesHtml = notes, preferredCol = 0,
    peopleUserIds = Array.Empty<string>(), materials = Array.Empty<object>(), customMaterials = Array.Empty<object>(),
  };

  private static readonly string[] HostileFieldValues =
  [
    "null", "true", "-1", "0", "1.5", "4294967295", "4294967296", "18446744073709551615", "1e400", "\"\"", "\" \"", "\"\\u0000\"", "\"\\ud800\"",
    "\"' OR 1=1 -- \"", "\"2027-13-45\"", "\"9999-12-31\"", "[]", "[null]", "[1]", "[\"x\"]", "[{}]", "{}", $"\"{new string('ä', 5_000)}\"",
    $"\"{string.Concat(Enumerable.Repeat("\U0001F3D5", 80))}\"",
  ];

  // SQL-Zeichen bleiben Text, auch in Suche, Filtern und Listen mit dynamischen Platzhaltern.
  private static async Task CheckSqlTextAsync(ApiSession session, ulong organization)
  {
    const string name = "Topf'); DROP TABLE materials; -- \\ \" ` % _";
    var created = await session.PostAsync(Organization(organization, "materials"), MaterialBody(name));
    Equal("201", Outcome(created), "Material mit SQL-Zeichen");
    Equal(name, await ScalarAsync($"SELECT name FROM materials WHERE id = {created.Text("id")}"), "SQL-Zeichen unverändert");
    foreach (var (path, key) in new[] { ("audit-log", "search"), ("audit-log", "action"), ("users", "search"), ("damages", "repairStatus") })
      foreach (var value in new[] { "' OR 1=1 -- ", "%' UNION SELECT password_hash FROM users -- ", "\\", "x' AND SLEEP(3) -- " })
      {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var response = await session.GetAsync(Organization(organization, $"{path}?{key}={Uri.EscapeDataString(value)}"));
        Equal(true, response.Status is 200 or 400, $"{path}?{key}={value}: {response.Status}");
        Equal(true, watch.Elapsed < TimeSpan.FromSeconds(2.5), $"{path}?{key}={value}: keine Verzögerung");
        if (response.Status == 200 && response.Body.TryGetProperty(path == "users" ? "users" : "entries", out var rows))
          Equal(0, rows.GetArrayLength(), $"{path}?{key}={value}: kein Treffer");
      }
  }

  // Notizen kommen bereinigt zurück, das öffentliche SVG darf beim direkten Öffnen nichts ausführen.
  private static async Task CheckFileHeadersAsync(TestApi api, ApiSession admin, ApiSession session, ulong organization)
  {
    var action = await CreateActionAsync(session, organization, "Notizen");
    var block = await session.PostAsync(Organization(organization, $"actions/{action}/planner/blocks"),
      BlockBody("<img src=x onerror=alert(1)>", "<b>ok</b><img src=x onerror=alert(1)><script>alert(1)</script><a href=\"javascript:alert(1)\">x</a>"));
    Equal("201", Outcome(block), "Block mit HTML");
    Equal("<b>ok</b><a>x</a>", Field(block.Body, "notesHtml"), "Notiz beim Speichern bereinigt");
    // Auch ein Altbestand in der Datenbank verlässt den Server nur bereinigt.
    await ExecuteAsync($"UPDATE action_planner_blocks SET notes_html = '<i>alt</i><svg onload=alert(1)>' WHERE id = {Field(block.Body, "id")}");
    var planner = await session.GetAsync(Organization(organization, $"actions/{action}/planner"));
    Equal("<i>alt</i>", Field(planner.Body.GetProperty("blocks")[0], "notesHtml"), "Notiz beim Lesen bereinigt");

    const string svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\"><rect width=\"64\" height=\"64\"/></svg>";
    await ExecuteAsync($"UPDATE platform_branding SET favicon_svg = '{svg}' WHERE id = 1");
    using var client = api.CreateClient();
    using var image = await client.GetAsync("/api/public/branding/favicon");
    Equal("200 image/svg+xml", $"{(int)image.StatusCode} {image.Content.Headers.ContentType}", "öffentliches SVG");
    Equal("default-src 'none'; sandbox", image.Headers.GetValues("Content-Security-Policy").Single(), "SVG ohne Skripte");
    Equal("nosniff", image.Headers.GetValues("X-Content-Type-Options").Single(), "SVG: nosniff");
    await ExecuteAsync("UPDATE platform_branding SET favicon_svg = NULL WHERE id = 1");

    var branding = await admin.GetAsync("/api/platform/content/branding");
    Equal("200", Outcome(branding), "Branding lesen");
    Equal("404", ((int)(await client.GetAsync("/api/public/branding/login_svg")).StatusCode).ToString(), "nur bekannte Bilder");
    foreach (var path in new[] { "/openapi/v1.json", "/api/database/status", "/swagger" })
      Equal(false, (await admin.GetAsync(path)).Status == 200, $"in Produktion nicht erreichbar: {path}");
  }

  private static async Task CheckFailedSignInLogAsync(ApiSession admin)
  {
    Equal("400 INVALID_CURRENT_PASSWORD", Outcome(await admin.PostAsync("/api/auth/confirm-password", new { password = "Geheim-falsch-1" })), "falsche Bestätigung");
    Equal(401, (await admin.PostAsync("/api/auth/login", new { email = "haertung-a@example.org", password = "Geheim-falsch-2" })).Status, "falsche Anmeldung");
    foreach (var action in new[] { "Auth.login.success", "Auth.login.failed", "Auth.password.confirm.failed" })
      Equal(false, await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE action = '{action}'") == "0", $"protokolliert: {action}");
  }

  // Nach allen Prüfungen dieses Laufs: In keinem Eintrag steht ein Passwort, ein Hash oder ein Cookie.
  // Einige Testkonten haben nur „x“ als Hash, das kommt auch in harmlosen Einträgen vor.
  private static async Task CheckAuditWithoutSecretsAsync()
  {
    Equal("0", await ScalarAsync("""
      SELECT COUNT(*) FROM audit_logs
      WHERE details LIKE '%Passwort-2027%' OR details LIKE '%Geheim-falsch%' OR details LIKE '%kurz-aber-15%' OR details LIKE '%AQAAAA%'
        OR details LIKE '%password%' OR details LIKE '%vatiplani.session%'
        OR EXISTS (SELECT 1 FROM users u WHERE CHAR_LENGTH(u.password_hash) > 20 AND LOCATE(u.password_hash, audit_logs.details) > 0)
      """), "keine Geheimnisse im Protokoll");
  }

  // Eigener Server mit niedriger Grenze; die Zählung beginnt je Server neu.
  private static async Task CheckRequestLimitsAsync()
  {
    await using var api = new TestApi(connectionString, ("RateLimiting:RequestsPerMinute", "40"));
    await api.SeedUserAsync("grenze-a@example.org");
    await api.SeedUserAsync("grenze-b@example.org");
    var first = await api.SignInAsync("grenze-a@example.org", confirmPassword: false, acknowledgeNotice: false);
    var second = await api.SignInAsync("grenze-b@example.org", confirmPassword: false, acknowledgeNotice: false);

    async Task<int> FirstRefusalAsync(Func<Task<HttpStatusCode>> send, int limit)
    {
      for (var i = 1; i <= limit; i++)
        if (await send() == HttpStatusCode.TooManyRequests) return i;
      return 0;
    }
    async Task<HttpStatusCode> MeAsync(ApiSession session)
    {
      using var response = await session.Client.GetAsync("/api/auth/me");
      return response.StatusCode;
    }

    Equal(41, await FirstRefusalAsync(() => MeAsync(first), 60), "API: Grenze je Konto");
    Equal(HttpStatusCode.OK, await MeAsync(second), "API: anderes Konto frei");

    // Der Login zählt zusätzlich und enger; ohne übermittelte Client-IP gilt die gemeinsame Grenze.
    using var client = api.CreateClient();
    client.DefaultRequestHeaders.Add("Origin", FrontendOrigin);
    async Task<HttpStatusCode> LoginAsync()
    {
      using var response = await client.PostAsync("/api/auth/login", new StringContent("{\"email\":\"\",\"password\":\"\"}", Encoding.UTF8, "application/json"));
      return response.StatusCode;
    }
    // Zwei Anmeldungen oben zählen mit.
    Equal(119, await FirstRefusalAsync(LoginAsync, 140), "Login: Grenze je Client");
    Equal(HttpStatusCode.OK, await MeAsync(second), "Login-Grenze sperrt angemeldete Konten nicht");

    // Mit Client-IP zählt jeder Client für sich. Eine vorangestellte erfundene Adresse hilft nicht.
    var forged = 0;
    async Task<HttpStatusCode> LoginFromAsync(string address)
    {
      using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        { Content = new StringContent("{\"email\":\"\",\"password\":\"\"}", Encoding.UTF8, "application/json") };
      request.Headers.Add("X-Forwarded-For", address);
      using var response = await client.SendAsync(request);
      return response.StatusCode;
    }
    Equal(31, await FirstRefusalAsync(() => LoginFromAsync($"203.0.113.{++forged}, 198.51.100.7"), 40), "Login: Grenze je Client-IP");
    Equal(HttpStatusCode.BadRequest, await LoginFromAsync("198.51.100.8"), "Login: andere Client-IP frei");
  }
}
