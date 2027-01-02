using System.Globalization;
using System.Text.Json;
using Backend.Services;

namespace OrganizationAccessSmoke;

// Scanner, Schadensmeldungen und Logbuch: zurückgeben, melden, beheben und rückgängig machen.
internal static partial class Smoke
{
  private sealed record ScannerWorld(string Action, string Material, JsonElement Return, JsonElement Damage);

  private const string ScannerCode = "SCAN-BEIL";

  private static void CheckScannerAreas()
  {
    const string root = "api/organizations/{organizationId}";
    foreach (var (route, area) in new[]
    {
      ("scanner/actions", "scanner"), ("scanner/actions/{actionId}/open-items", "scanner"), ("scanner/returns/{returnId}/undo", "scanner"),
      ("damages/{damageId}/undo", "damages"), ("materials/{materialId}/logs/{entryId}/flags", "material"),
      ("actions/{actionId}/materials", "actions"),
    })
      Equal(area, OrganizationAccessPolicy.Area($"{root}/{route}"), $"Bereich von {route}");
  }

  // Eine laufende Aktion mit gebuchtem Material, dazu eine Rückgabe und eine Meldung eines echten Mitglieds.
  private static async Task<ScannerWorld> SeedScannerAsync(TemporaryWorld world)
  {
    var (session, foreign) = (world.OrganizationAdmin, world.Foreign);
    var action = await CreateActionAsync(session, foreign, "Scannerlager");
    await ExecuteAsync($"UPDATE actions SET start_date = UTC_DATE() - INTERVAL 2 DAY, end_date = UTC_DATE() + INTERVAL 2 DAY WHERE id = {action}");
    var material = (await session.PostAsync(Organization(foreign, "materials"), MaterialBody("Beil"))).Text("id") ?? "0";
    await ExecuteAsync($"UPDATE materials SET qr_code = '{ScannerCode}' WHERE id = {material}");
    await ExecuteAsync($"INSERT INTO action_material_items (organization_id, action_id, material_id, quantity) VALUES ({foreign}, {action}, {material}, 1)");
    var returned = await ReturnAsync(session, foreign, material, "Im Lager");
    var damage = await ReportAsync(session, foreign, material);
    return new ScannerWorld(action, material, returned, damage);
  }

  private static async Task<JsonElement> ReturnAsync(ApiSession session, ulong organization, string material, string status)
  {
    var scanned = await session.GetAsync(Organization(organization, $"scanner/lookup?code={ScannerCode}"));
    Equal("200", Outcome(scanned), "Code nachschlagen");
    var response = await session.PostAsync(Organization(organization, "scanner/returns"), new
    {
      materialId = uint.Parse(material, CultureInfo.InvariantCulture), materialRevision = scanned.Body.GetProperty("revision").GetUInt32(), status,
    });
    Equal("201", Outcome(response), $"Rückgabe mit Zustand {status}");
    return response.Body.GetProperty("returnEntry");
  }

  private static async Task<JsonElement> ReportAsync(ApiSession session, ulong organization, string material)
  {
    var response = await session.PostAsync(Organization(organization, "damages"), new
    {
      materialId = uint.Parse(material, CultureInfo.InvariantCulture), title = "Stiel", description = "Stiel locker",
      materialStatus = "Beschädigt", updateMaterialStatus = false,
    });
    Equal("201", Outcome(response), "Schaden melden");
    return response.Body;
  }

  private static Task<ApiResponse> UndoAsync(ApiSession session, ulong organization, string path, JsonElement entry) =>
    session.PostAsync(Organization(organization, $"{path}/{Field(entry, "id")}/undo"), new { expectedRevision = entry.GetProperty("revision").GetUInt32() });

