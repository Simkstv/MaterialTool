using System.Globalization;
using System.Text.Json;
using Backend.Services;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using MySqlConnector;

namespace OrganizationAccessSmoke;

// Mit laufender Freigabe arbeitet ein Tool-Admin in der fremden Organisation wie ein Organisations-Admin.
internal static partial class Smoke
{
  private const string AccessEntries = "action IN ('OrganizationAccess.read', 'OrganizationAccess.change', 'OrganizationAccess.delete')";
  private const string EventsRoute = "GET api/organizations/{organizationId}/events";

  private static async Task CheckTemporaryAccessAsync()
  {
    await using var api = new TestApi(connectionString);
    CheckLoggedAreas(api);
    CheckScannerAreas();

    // T ist Tool-Admin und nur Mitglied in „own“. A leitet „foreign“ und „second“, M ist dort einfaches Mitglied.
    var adminId = await api.SeedUserAsync("temp-t@example.org", platformAdmin: true);
    var organizationAdminId = await api.SeedUserAsync("temp-a@example.org");
    var memberId = await api.SeedUserAsync("temp-m@example.org");
    var own = await api.SeedOrganizationAsync("temp-eigene");
    var foreign = await api.SeedOrganizationAsync("temp-fremde");
    var second = await api.SeedOrganizationAsync("temp-zweite");
    await api.SeedMembershipAsync(own, adminId);
    foreach (var organization in new[] { foreign, second })
    {
      await api.SeedMembershipAsync(organization, organizationAdminId, organizationAdmin: true);
      await GrantAllPermissionsAsync(organization);
    }
    await api.SeedMembershipAsync(foreign, memberId);
    var memberRole = await InsertAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({foreign}, 'Mitglied', 'Mitglied')");
    await ExecuteAsync($"INSERT INTO role_permissions (role_id, permission_id) SELECT {memberRole}, id FROM permissions WHERE permission_key = 'Material.view'");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({foreign}, {memberId}, {memberRole})");

    var admin = await api.SignInAsync("temp-t@example.org");
    var organizationAdmin = await api.SignInAsync("temp-a@example.org");
    var member = await api.SignInAsync("temp-m@example.org");
    var world = new TemporaryWorld(api, admin, organizationAdmin, adminId, organizationAdminId, memberId, foreign, second);

    var action = await CreateActionAsync(organizationAdmin, foreign, "Sommerlager");
    var paths = ReadPaths(action);
    var people = await PeopleAsync(world, action);

    var material = (await organizationAdmin.PostAsync(Organization(foreign, "materials"), MaterialBody("Zelt"))).Text("id") ?? "0";
    var group = (await organizationAdmin.PostAsync(Organization(foreign, "material-groups"), GroupBody("Zeltset", material))).Text("id") ?? "0";
    Equal(true, material != "0" && group != "0", "Material und Gruppe angelegt");
    // Erst jetzt: Mit dem ersten Material ist das Inventarkürzel in /me gesperrt.
    var organizationAdminMe = await MembershipAsync(organizationAdmin, foreign);
    var memberMe = await MembershipAsync(member, foreign);

    // Ohne Freigabe bleibt alles zu, und nichts davon steht im Protokoll.
    await RefusesAsync(world, action, material, group, "ohne Freigabe");
    var scanner = await SeedScannerAsync(world);
    await RefusesScannerAsync(world, scanner, "ohne Freigabe");
    await CheckLogoWithoutGrantAsync(world);
    await ReadsAsync(world, paths, 403, "ohne Freigabe");
    Equal(403, await admin.StreamStatusAsync(Organization(foreign, "events")), "ohne Freigabe: Live-Updates");
    Equal("fehlt", await MembershipAsync(admin, foreign), "ohne Freigabe nicht in /me");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE organization_id = {foreign} AND action LIKE 'OrganizationAccess.%'"),
      "ohne Freigabe kein Eintrag");

    await StartAsync(admin, foreign);
    // Der Herzschlag der Live-Verbindung prüft alle 25 Sekunden; er läuft neben den übrigen Prüfungen.
    var streamOrganization = await api.SeedOrganizationAsync("temp-live");
    await StartAsync(admin, streamOrganization);
    var stream = await admin.OpenStreamAsync(Organization(streamOrganization, "events"));
    await admin.DeleteAsync(GrantRoute(streamOrganization));
    var streamEnded = stream.WaitForEndAsync(TimeSpan.FromSeconds(35));

    await ReadsAsync(world, paths, 200, "mit Freigabe");
    Equal(200, await admin.StreamStatusAsync(Organization(foreign, "events")), "mit Freigabe: Live-Updates");
    Equal(200, await admin.StreamStatusAsync(Organization(foreign, $"events?actionId={action}")), "mit Freigabe: Live-Updates der Aktion");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE details LIKE '%/events%'"), "Live-Verbindung ohne Eintrag");
    await ReadsAsync(world, paths, 403, "andere Organisation", second);

