using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace OrganizationAccessSmoke;

// Dateien: erlaubte Inhalte, Größen, Auslieferung und Rechte an Planer- und Aktionsanhängen.
internal static partial class Smoke
{
  private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];
  private static readonly byte[] Zip = [0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0];

  private static object FileBody(string fileName, string? contentType, byte[] content) =>
    new { fileName, contentType, contentBase64 = Convert.ToBase64String(content) };

  private static async Task CheckUploadsAsync()
  {
    await using var api = new TestApi(connectionString);
    var (own, foreign) = (await api.SeedOrganizationAsync("datei-eigene"), await api.SeedOrganizationAsync("datei-fremde"));
    foreach (var (email, organization, isAdmin) in new[]
      { ("datei-a@example.org", own, true), ("datei-m@example.org", own, false), ("datei-f@example.org", foreign, true), ("datei-x@example.org", own, false) })
      await api.SeedMembershipAsync(organization, await api.SeedUserAsync(email), organizationAdmin: isAdmin);
    await GrantAllPermissionsAsync(own);
    await GrantAllPermissionsAsync(foreign);
    var admin = await api.SignInAsync("datei-a@example.org");
    var member = await api.SignInAsync("datei-m@example.org");
    var outsider = await api.SignInAsync("datei-f@example.org");

    var action = await CreateActionAsync(admin, own, "Dateien");
    var otherAction = await CreateActionAsync(admin, own, "Andere Aktion");
    var foreignAction = await CreateActionAsync(outsider, foreign, "Fremde Aktion");
    async Task<string> BlockAsync(ApiSession session, ulong organization, string target) =>
      Field((await session.PostAsync(Organization(organization, $"actions/{target}/planner/blocks"), BlockBody())).Body, "id");
    var (block, otherBlock) = (await BlockAsync(admin, own, action), await BlockAsync(admin, own, action));
    var foreignBlock = await BlockAsync(outsider, foreign, foreignAction);
    string Files(ulong organization, string target, string id) => Organization(organization, $"actions/{target}/planner/blocks/{id}/attachments");
    var files = Files(own, action, block);
    var actionFiles = Organization(own, $"actions/{action}/attachments");

    // Inhalt, angegebener Typ und Größe
    var problems = new List<string>();
    foreach (var path in new[] { files, actionFiles })
    {
      foreach (var (expected, body) in new (string, object)[]
      {
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.svg", "image/svg+xml", "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"/>"u8.ToArray())),
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.html", "text/html", "<script>alert(1)</script>"u8.ToArray())),
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.xml", "application/xml", "<x/>"u8.ToArray())),
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.exe", "application/octet-stream", "MZ"u8.ToArray())),
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.png", "image/png; charset=text/html", Png)),
        ("400 UNSUPPORTED_ATTACHMENT_TYPE", FileBody("x.js", null, "alert(1)"u8.ToArray())),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.png", "image/png", "<script>alert(1)</script>"u8.ToArray())),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.pdf", "application/pdf", Png)),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.jpg", "image/jpeg", Png)),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.webp", "image/webp", "RIFF0000WAVE"u8.ToArray())),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "MZ"u8.ToArray())),
        ("400 INVALID_ATTACHMENT_CONTENT", FileBody("x.doc", "application/msword", "<html>"u8.ToArray())),
        ("400 INVALID_ATTACHMENT", FileBody("leer.pdf", "application/pdf", [])),
        ("400 INVALID_ATTACHMENT", new { fileName = "x.pdf", contentType = "application/pdf", contentBase64 = "kein base64!" }),
        ("400 INVALID_ACTION_INPUT", FileBody("x\r\nSet-Cookie: a=b.pdf", "application/pdf", "%PDF-1"u8.ToArray())),
        ("413 ATTACHMENT_TOO_LARGE", FileBody("gross.png", "image/png", [.. Png, .. new byte[5 * 1024 * 1024]])),
      })
      {
        var outcome = Outcome(await admin.PostAsync(path, body));
        if (outcome != expected) problems.Add($"{path} {JsonSerializer.Serialize(body)[..60]}: {outcome} statt {expected}");
      }
      foreach (var url in new[] { "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "//example.org", "ftp://example.org", "http://" })
      {
        var outcome = (await admin.PostAsync(path + "/links", new { url, name = "x", title = "x" })).Status;
        if (outcome != 400) problems.Add($"{path} Link {url}: {outcome}");
      }
    }
    Equal("", string.Join("\n  ", problems), "unzulässige Dateien und Links");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM action_planner_block_attachments WHERE organization_id = {own}"), "nichts gespeichert");

    // Auslieferung: Bilder und PDF direkt, alles andere nur als Download ohne Skripte
    async Task<(string Id, string Header)> RoundTripAsync(string path, string name, string type, byte[] content)
    {
      var created = await admin.PostAsync(path, FileBody(name, type, content));
      Equal("201", Outcome(created), $"Upload {name}");
      var id = Field(created.Body.TryGetProperty("attachment", out var attachment) ? attachment : created.Body, "id");
      using var response = await admin.Client.GetAsync($"{path}/{id}");
      Equal(Convert.ToHexString(content), Convert.ToHexString(await response.Content.ReadAsByteArrayAsync()), $"Inhalt {name}");
      var headers = response.Content.Headers;
      string Value(string key) => response.Headers.TryGetValues(key, out var values) ? string.Join(",", values) : "-";
      return (id, $"{(int)response.StatusCode} {headers.ContentType} {headers.ContentDisposition?.DispositionType} {Value("X-Content-Type-Options")} {Value("Content-Security-Policy")} {(response.Headers.CacheControl?.NoStore == true ? "no-store" : "-")}");
    }
    string attachmentId = "";
    foreach (var path in new[] { files, actionFiles })
    {
      (var id, var header) = await RoundTripAsync(path, "../../plan\"ä.pdf", "application/pdf", "%PDF-1.4 Plan"u8.ToArray());
      if (path == files) attachmentId = id;
      Equal("200 application/pdf inline nosniff - no-store", header, "PDF direkt anzeigen");
      Equal("200 text/csv attachment nosniff sandbox no-store", (await RoundTripAsync(path, "x.csv", "text/csv", "<script>alert(1)</script>"u8.ToArray())).Header, "Text nur als Download");
      Equal("200 application/vnd.oasis.opendocument.text attachment nosniff sandbox no-store",
        (await RoundTripAsync(path, "x.odt", "application/vnd.oasis.opendocument.text", Zip)).Header, "Office nur als Download");
    }
    Equal("planä.pdf", await ScalarAsync($"SELECT file_name FROM action_planner_block_attachments WHERE id = {attachmentId}"), "Dateiname ohne Pfad und Anführungszeichen");

    // Rechte: fremde Organisation, fremde Aktion, fremder Block und Mitglieder ohne Zugang zur Aktion
    var file = FileBody("x.png", "image/png", Png);
    var link = new { url = "https://example.org", title = "x" };
    Task<string> State() => ScalarAsync("SELECT GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) FROM action_planner_block_attachments");
    var before = await State();
    foreach (var (session, path, expected, name) in new[]
    {
      (outsider, files, "403", "fremde Organisation"),
      (outsider, Files(foreign, action, block), "404", "fremde Aktion unter eigener Organisation"),
      (outsider, Files(foreign, foreignAction, block), "404", "fremder Block unter eigener Aktion"),
      (member, files, "403", "Mitglied ohne Zugang zur Aktion"),
      (admin, Files(own, otherAction, block), "404", "Block einer anderen Aktion"),
    })
    {
      foreach (var (step, response) in new[]
      {
        ("Hochladen", await session.PostAsync(path, file)), ("Link", await session.PostAsync(path + "/links", link)),
        ("Herunterladen", await session.GetAsync($"{path}/{attachmentId}")), ("Löschen", await session.DeleteAsync($"{path}/{attachmentId}?revision=1")),
      })
        Equal(expected, response.Status.ToString(), $"{name}: {step}");
    }
    foreach (var (session, path) in new[] { (admin, Files(own, action, otherBlock)), (outsider, Files(foreign, foreignAction, foreignBlock)) })
    {
      Equal(404, (await session.GetAsync($"{path}/{attachmentId}")).Status, "Anhang eines anderen Blocks: Herunterladen");
      Equal(404, (await session.DeleteAsync($"{path}/{attachmentId}?revision=1")).Status, "Anhang eines anderen Blocks: Löschen");
    }
    using (var anonymous = api.CreateClient())
      Equal(401, (int)(await anonymous.GetAsync($"{files}/{attachmentId}")).StatusCode, "ohne Anmeldung");
    Equal(before, await State(), "abgelehnte Zugriffe ändern nichts");

    // Löschen: nur mit aktueller Version, danach auch mit bekannter ID nicht mehr abrufbar
    Equal(409, (await admin.DeleteAsync($"{files}/{attachmentId}?revision=9")).Status, "veraltete Version");
    Equal(200, (await admin.DeleteAsync($"{files}/{attachmentId}?revision=1")).Status, "Löschen mit Recht");
    Equal(404, (await admin.GetAsync($"{files}/{attachmentId}")).Status, "gelöschter Anhang");
    var remaining = await admin.PostAsync(files, file);
    var remainingId = Field(remaining.Body.GetProperty("attachment"), "id");
    Equal(200, (await admin.Client.GetAsync($"{files}/{remainingId}")).IsSuccessStatusCode ? 200 : 0, "Anhang vor dem Löschen des Blocks");
    var revision = await ScalarAsync($"SELECT revision FROM action_planner_blocks WHERE id = {block}");
    await admin.DeleteAsync(Organization(own, $"actions/{action}/planner/blocks/{block}?revision={revision}"));
    Equal(404, (await admin.GetAsync($"{files}/{remainingId}")).Status, "Anhang eines gelöschten Blocks");
    Equal(404, (await admin.PostAsync(files, file)).Status, "Hochladen in gelöschten Block");

    await CheckPhotosAsync(admin, own);
  }

  // Fotos im Logbuch, an Meldungen und in Rezepten sowie das Organisationsbild
  private static async Task CheckPhotosAsync(ApiSession session, ulong organization)
  {
    var material = Field((await session.PostAsync(Organization(organization, "materials"), MaterialBody("Beil"))).Body, "id");
    var entry = Field((await session.PostAsync(Organization(organization, $"materials/{material}/logs"), new { entryType = "note", body = "Foto" })).Body, "id");
    var svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"/>"u8.ToArray();
    foreach (var (contentType, content, name) in new[]
      { ("image/svg+xml", svg, "SVG"), ("image/png", svg, "SVG als PNG"), ("image/gif", "GIF89a"u8.ToArray(), "GIF"), ("image/png", new byte[5 * 1024 * 1024 + 1], "zu groß") })
    {
      var base64 = Convert.ToBase64String(content);
      var log = await session.PostAsync(Organization(organization, $"materials/{material}/logs/{entry}/photo"), new { fileName = "x.png", contentType, base64Data = base64 });
      var damage = await session.PostAsync(Organization(organization, "damages"), new
      {
        materialId = uint.Parse(material), title = "Riss", description = "x", materialStatus = "Beschädigt", updateMaterialStatus = false,
        photos = new[] { new { fileName = "x.png", contentType, base64Data = base64 } },
      });
      var recipe = await session.PostAsync(Organization(organization, "cookbook/recipes"), new
        { name = "Suppe", category = "Hauptgericht", dietForm = "Vegan", portions = 4, imageDataUrl = $"data:{contentType};base64,{base64}" });
      Equal(true, log.Status is 400 or 413, $"Logbuchfoto {name}: {log.Status}");
      Equal(true, damage.Status is 400 or 413, $"Schadensfoto {name}: {damage.Status}");
      Equal("400 INVALID_RECIPE_IMAGE", Outcome(recipe), $"Rezeptbild {name}");
    }
    Equal("400 INVALID_ORGANIZATION_LOGO", Outcome(await session.SendAsync(HttpMethod.Put, Organization(organization, "logo"),
      new { logoPngBase64 = Convert.ToBase64String(Png), expectedLogoKey = (string?)null })), "Organisationsbild nur als vollständiges PNG");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM damage_reports WHERE organization_id = {organization}"), "keine Meldung mit unzulässigem Foto");

    var photo = await session.PostAsync(Organization(organization, $"materials/{material}/logs/{entry}/photo"),
      new { fileName = "x.png", contentType = "image/png", base64Data = Convert.ToBase64String(Png) });
    Equal("200", Outcome(photo), "gültiges Logbuchfoto");
    var photoId = await ScalarAsync($"SELECT MAX(id) FROM material_log_photos WHERE organization_id = {organization}");
    using var response = await session.Client.GetAsync(Organization(organization, $"materials/{material}/logs/photos/{photoId}"));
    Equal("200 image/png nosniff", $"{(int)response.StatusCode} {response.Content.Headers.ContentType} {string.Join(",", response.Headers.GetValues("X-Content-Type-Options"))}", "Logbuchfoto ausliefern");
  }

  // Am echten Webserver: zu große Anfragen enden mit 413, bevor sie verarbeitet werden.
  private static async Task CheckRequestSizesAsync()
  {
    await using var api = new TestApi(connectionString);
    using var client = api.StartWebServer();
    // Erst die Antwort auf die Kopfzeilen abwarten: Lehnt der Server mitten im Senden ab, bricht sonst die Verbindung ab.
    client.DefaultRequestHeaders.ExpectContinue = true;
    client.DefaultRequestHeaders.Add("Origin", FrontendOrigin);
    await api.SeedUserAsync("groesse-a@example.org");

    async Task<int> LoginAsync(int padding)
    {
      using var response = await client.PostAsJsonAsync("/api/auth/login", new { email = "groesse-a@example.org", password = "falsch", padding = new string('x', padding) });
      return (int)response.StatusCode;
    }
    Equal(401, await LoginAsync(1_000), "Anmeldung in üblicher Größe");
    Equal(413, await LoginAsync(100_000), "Anmeldung: zu große Anfrage ohne Konto");

    using var signIn = await client.PostAsJsonAsync("/api/auth/login", new { email = "groesse-a@example.org", password = TestApi.Password });
    client.DefaultRequestHeaders.Add("Cookie", string.Join("; ", signIn.Headers.GetValues("Set-Cookie").Select(cookie => cookie.Split(';')[0])));
    async Task<int> UploadAsync(int bytes)
    {
      using var content = new StringContent($"{{\"fileName\":\"x.png\",\"contentType\":\"image/png\",\"contentBase64\":\"{Convert.ToBase64String(new byte[bytes])}\"}}", Encoding.UTF8, "application/json");
      using var response = await client.PostAsync("/api/organizations/1/actions/1/attachments", content);
      return (int)response.StatusCode;
    }
    // Die höhere Grenze einzelner Endpunkte gilt weiter: 5 MB scheitern erst am Inhalt.
    Equal(400, await UploadAsync(5 * 1024 * 1024), "Anhang mit 5 MB wird gelesen");
    Equal(413, await UploadAsync(7 * 1024 * 1024), "Anhang über der Anfragegrenze");

    // Der Webserver selbst verrät auch bei kaputten Anfragen nichts.
    using var broken = await client.PostAsync("/api/auth/login", new StringContent("{\"email\":[", Encoding.UTF8, "application/json"));
    var text = await broken.Content.ReadAsStringAsync();
    Equal("400/-", $"{(int)broken.StatusCode}/{Leaks.FirstOrDefault(part => text.Contains(part, StringComparison.Ordinal)) ?? "-"}", "kaputtes JSON");
  }
}