  private static async Task RefusesScannerAsync(TemporaryWorld world, ScannerWorld scanner, string name)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    Task<string> State() => ScalarAsync($"""
      SELECT CONCAT_WS('|',
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', status, ':', quantity ORDER BY id) AS CHAR) FROM materials WHERE organization_id = {foreign}),
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM material_returns WHERE organization_id = {foreign}),
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM damage_reports WHERE organization_id = {foreign}),
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM material_log_entries WHERE organization_id = {foreign}),
        (SELECT CAST(COUNT(*) AS CHAR) FROM audit_logs WHERE organization_id = {foreign} AND {AccessEntries}))
      """);
    var before = await State();
    var entry = await ScalarAsync($"SELECT MAX(id) FROM material_log_entries WHERE damage_report_id = {Field(scanner.Damage, "id")}");
    var log = Organization(foreign, $"materials/{scanner.Material}/logs");
    foreach (var (path, response) in new[]
    {
      ("scanner/actions", await admin.GetAsync(Organization(foreign, "scanner/actions"))),
      ("open-items", await admin.GetAsync(Organization(foreign, $"scanner/actions/{scanner.Action}/open-items"))),
      ("returns/undo", await UndoAsync(admin, foreign, "scanner/returns", scanner.Return)),
      ("damages/undo", await UndoAsync(admin, foreign, "damages", scanner.Damage)),
      ("logs", await admin.GetAsync(log)),
      ("logs/flags", await admin.SendAsync(HttpMethod.Patch, $"{log}/{entry}/flags?revision=1", new { isResolved = true })),
      ("logs löschen", await admin.DeleteAsync($"{log}/{entry}?revision=1")),
    })
      Equal(Denied, Outcome(response), $"{name}: {path}");
    Equal(before, await State(), $"{name}: Scanner unverändert und ohne Zugriffseintrag");
  }

  // Liefert eine eigene Rückgabe und Meldung: Nach dem Ende kann nur der fehlende Zutritt das Rückgängigmachen verhindern.
  private static async Task<ScannerWorld> CheckTemporaryScannerAsync(TemporaryWorld world, ScannerWorld scanner)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var last = await ScalarAsync("SELECT MAX(id) FROM audit_logs");
    await admin.DeleteAsync(GrantRoute(foreign));
    await StartAsync(admin, foreign);

    // Das Mitglied hat das Beil schon zurückgebracht; ohne diese Rückgabe ist es wieder offen.
    Equal("200", Outcome(await UndoAsync(world.OrganizationAdmin, foreign, "scanner/returns", scanner.Return)), "Mitglied nimmt eigene Rückgabe zurück");
    var actions = Items(await admin.GetAsync(Organization(foreign, "scanner/actions")));
    Equal("Scannerlager 0/1", string.Join(", ", actions.Select(item => $"{Field(item, "title")} {Field(item, "returned")}/{Field(item, "total")}")), "offene Aktionen");
    var open = Items(await admin.GetAsync(Organization(foreign, $"scanner/actions/{scanner.Action}/open-items")));
    Equal("Beil", string.Join(", ", open.Select(item => Field(item, "name"))), "offenes Material");

    var first = await ReturnAsync(admin, foreign, scanner.Material, "Im Lager");
    Equal("200", Outcome(await UndoAsync(admin, foreign, "scanner/returns", first)), "eigene Rückgabe zurücknehmen");
    var report = await ReportAsync(admin, foreign, scanner.Material);
    Equal("204", Outcome(await UndoAsync(admin, foreign, "damages", report)), "eigene Meldung zurücknehmen");
    Equal(Denied, Outcome(await UndoAsync(admin, foreign, "damages", scanner.Damage)), "fremde Meldung bleibt");

    // Ein Mangel aus der Rückgabe steht im Logbuch und lässt sich dort beheben.
    var defect = await ReturnAsync(admin, foreign, scanner.Material, "Defekt");
    var log = Organization(foreign, $"materials/{scanner.Material}/logs");
    var entry = (await admin.GetAsync(log)).Body.GetProperty("entries").EnumerateArray().First(item => Field(item, "materialStatus") == "Defekt");
    Equal(world.AdminId.ToString(CultureInfo.InvariantCulture), await ScalarAsync($"SELECT author_user_id FROM material_log_entries WHERE id = {Field(entry, "id")}"), "Logbucheintrag der Person");
    var resolved = await admin.SendAsync(HttpMethod.Patch, $"{log}/{Field(entry, "id")}/flags?revision={Field(entry, "revision")}", new { isResolved = true });
    Equal("200", Outcome(resolved), "Mangel im Logbuch beheben");
    Equal("resolved", await ScalarAsync($"SELECT repair_status FROM damage_reports WHERE id = {Field(defect, "damageReportId")}"), "Meldung ist behoben");
    Equal("204", Outcome(await admin.DeleteAsync($"{log}/{Field(entry, "id")}?revision={Field(resolved.Body, "revision")}")), "Logbucheintrag löschen");

    const string root = "api/organizations/{organizationId}";
    var (returnUndo, damageUndo) = ($"change {root}/scanner/returns/{{returnId}}/undo", $"change {root}/damages/{{damageId}}/undo");
    var logEntry = $"{root}/materials/{{materialId}}/logs/{{entryId}}";
    Equal(string.Join('\n',
      $"read {root}/scanner/actions -", $"read {root}/scanner/actions/{{actionId}}/open-items {scanner.Action}",
      $"read {root}/scanner/lookup -", $"change {root}/scanner/returns -", $"{returnUndo} {Field(first, "id")}",
      $"change {root}/damages -", $"{damageUndo} {Field(report, "id")}", $"{damageUndo} {Field(scanner.Damage, "id")}",
      $"change {root}/scanner/returns -", $"read {root}/materials/{{materialId}}/logs {scanner.Material}",
      $"change {logEntry}/flags {Field(entry, "id")}", $"delete {logEntry} {Field(entry, "id")}"), await ScalarAsync($"""
      SELECT GROUP_CONCAT(CONCAT_WS(' ', SUBSTRING_INDEX(action, '.', -1), JSON_VALUE(details, '$.route'), COALESCE(target_id, '-')) ORDER BY id SEPARATOR '\n')
      FROM audit_logs WHERE id > {last} AND organization_id = {foreign} AND {AccessEntries}
      """), "Scanner und Logbuch im Protokoll");

    return scanner with
    {
      Return = await ReturnAsync(admin, foreign, scanner.Material, "Im Lager"), Damage = await ReportAsync(admin, foreign, scanner.Material),
    };
  }
}