    await CheckMaterialReadsAndUploadAsync(world, action, material, group);
    await CheckTemporaryMembershipAsync(world, organizationAdminMe, memberMe, member);
    await CheckTemporaryPeopleAsync(world, action, people);
    await CheckTemporaryContentAsync(world, paths);
    await CheckTemporaryHistoryAsync(world);
    await CheckTemporaryLogAsync(world, organizationAdmin, action);
    await CheckReadTargetsAsync(world, action, material);
    var ownScans = await CheckTemporaryScannerAsync(world, scanner);
    await CheckTemporaryEndAsync(world, paths, async current =>
    {
      await RefusesAsync(current, action, material, group, "nach dem Beenden");
      await RefusesScannerAsync(current, ownScans, "nach dem Beenden");
    });
    await CheckGrantDuringRequestAsync(world);

    Equal(true, await streamEnded, "Live-Verbindung endet nach dem Beenden der Freigabe");
    stream.Dispose();
  }

  private sealed record TemporaryWorld(TestApi Api, ApiSession Admin, ApiSession OrganizationAdmin,
    ulong AdminId, ulong OrganizationAdminId, ulong MemberId, ulong Foreign, ulong Second);

  private static string Organization(ulong organization, string path) => $"/api/organizations/{organization}/{path}";

  // Jede Route der Organisation landet in einem benannten Bereich der Historie.
  private static void CheckLoggedAreas(TestApi api)
  {
    var routes = api.Services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
      .Select(action => action.EndpointMetadata.OfType<Microsoft.AspNetCore.Routing.HttpMethodMetadata>().Single().HttpMethods.Single()
        + " " + action.AttributeRouteInfo!.Template)
      .Where(route => route.Contains(" api/organizations/{organizationId}", StringComparison.Ordinal) && route != EventsRoute)
      .ToArray();
    Equal(true, routes.Length > 80, "Routen der Organisation gefunden");
    Equal("", string.Join(", ", routes.Where(route => OrganizationAccessPolicy.Area(route[(route.IndexOf(' ') + 1)..]) == "other")),
      "Routen ohne Bereich in der Historie");
  }

  private static Task GrantAllPermissionsAsync(ulong organization) => ExecuteAsync($"""
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id FROM roles r JOIN permissions p ON p.scope = 'Organization'
    WHERE r.organization_id = {organization} AND r.role_key = 'OrganizationAdmin'
    """);

  private static async Task<string> StartAsync(ApiSession admin, ulong organization, int minutes = 30)
  {
    var response = await admin.PostAsync(GrantRoute(organization), new { reason = ValidReason, minutes });
    Equal(201, response.Status, $"Freigabe für {organization}");
    return response.Text("id") ?? "0";
  }

  private static object ActionBody(string title, uint? revision = null, object[]? participants = null) => new
  {
    title, startDate = "2027-07-01", endDate = "2027-07-08", scope = "Stamm", icon = "tent", color = "blue", revision,
    participantMembers = participants ?? [],
  };

  private static async Task<string> CreateActionAsync(ApiSession session, ulong organization, string title)
  {
    var response = await session.PostAsync(Organization(organization, "actions"), ActionBody(title));
    Equal("201", Outcome(response), $"Aktion anlegen: {title}");
    return response.Text("id") ?? "0";
  }

  private static object MaterialBody(string name) => new
  {
    name, category = "zelt", location = "Keller", quantity = 1, status = "Im Lager",
  };

  // Ein Lesezugriff je Modul. Alle antworten bei vorhandenem Recht mit 200.
  private static string[] ReadPaths(string action) =>
  [
    "materials", "material-groups", "material-presets", "cookbook/recipes", "cookbook/custom-ingredients", "cookbook/shopping-lists",
    "cookbook/shopping-quick-access", "actions", $"actions/{action}", $"actions/{action}/tasks",
    $"actions/{action}/attachments", $"actions/{action}/planner", $"actions/{action}/planner/people", "scanner/returns", "scanner/actions",
    $"scanner/actions/{action}/open-items", "damages",
    "tasks", "news", "master-data/locations/suggestions", "master-data/locations",
  ];

  private static async Task ReadsAsync(TemporaryWorld world, string[] paths, int expected, string name, ulong? organization = null)
  {
    foreach (var path in paths)
      Equal(expected, (await world.Admin.GetAsync(Organization(organization ?? world.Foreign, path))).Status, $"{name}: {path}");
  }

  private static object GroupBody(string name, string material) => new
  {
    name, category = "zelt", isLocked = false, items = new[] { new { materialId = uint.Parse(material, CultureInfo.InvariantCulture), amount = 1 } },
  };

  private static string[] MaterialReadPaths(string material, string group) =>
  [
    $"materials/{material}/history", $"materials/{material}/logs",
    $"material-groups/{group}/bookings", $"material-groups/{group}/history", $"material-groups/{group}/logs",
  ];

  // Vorhandene Ziele und gültige Angaben: Nur der fehlende Zutritt kann der Grund der Ablehnung sein.
  private static async Task RefusesAsync(TemporaryWorld world, string action, string material, string group, string name)
  {
    var foreign = world.Foreign;
    Task<string> State() => ScalarAsync($"""
      SELECT CONCAT_WS('|',
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM materials WHERE organization_id = {foreign}),
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM material_groups WHERE organization_id = {foreign}),
        (SELECT CAST(GROUP_CONCAT(id, ':', revision, ':', archived_at IS NULL ORDER BY id) AS CHAR) FROM actions WHERE organization_id = {foreign}),
        (SELECT CAST(COUNT(*) AS CHAR) FROM audit_logs WHERE organization_id = {foreign} AND {AccessEntries}))
      """);
    var before = await State();
    foreach (var path in MaterialReadPaths(material, group).Concat([$"actions/{action}/join-code", "scanner/lookup?code=MT-1"]))
      Equal(Denied, Outcome(await world.Admin.GetAsync(Organization(foreign, path))), $"{name}: {path}");
    foreach (var (method, path, body) in new (string, string, object?)[]
    {
      ("POST", "news/seen", new { }), ("POST", $"actions/{action}/join", new { code = "ABCDEFGH" }),
      ("POST", "materials", MaterialBody("Verboten")), ("PUT", $"materials/{material}?revision=1", MaterialBody("Verboten")),
      ("DELETE", $"materials/{material}?revision=1", null),
      ("POST", "material-groups", GroupBody("Verboten", material)), ("DELETE", $"material-groups/{group}?revision=1", null),
      ("POST", "actions", ActionBody("Verboten")), ("PUT", $"actions/{action}", ActionBody("Verboten", 1)), ("DELETE", $"actions/{action}?revision=1", null),
      ("POST", $"actions/{action}/tasks", new { title = "Verboten", isDone = false }), ("POST", $"actions/{action}/attachments", Upload),
      ("POST", $"materials/{material}/logs", new { entryType = "note", body = "Verboten" }),
      ("POST", "cookbook/custom-ingredients", new { name = "Verboten" }),
    })
      Equal(Denied, Outcome(await world.Admin.SendAsync(new HttpMethod(method), Organization(foreign, path), body)), $"{name}: {method} {path}");
    Equal(before, await State(), $"{name}: nichts geändert und kein Zugriffseintrag");
  }

  private static readonly object Upload = new
  {
    fileName = "plan.pdf", contentType = "application/pdf", contentBase64 = Convert.ToBase64String("%PDF-1.4 Lagerplan"u8),
  };

  // Das Logo dürfen Tool-Admins auch ohne Freigabe sehen; die Organisationsliste zeigt es.
  private static async Task CheckLogoWithoutGrantAsync(TemporaryWorld world)
  {
    await ExecuteAsync($"INSERT INTO organization_logos (organization_id, png_data) VALUES ({world.Foreign}, x'89504E47')");
    await ExecuteAsync($"UPDATE organizations SET logo_key = CONCAT('upload-', id) WHERE id = {world.Foreign}");
    Equal(200, (await world.Admin.GetAsync(Organization(world.Foreign, "logo"))).Status, "ohne Freigabe: Logo");
    await ExecuteAsync($"UPDATE organizations SET logo_key = NULL WHERE id = {world.Foreign}");
  }

  private static async Task CheckMaterialReadsAndUploadAsync(TemporaryWorld world, string action, string material, string group)
  {
    foreach (var path in MaterialReadPaths(material, group))
      Equal(200, (await world.Admin.GetAsync(Organization(world.Foreign, path))).Status, $"mit Freigabe: {path}");
    Equal("404", (await world.Admin.GetAsync(Organization(world.Foreign, "scanner/lookup?code=MT-999999"))).Status.ToString(CultureInfo.InvariantCulture),
      "mit Freigabe: unbekannter Code");

    var files = Organization(world.Foreign, $"actions/{action}/attachments");
    var uploaded = await world.Admin.PostAsync(files, Upload);
    Equal("201", Outcome(uploaded), "mit Freigabe hochladen");
    Equal(200, (await world.OrganizationAdmin.GetAsync($"{files}/{uploaded.Text("id")}")).Status, "hochgeladene Datei bleibt lesbar");
    Equal("1", await ScalarAsync($"""
      SELECT COUNT(*) FROM audit_logs WHERE organization_id = {world.Foreign} AND action = 'OrganizationAccess.change'
        AND target_id = '{action}' AND JSON_VALUE(details, '$.route') LIKE '%/attachments'
      """), "Hochladen im Protokoll");
  }

  // Ohne ID in der Route nennt das Ziel die Filter mit fester Bedeutung, nie freien Text.
  private static async Task CheckReadTargetsAsync(TemporaryWorld world, string action, string material)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var last = await ScalarAsync("SELECT MAX(id) FROM audit_logs");
    await admin.DeleteAsync(GrantRoute(foreign));
    await StartAsync(admin, foreign);
    foreach (var path in new[]
    {
      "damages", $"damages?materialId={material}", $"damages?materialId={material}", $"damages?actionId={action}",
      $"damages?materialId={material}&actionId={action}&repairStatus=open", "damages?beforeId=424242", $"scanner/returns?actionId={action}",
      $"cookbook/shopping-lists?actionKey={action}", "cookbook/shopping-lists?actionKey=geheim-424242", $"actions/{action}/attachments?blockId=424242",
    })
      await admin.GetAsync(Organization(foreign, path));
    Equal(string.Join(" / ", "damages -", $"damages {material} (Material)", $"damages {action} (Aktion)",
      $"damages {material} (Material), {action} (Aktion)", $"returns {action} (Aktion)", $"shopping-lists {action} (Aktion)", "shopping-lists -",
      $"attachments {action}"), await ScalarAsync($"""
      SELECT GROUP_CONCAT(CONCAT(SUBSTRING_INDEX(JSON_VALUE(details, '$.route'), '/', -1), ' ', COALESCE(target_id, '-')) ORDER BY id SEPARATOR ' / ')
      FROM audit_logs WHERE id > {last} AND organization_id = {foreign} AND {AccessEntries}
      """), "Ziele aus den Filtern");
  }

  // Die Freigabe entsteht, während eine Anfrage schon läuft: Die Zeilensperre hält die Anfrage genau
  // zwischen Filter und Zutrittsprüfung fest. Ohne Eintrag darf sie nicht durchkommen.
  private static async Task CheckGrantDuringRequestAsync(TemporaryWorld world)
  {
    var organization = await world.Api.SeedOrganizationAsync("temp-wettlauf");
    await world.Api.SeedMembershipAsync(organization, world.OrganizationAdminId, organizationAdmin: true);
    await GrantAllPermissionsAsync(organization);

    await using var connection = await OpenAsync();
    await using var transaction = await connection.BeginTransactionAsync();
    await using (var hold = new MySqlCommand($"SELECT id FROM organizations WHERE id = {organization} FOR UPDATE", connection, transaction))
      await hold.ExecuteScalarAsync();

    var request = world.Admin.PostAsync(Organization(organization, "materials"), MaterialBody("Unbemerkt"));
    // Entweder ist die Anfrage schon abgelehnt, oder sie wartet an der Sperre.
    while (!request.IsCompleted && await ScalarAsync("""
      SELECT COUNT(*) FROM information_schema.PROCESSLIST
      WHERE DB = DATABASE() AND ID <> CONNECTION_ID() AND INFO LIKE '%FROM organizations%FOR UPDATE%'
      """) == "0")
      await Task.Delay(20);

    await using (var grant = new MySqlCommand($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES ({organization}, {world.AdminId}, '{ValidReason}', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) + INTERVAL 30 MINUTE)
      """, connection, transaction))
      await grant.ExecuteNonQueryAsync();
    await transaction.CommitAsync();

    Equal(Denied, Outcome(await request), "Freigabe während der Anfrage");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM materials WHERE organization_id = {organization}"), "nichts ohne Eintrag angelegt");
    Equal("201", Outcome(await world.Admin.PostAsync(Organization(organization, "materials"), MaterialBody("Bemerkt"))), "nächste Anfrage mit Freigabe");
  }

  // Der Eintrag der Organisation in /me ohne die Restzeit, oder „fehlt“.
  private static async Task<string> MembershipAsync(ApiSession session, ulong organization)
  {
    var item = await FindMembershipAsync(session, organization);
    return item.ValueKind == JsonValueKind.Undefined ? "fehlt"
      : string.Join('|', item.EnumerateObject().Where(part => part.Name != "temporaryAccessSeconds").Select(part => part.ToString()));
  }

  private static async Task<JsonElement> FindMembershipAsync(ApiSession session, ulong organization) =>
    (await session.GetAsync("/api/auth/me")).Body.GetProperty("user").GetProperty("organizations").EnumerateArray()
      .FirstOrDefault(item => item.GetProperty("id").GetString() == organization.ToString(CultureInfo.InvariantCulture));

  private static async Task CheckTemporaryMembershipAsync(
    TemporaryWorld world, string organizationAdminMe, string memberMe, ApiSession member)
  {
    var mine = await FindMembershipAsync(world.Admin, world.Foreign);
    var seconds = mine.GetProperty("temporaryAccessSeconds").GetInt32();
    Equal(true, seconds is > 1700 and <= 1800, $"Restzeit in Sekunden ({seconds})");
    // Genau die Angaben des Organisations-Admins: Rolle, Rechte und Module.
    Equal(organizationAdminMe, await MembershipAsync(world.Admin, world.Foreign), "temporäre Mitgliedschaft in /me");
    Equal("""["OrganizationAdmin"]""", mine.GetProperty("roles").ToString(), "temporäre Rolle");
    Equal("fehlt", await MembershipAsync(world.Admin, world.Second), "Organisation ohne Freigabe nicht in /me");
    Equal(2, (await world.Admin.GetAsync("/api/auth/me")).Body.GetProperty("user").GetProperty("organizations").GetArrayLength(),
      "eigene und temporäre Organisation");

    foreach (var (session, before, name) in new[] { (world.OrganizationAdmin, organizationAdminMe, "Organisations-Admin"), (member, memberMe, "Mitglied") })
    {
      Equal(before, await MembershipAsync(session, world.Foreign), $"{name}: /me unverändert");
      Equal(JsonValueKind.Null, (await FindMembershipAsync(session, world.Foreign)).GetProperty("temporaryAccessSeconds").ValueKind,
        $"{name}: echte Mitgliedschaft ohne Restzeit");
    }
    Equal(200, (await member.GetAsync(Organization(world.Foreign, "materials"))).Status, "Mitglied liest Material");
    Equal(403, (await member.PostAsync(Organization(world.Foreign, "materials"), MaterialBody("Topf"))).Status, "Mitglied legt kein Material an");
    Equal(403, (await member.GetAsync(Organization(world.Foreign, "cookbook/recipes"))).Status, "Mitglied ohne Kochbuchrecht");

    // Eine gesperrte Mitgliedschaft ist keine: Die Freigabe zählt trotzdem.
    await ExecuteAsync($"INSERT INTO organization_members (organization_id, user_id, status) VALUES ({world.Second}, {world.AdminId}, 'suspended')");
    Equal(403, (await world.Admin.GetAsync(Organization(world.Second, "actions"))).Status, "gesperrte Mitgliedschaft ohne Freigabe");
    await StartAsync(world.Admin, world.Second);
    Equal(200, (await world.Admin.GetAsync(Organization(world.Second, "actions"))).Status, "gesperrte Mitgliedschaft mit Freigabe");
    await world.Admin.DeleteAsync(GrantRoute(world.Second));
    await ExecuteAsync($"DELETE FROM organization_members WHERE organization_id = {world.Second} AND user_id = {world.AdminId}");
  }

  // Wer in der Organisation als Person auftaucht, gesehen vom Organisations-Admin.
  private static async Task<string> PeopleAsync(TemporaryWorld world, string action)
  {
    var lists = new List<string>();
    foreach (var (path, property) in new[] { ("users", "items"), ($"actions/{action}", "organizationMembers"), ($"actions/{action}/planner/people", "") })
    {
      var body = (await world.OrganizationAdmin.GetAsync(Organization(world.Foreign, path))).Body;
      var items = property.Length == 0 ? body : body.GetProperty(property);
      lists.Add(string.Join(',', items.EnumerateArray().Select(item => Field(item, "id")).Order(StringComparer.Ordinal)));
    }
    var role = await ScalarAsync($"SELECT id FROM roles WHERE organization_id = {world.Foreign} AND role_key = 'OrganizationAdmin'");
    lists.Add(string.Join(',', Items(await world.OrganizationAdmin.GetAsync(Organization(world.Foreign, $"roles/{role}/members"))).Select(item => Field(item, "id"))));
    return string.Join('|', lists);
  }

  private static async Task CheckTemporaryPeopleAsync(TemporaryWorld world, string action, string people)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var person = world.AdminId.ToString(CultureInfo.InvariantCulture);
    Equal(people, await PeopleAsync(world, action), "Mitglieder- und Personenlisten unverändert");
    Equal(false, people.Split(',', '|').Contains(person), "temporäre Person in keiner Liste");

    // Auch eine selbst angelegte Aktion macht die Person nicht zum Teil der Leitung.
    var created = (await admin.PostAsync(Organization(foreign, "actions"), ActionBody("Ohne Leitung"))).Body;
    var mine = Field(created, "id");
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM action_workgroup_members WHERE user_id = {person}"), "nicht in der AK-Leitung");
    Equal(world.OrganizationAdminId.ToString(CultureInfo.InvariantCulture),
      await ScalarAsync($"SELECT GROUP_CONCAT(user_id) FROM action_workgroup_members WHERE action_id = {action}"), "echtes Mitglied leitet seine Aktion");
    Equal("True", Field(created, "canManagePeople"), "verwaltet Personen der Aktion ohne Leitung");

    var invalid = "400 INVALID_ORGANIZATION_MEMBER";
    Equal(invalid, Outcome(await admin.PostAsync(Organization(foreign, $"actions/{mine}/tasks"),
      new { title = "Packen", isDone = false, assignedUserId = person })), "Aufgabe zuweisen");
    Equal(invalid, Outcome(await admin.SendAsync(HttpMethod.Put, Organization(foreign, $"actions/{mine}/people/{person}"), new { lead = true })),
      "sich selbst zur Leitung machen");
    Equal(invalid, Outcome(await admin.SendAsync(HttpMethod.Put, Organization(foreign, $"actions/{mine}/people/{person}"), new { lead = false })),
      "sich selbst aufnehmen");
    Equal(invalid, Outcome(await admin.PostAsync(Organization(foreign, $"actions/{mine}/workgroups"),
      new { name = "Küche", icon = "users", kind = "custom", memberIds = new[] { person } })), "sich selbst in einen Arbeitskreis eintragen");
    Equal(invalid, Outcome(await admin.PostAsync(Organization(foreign, "actions"),
      ActionBody("Mit mir", participants: [new { userId = person, name = "Test Person" }]))), "als Teilnehmende eintragen");

    var code = (await world.OrganizationAdmin.PostAsync(Organization(foreign, $"actions/{action}/join-code"), new { })).Text("code");
    Equal("403 TEMPORARY_ACCESS_CANNOT_JOIN", Outcome(await admin.PostAsync(Organization(foreign, $"actions/{action}/join"), new { code })),
      "mit gültigem Code beitreten");
    foreach (var isAdmin in new[] { false, true })
      Equal("409 SELF_ASSIGNMENT_BLOCKED", Outcome(await admin.PostAsync($"/api/platform/users/{person}/organizations/{foreign}", new { isAdmin })),
        "sich selbst eintragen");
    Equal("404 USER_NOT_FOUND", Outcome(await admin.SendAsync(HttpMethod.Put, Organization(foreign, $"users/{person}/roles"),
      new { roleIds = new[] { "1" }, expectedRoleIds = Array.Empty<string>() })), "sich selbst eine Rolle geben");
    Equal("0|0", await ScalarAsync($"""
      SELECT CONCAT_WS('|', CAST(COUNT(DISTINCT m.user_id) AS CHAR), CAST(COUNT(mr.role_id) AS CHAR))
      FROM organizations o
      LEFT JOIN organization_members m ON m.organization_id = o.id AND m.user_id = {person}
      LEFT JOIN organization_member_roles mr ON mr.organization_id = o.id AND mr.user_id = {person}
      WHERE o.id = {foreign}
      """), "keine Mitgliedschaft und keine Rolle gespeichert");

    // Trotz temporärem Zugriff ist A der letzte Organisations-Admin.
    Equal("409 USER_CONFLICT", Outcome(await admin.DeleteAsync(Organization(foreign, $"users/{world.OrganizationAdminId}"))), "letzter Admin: entfernen");
    Equal("409 USER_CONFLICT", Outcome(await admin.DeleteAsync($"/api/platform/users/{world.OrganizationAdminId}")), "letzter Admin: löschen");

    // Rollen gestaltet sonst nur, wer Organisations-Admin ist.
    Equal("201", Outcome(await admin.PostAsync(Organization(foreign, "roles"), new { name = "Zeltwart" })), "Rolle anlegen");
  }

  private static async Task CheckTemporaryContentAsync(TemporaryWorld world, string[] paths)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var action = (await admin.PostAsync(Organization(foreign, "actions"), ActionBody("Winterlager"))).Body;
    var actionPath = Organization(foreign, $"actions/{Field(action, "id")}");
    var changed = await admin.SendAsync(HttpMethod.Put, actionPath, ActionBody("Winterlager neu", 1));
    Equal("200 Winterlager neu", $"{Outcome(changed)} {changed.Text("title")}", "Aktion ändern");
    var removable = await CreateActionAsync(admin, foreign, "Irrtum");
    Equal("204", Outcome(await admin.DeleteAsync(Organization(foreign, $"actions/{removable}?revision=1"))), "Aktion löschen");

    async Task<string> CreateMaterial(string name)
    {
      var response = await admin.PostAsync(Organization(foreign, "materials"), MaterialBody(name));
      Equal("201", Outcome(response), $"Material anlegen: {name}");
      return response.Text("id") ?? "0";
    }
    var material = await CreateMaterial("Jurte");
    Equal("204", Outcome(await admin.SendAsync(HttpMethod.Put, Organization(foreign, $"materials/{material}?revision=1"), MaterialBody("Jurte neu"))), "Material ändern");
    var spare = await CreateMaterial("Kothe");
    Equal("204", Outcome(await admin.DeleteAsync(Organization(foreign, $"materials/{spare}?revision=1"))), "Material löschen");
    // Das Ziel steht auch bei 32-Bit-IDs im Protokoll.
    Equal("1", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = {world.AdminId} AND action = 'OrganizationAccess.delete' AND target_id = '{spare}'"),
      "gelöschtes Material als Ziel");

    // Abgeschaltete Module bleiben zu, alles andere bleibt offen.
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 3 WHERE id = {foreign}");
    foreach (var path in paths.Where(path => path.StartsWith("actions", StringComparison.Ordinal) || path.StartsWith("cookbook", StringComparison.Ordinal)))
      Equal("403 MODULE_DISABLED", Outcome(await admin.GetAsync(Organization(foreign, path))), $"abgeschaltetes Modul: {path}");
    Equal(200, (await admin.GetAsync(Organization(foreign, "materials"))).Status, "anderes Modul bleibt offen");
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 0 WHERE id = {foreign}");

    // Inhalte überdauern die Freigabe.
    await admin.DeleteAsync(GrantRoute(foreign));
    Equal(403, (await admin.GetAsync(actionPath)).Status, "eigene Aktion nach dem Beenden");
    Equal("Winterlager neu", (await world.OrganizationAdmin.GetAsync(actionPath)).Text("title"), "Aktion bleibt bestehen");
    Equal(true, (await world.OrganizationAdmin.GetAsync(Organization(foreign, "materials"))).Body.ToString().Contains("Jurte neu"), "Material bleibt bestehen");
    await StartAsync(admin, foreign);
  }

  // Historie und Meldungen über Zugriffe bleiben echten Organisations-Admins vorbehalten.
  private static async Task CheckTemporaryHistoryAsync(TemporaryWorld world)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var stranger = await world.Api.SeedUserAsync("temp-x@example.org", platformAdmin: true);
    var grant = await SeedGrantAsync(foreign, stranger, "1 DAY");
    Equal(Denied, Outcome(await admin.GetAsync(Organization(foreign, "access-history"))), "Zugriffe");
    Equal(Denied, Outcome(await admin.GetAsync(Organization(foreign, $"access-history/{grant}/activities"))), "Aktivitäten");
    static int AccessNews(ApiResponse response) => Items(response).Count(item => Field(item, "kind") == "access");
    Equal(0, AccessNews(await admin.GetAsync(Organization(foreign, "news"))), "keine Zugriffsmeldungen");
    Equal(true, AccessNews(await world.OrganizationAdmin.GetAsync(Organization(foreign, "news"))) > 0, "Organisations-Admin sieht Zugriffsmeldungen");

    var log = await admin.GetAsync(Organization(foreign, "audit-log?pageSize=100"));
    Equal("200 True False", $"{Outcome(log)} {Items(log).Length > 0} {Items(log).Any(item => Field(item, "action").StartsWith("OrganizationAccess", StringComparison.Ordinal))}",
      "Organisationsprotokoll ohne Zugriffe");
  }

  private static async Task CheckTemporaryLogAsync(TemporaryWorld world, ApiSession organizationAdmin, string action)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    var other = await CreateActionAsync(organizationAdmin, foreign, "Zweites Lager");
    await admin.DeleteAsync(GrantRoute(foreign));
    var grant = await StartAsync(admin, foreign);
    Task<string> Entries(string id) => ScalarAsync($"""
      SELECT COALESCE(GROUP_CONCAT(CONCAT_WS(' ', SUBSTRING_INDEX(action, '.', -1), JSON_VALUE(details, '$.route'), target_id) ORDER BY id SEPARATOR '|'), '')
      FROM audit_logs WHERE {AccessEntries} AND JSON_VALUE(details, '$.grantId') = '{id}'
      """);
    const string root = "api/organizations/{organizationId}";

    for (var i = 0; i < 2; i++) await admin.GetAsync(Organization(foreign, "actions"));
    for (var i = 0; i < 2; i++) await admin.GetAsync(Organization(foreign, $"actions/{action}"));
    await admin.GetAsync(Organization(foreign, $"actions/{other}"));
    Equal($"read {root}/actions|read {root}/actions/{{actionId}} {action}|read {root}/actions/{{actionId}} {other}", await Entries(grant),
      "Lesen einmal je Route und Ziel");

    await admin.PostAsync(Organization(foreign, "materials"), MaterialBody("Topf"));
    await admin.PostAsync(Organization(foreign, "materials"), MaterialBody("Topf"));
    Equal(2, (await Entries(grant)).Split('|').Count(entry => entry == $"change {root}/materials"), "jede Änderung einzeln");

    // Auch die schon bisher geschützten Bereiche und gleichzeitige Anfragen.
    for (var i = 0; i < 2; i++) await admin.GetAsync(Organization(foreign, $"users?search=Geheim{i}"));
    Equal(1, (await Entries(grant)).Split('|').Count(entry => entry == $"read {root}/users"), "Mitgliederliste einmal");
    foreach (var response in await Task.WhenAll(Enumerable.Range(0, 12).Select(_ => admin.GetAsync(Organization(foreign, "damages")))))
      Equal(200, response.Status, "gleichzeitiges Lesen");
    Equal(1, (await Entries(grant)).Split('|').Count(entry => entry == $"read {root}/damages"), "gleichzeitiges Lesen einmal");

    // Als gelesen markieren ändert nichts an der Organisation.
    for (var i = 0; i < 2; i++) Equal(204, (await admin.PostAsync(Organization(foreign, "news/seen"), new { })).Status, "Neuigkeiten gelesen");
    Equal($"read {root}/news/seen", string.Join('|', (await Entries(grant)).Split('|').Where(entry => entry.Contains("/news/seen"))),
      "Neuigkeiten gelesen ist Lesen");

    // Textschlüssel und Suchbegriffe stehen nirgends; das Ziel ist dann die Aktion.
    await admin.SendAsync(HttpMethod.Put, Organization(foreign, $"actions/{action}/auto-tasks/Geheim"), new { status = "done" });
    Equal(true, (await Entries(grant)).EndsWith($"|change {root}/actions/{{actionId}}/auto-tasks/{{taskKey}} {action}", StringComparison.Ordinal),
      "Ziel bei Textschlüssel");
    await admin.GetAsync(Organization(foreign, "scanner/lookup?code=Geheim"));
    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE organization_id = {foreign} AND {AccessEntries} AND CONCAT(details, COALESCE(target_id, '')) LIKE '%Geheim%'"),
      "keine Suchbegriffe");
    Equal("""["grantId", "method", "route"]""", await ScalarAsync($"""
      SELECT GROUP_CONCAT(DISTINCT JSON_KEYS(details)) FROM audit_logs
      WHERE {AccessEntries} AND JSON_VALUE(details, '$.grantId') = '{grant}'
      """), "nur die vereinbarten Angaben");

    await admin.DeleteAsync(GrantRoute(foreign));
    var next = await StartAsync(admin, foreign);
    await admin.GetAsync(Organization(foreign, "actions"));
    Equal($"read {root}/actions", await Entries(next), "neue Freigabe, neuer Eintrag");

    Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE {AccessEntries} AND actor_user_id IN ({world.OrganizationAdminId}, {world.MemberId})"),
      "echte Mitglieder ohne Zugriffseintrag");

    // Ohne Protokolleintrag läuft auch in den Modulen nichts.
    await ExecuteAsync($"""
      CREATE TRIGGER trg_smoke_temporary_log BEFORE INSERT ON audit_logs FOR EACH ROW
      BEGIN
        IF NEW.action LIKE 'OrganizationAccess.%' THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '{TestApi.ExpectedError}';
        END IF;
      END
      """);
    try
    {
      Equal(500, (await admin.PostAsync(Organization(foreign, "materials"), MaterialBody("Unprotokolliert"))).Status, "Ändern ohne Protokoll");
      Equal(500, (await admin.GetAsync(Organization(foreign, "tasks"))).Status, "Lesen ohne Protokoll");
    }
    finally
    {
      await ExecuteAsync("DROP TRIGGER trg_smoke_temporary_log");
    }
    Equal("0", await ScalarAsync("SELECT COUNT(*) FROM materials WHERE name = 'Unprotokolliert'"), "nichts angelegt");
    Equal(200, (await admin.GetAsync(Organization(foreign, "tasks"))).Status, "Lesen mit Protokoll");
  }

  private static async Task CheckTemporaryEndAsync(TemporaryWorld world, string[] paths, Func<TemporaryWorld, Task> refuses)
  {
    var (admin, foreign) = (world.Admin, world.Foreign);
    // Jede Voraussetzung zählt bei jeder Anfrage, obwohl die Freigabe weiterläuft.
    foreach (var (stop, restore, name) in new[]
    {
      ($"UPDATE organizations SET status = 'suspended' WHERE id = {foreign}", $"UPDATE organizations SET status = 'active' WHERE id = {foreign}", "gesperrte Organisation"),
      ($"DELETE FROM user_platform_roles WHERE user_id = {world.AdminId}",
        $"INSERT INTO user_platform_roles (user_id, role_id) SELECT {world.AdminId}, id FROM platform_roles WHERE role_key = 'PlatformAdmin' AND is_system = 1", "ohne PlatformAdmin"),
      ($"UPDATE users SET is_active = 0 WHERE id = {world.AdminId}", $"UPDATE users SET is_active = 1 WHERE id = {world.AdminId}", "gesperrtes Konto"),
    })
    {
      await ExecuteAsync(stop);
      foreach (var path in paths)
      {
        var status = (await admin.GetAsync(Organization(foreign, path))).Status;
        Equal(true, status is 401 or 403 or 404, $"{name}: {path} ({status})");
      }
      Equal(true, await admin.StreamStatusAsync(Organization(foreign, "events")) is 401 or 403, $"{name}: Live-Updates");
      Equal("0", await ScalarAsync($"SELECT COUNT(*) FROM active_organization_access WHERE user_id = {world.AdminId}"), $"{name}: kein Zugriff");
      await ExecuteAsync(restore);
      admin = await world.Api.SignInAsync("temp-t@example.org");
      Equal(200, (await admin.GetAsync(Organization(foreign, "actions"))).Status, $"{name}: danach wieder offen");
    }
    world = world with { Admin = admin };

    Equal(204, (await admin.DeleteAsync(GrantRoute(foreign))).Status, "Zugriff beenden");
    await ReadsAsync(world, paths, 403, "nach dem Beenden");
    await refuses(world);
    Equal(403, await admin.StreamStatusAsync(Organization(foreign, "events")), "nach dem Beenden: Live-Updates");
    Equal("fehlt", await MembershipAsync(admin, foreign), "nach dem Beenden nicht in /me");

    var expiring = await InsertAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES ({foreign}, {world.AdminId}, '{ValidReason}', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) + INTERVAL 4 SECOND)
      """);
    Equal(200, (await admin.GetAsync(Organization(foreign, "actions"))).Status, "kurz vor dem Ablauf");
    while (await ScalarAsync($"SELECT expires_at > UTC_TIMESTAMP(6) FROM organization_access_grants WHERE id = {expiring}") == "1")
      await Task.Delay(100);
    await ReadsAsync(world, paths, 403, "nach dem Ablauf");
    Equal("fehlt", await MembershipAsync(admin, foreign), "nach dem Ablauf nicht in /me");
  }
}
