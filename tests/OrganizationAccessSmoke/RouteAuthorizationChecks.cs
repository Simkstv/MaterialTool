using System.Globalization;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace OrganizationAccessSmoke;

// Jede Route verlangt Anmeldung, Zutritt zur Organisation und genau die im Katalog genannten Rechte.
internal static partial class Smoke
{
  // Bewusst ohne Anmeldung. Eine neue öffentliche Route muss hier stehen.
  private static readonly string[] PublicRoutes =
  [
    "GET api/auth/me", "GET api/auth/registration-organizations", "GET api/auth/registration-settings", "GET api/health",
    "GET api/public/branding", "GET api/public/branding/{kind}", "GET api/public/legal/{key}", "GET api/public/program-data",
    "POST api/auth/2fa/verify", "POST api/auth/email-change/confirm", "POST api/auth/login", "POST api/auth/logout",
    "POST api/auth/password-reset/confirm", "POST api/auth/password-reset/request", "POST api/auth/signup-requests",
  ];

  private sealed record Tenant(ulong Id, ulong AdminId, ulong MemberId, ApiSession Admin, ApiSession Member, Dictionary<string, string> Ids);

  private static async Task CheckRouteAuthorizationAsync()
  {
    await using var api = new TestApi(connectionString);
    await CheckAnonymousRoutesAsync(api);
    var own = await SeedTenantAsync(api, "mandant-a");
    var foreign = await SeedTenantAsync(api, "mandant-b");
    var routes = OrganizationRoutes(own.Ids);
    CheckCatalogCoverage(api, routes);

    await CheckForeignOrganizationAsync(own, foreign);
    await CheckForeignObjectsAsync(own, foreign, routes);
    await CheckForeignReferencesAsync(own, foreign);
    await CheckPlatformRoutesAsync(api, own);
    await CheckInactiveOrganizationAsync(own, routes);
    await CheckRequiredPermissionsAsync(own, routes);
  }

  private static string[] AllRoutes(TestApi api) => api.Services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
    .SelectMany(action => action.EndpointMetadata.OfType<HttpMethodMetadata>().SelectMany(data => data.HttpMethods)
      .Select(method => $"{method} {action.AttributeRouteInfo!.Template}"))
    .Distinct().Order(StringComparer.Ordinal).ToArray();

  // Geprüft wird das Verhalten, nicht das Attribut: ohne Cookie antwortet alles andere mit 401.
  private static async Task CheckAnonymousRoutesAsync(TestApi api)
  {
    var routes = AllRoutes(api);
    Equal("", string.Join(", ", PublicRoutes.Except(routes)), "öffentliche Routen, die es nicht mehr gibt");
    using var client = api.CreateClient();
    client.DefaultRequestHeaders.Add("Origin", "https://localhost");
    var anonymous = new ApiSession(client);
    foreach (var route in routes.Except(PublicRoutes))
    {
      var (method, template) = (route[..route.IndexOf(' ')], route[(route.IndexOf(' ') + 1)..]);
      var response = await anonymous.SendAsync(new HttpMethod(method), "/" + RouteParameter().Replace(template, "1"), method == "GET" ? null : new { });
      Equal(401, response.Status, $"ohne Anmeldung: {route}");
    }
  }

  private static void CheckCatalogCoverage(TestApi api, OrganizationRoute[] catalog)
  {
    const string root = "api/organizations/{organizationId}/";
    var actual = AllRoutes(api).Where(route => route.Contains(' ' + root, StringComparison.Ordinal)).Select(route => route.Replace(root, "")).ToArray();
    Equal("", string.Join(", ", actual.Except(catalog.Select(route => route.Name))), "Routen ohne Eintrag im Katalog");
    Equal("", string.Join(", ", catalog.Select(route => route.Name).Except(actual)), "Katalogeinträge ohne Route");
  }

  // Ein Admin und ein einfaches Mitglied mit je einem Objekt jeder Art. Das Mitglied hat die Aktion angelegt.
  private static async Task<Tenant> SeedTenantAsync(TestApi api, string slug)
  {
    var id = await api.SeedOrganizationAsync(slug);
    var adminId = await api.SeedUserAsync($"admin-{slug}@example.org");
    var memberId = await api.SeedUserAsync($"mitglied-{slug}@example.org");
    var victimId = await api.SeedUserAsync($"opfer-{slug}@example.org");
    await api.SeedMembershipAsync(id, adminId, organizationAdmin: true);
    await api.SeedMembershipAsync(id, memberId);
    await api.SeedMembershipAsync(id, victimId);
    await GrantAllPermissionsAsync(id);
    var memberRole = await InsertAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({id}, 'custom-pruefung', 'Prüfrolle')");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({id}, {memberId}, {memberRole})");
    await SetPermissionsAsync(memberRole, "1 = 1");
    var role = await InsertAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({id}, 'custom-wart', 'Wart')");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({id}, {victimId}, {role})");

    var admin = await api.SignInAsync($"admin-{slug}@example.org");
    var member = await api.SignInAsync($"mitglied-{slug}@example.org");
    var code = "CODE-" + slug.ToUpperInvariant();
    var ids = new Dictionary<string, string>
    {
      ["slug"] = slug, ["code"] = code, ["memberRole"] = memberRole.ToString(CultureInfo.InvariantCulture),
      ["victimId"] = victimId.ToString(CultureInfo.InvariantCulture), ["roleId"] = role.ToString(CultureInfo.InvariantCulture),
      ["taskKey"] = "print", ["date"] = "2027-07-02",
    };

    async Task Create(string path, object body)
    {
      var response = await member.PostAsync(Organization(id, path), body);
      Equal(true, response.Status is 200 or 201, $"{slug}: {path} anlegen ({response.Status} {response.Body})");
    }
    async Task Remember(string key, string table, string where = "1 = 1") =>
      ids[key] = await ScalarAsync($"SELECT MAX(id) FROM {table} WHERE organization_id = {id} AND {where}");

    await Create("materials", MaterialBody("Zelt"));
    await Remember("materialId", "materials");
    await Create("materials", MaterialBody("Plane"));
    await Remember("spareId", "materials");
    await ExecuteAsync($"UPDATE materials SET qr_code = '{code}', quantity = 5 WHERE id = {ids["materialId"]}");
    var photo = new { fileName = "foto.png", contentType = "image/png", base64Data = TinyPng };
    await Create($"materials/{ids["materialId"]}/logs", new { entryType = "note", body = $"Notiz {slug}", photo });
    await Remember("entryId", "material_log_entries");
    await Remember("photoId", "material_log_photos");
    await Create("material-groups", GroupBody("Zeltset", ids["materialId"]));
    await Remember("groupId", "material_groups");
    await Create($"material-groups/{ids["groupId"]}/logs", new { entryType = "note", body = $"Notiz {slug}", photo });
    await Remember("groupEntryId", "material_group_log_entries");
    await Remember("groupPhotoId", "material_group_log_photos");
    await Create("material-presets", new { name = "Vorlage", category = "zelt", items = new[] { new { name = "Hering", amount = 2 } } });
    await Remember("presetId", "material_presets");

    await Create("actions", ActionBody($"Lager {slug}"));
    await Remember("actionId", "actions");
    var action = $"actions/{ids["actionId"]}";
    await Create($"{action}/workgroups", new { name = "Technik", icon = "users", kind = "custom" });
    await Remember("workgroupId", "action_workgroups", "kind = 'custom'");
    await Create($"{action}/tasks", new { title = "Packen", isDone = false });
    await Remember("taskId", "action_tasks");
    await Create($"{action}/notes", new { title = "Notiz", body = $"Inhalt {slug}", isPinned = false });
    await Remember("noteId", "action_notes");
    await Create($"{action}/attachments", Upload);
    await Remember("attachmentId", "action_attachments");
    await Create($"{action}/materials", new { materialId = Number(ids["materialId"]), quantity = 1 });
    await Remember("itemId", "action_material_items");

    await Create("cookbook/recipes", new { name = $"Suppe {slug}", category = "Hauptgericht", dietForm = "Vegan", portions = 10 });
    await Remember("recipeId", "recipes");
    await Create("cookbook/custom-ingredients", new { mode = "create", name = $"Linsen {slug}", defaultUnit = "g", category = "Trockenwaren", defaultType = "Zutat" });
    await Remember("ingredientId", "custom_ingredients");
    await Create("cookbook/shopping-lists", new
    {
      actionKey = ids["actionId"], customItems = new[] { new { itemKey = "seife", name = "Seife", amount = "1", category = "Drogerie", isChecked = false } },
    });
    await Remember("listId", "shopping_lists");
    ids["shoppingItemId"] = "seife";
    await Create($"{action}/planner/blocks", new
    {
      blockDate = "2027-07-02", startMinutes = 720, endMinutes = 780, title = $"Essen {slug}", blockType = "Essen", preferredCol = 0, recipeIds = new[] { ids["recipeId"] },
    });
    await Remember("blockId", "action_planner_blocks");
    await Create($"{action}/planner/blocks/{ids["blockId"]}/attachments", Upload);
    await Remember("blockAttachmentId", "action_planner_block_attachments");

    await Create("scanner/returns", new { materialId = Number(ids["materialId"]), materialRevision = Number(await ScalarAsync($"SELECT revision FROM materials WHERE id = {ids["materialId"]}")), status = "Im Lager" });
    await Remember("returnId", "material_returns");
    await Create("damages", new
    {
      materialId = Number(ids["materialId"]), title = $"Riss {slug}", description = "Naht offen", materialStatus = "Beschädigt", updateMaterialStatus = false, photos = new[] { photo },
    });
    await Remember("damageId", "damage_reports");
    await Remember("damagePhotoId", "damage_report_photos");
    await Create("master-data/locations", new { name = "Keller" });
    await Remember("locationId", "master_data_locations");
    await Remember("auditId", "audit_logs");
    ids["requestId"] = (await InsertAsync($"""
      INSERT INTO account_requests (organization_id, firstname, lastname, email, password_hash, status)
      VALUES ({id}, 'Anna', 'Muster', 'anfrage-{slug}@example.org', 'x', 'pending')
      """)).ToString(CultureInfo.InvariantCulture);
    ids["grantId"] = (await SeedGrantAsync(id, await api.SeedUserAsync($"tool-{slug}@example.org"), "1 DAY")).ToString(CultureInfo.InvariantCulture);
    Equal("", string.Join(", ", ids.Where(item => item.Value.Length == 0).Select(item => item.Key)), $"{slug}: fehlende Testobjekte");
    await ExecuteAsync($"INSERT INTO organization_logos (organization_id, png_data) VALUES ({id}, x'89504E47')");
    await ExecuteAsync($"UPDATE organizations SET logo_key = CONCAT('upload-', id) WHERE id = {id}");
    // Alle Objekte beginnen mit Version 1, damit eine Ablehnung nie an der Version liegt.
    await ExecuteAsync($"UPDATE materials SET revision = 1 WHERE organization_id = {id}");
    await ExecuteAsync($"UPDATE actions SET revision = 1 WHERE organization_id = {id}");
    return new Tenant(id, adminId, memberId, admin, member, ids);
  }

  // Die Rolle bekommt genau die Rechte der Organisation, die der Bedingung entsprechen.
  private static async Task SetPermissionsAsync(object role, string condition)
  {
    await ExecuteAsync($"DELETE FROM role_permissions WHERE role_id = {role}");
    await ExecuteAsync($"INSERT INTO role_permissions (role_id, permission_id) SELECT {role}, id FROM permissions WHERE scope = 'Organization' AND {condition}");
  }

  // Prüfsumme über jede Zeile der Organisation in jeder Tabelle, samt Protokoll.
  private static async Task<string> FingerprintAsync(ulong organization)
  {
    var tables = (await ScalarAsync("""
      SELECT CAST(GROUP_CONCAT(CONCAT(c.table_name, ':', c.columns) SEPARATOR '|') AS CHAR) FROM (
        SELECT table_name, GROUP_CONCAT(CONCAT('COALESCE(`', column_name, '`, ''-'')') ORDER BY ordinal_position) AS columns
        FROM information_schema.columns s
        WHERE table_schema = DATABASE()
          AND EXISTS (SELECT 1 FROM information_schema.columns o JOIN information_schema.tables t USING (table_schema, table_name)
            WHERE o.table_schema = s.table_schema AND o.table_name = s.table_name AND o.column_name = 'organization_id' AND t.table_type = 'BASE TABLE')
        GROUP BY table_name) c
      """)).Split('|').Select(item => item.Split(':', 2)).ToArray();
    Equal(true, tables.Length > 30, $"Tabellen mit Organisationsbezug ({tables.Length})");
    var parts = tables.Select(table =>
      $"(SELECT CONCAT('{table[0]}', '=', COUNT(*), '/', COALESCE(SUM(CRC32(CONCAT_WS('|', {table[1]}))), 0)) FROM `{table[0]}` WHERE organization_id = {organization})")
      .Append($"(SELECT CONCAT('rechte=', COALESCE(SUM(rp.role_id * 1000 + rp.permission_id), 0)) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.organization_id = {organization})")
      .Append($"(SELECT CONCAT('organisation=', CRC32(CONCAT_WS('|', name, slug, status, logo_key, disabled_modules))) FROM organizations WHERE id = {organization})")
      .Append($"(SELECT CONCAT('personen=', SUM(CRC32(CONCAT_WS('|', u.firstname, u.lastname, u.email, u.is_active, u.session_version, u.deleted_at)))) FROM users u JOIN organization_members m ON m.user_id = u.id WHERE m.organization_id = {organization})");
    return await ScalarAsync($"SELECT CONCAT_WS('\n', {string.Join(", ", parts)})");
  }

  private static void Unchanged(string before, string after, string name) =>
    Equal("", string.Join(", ", after.Split('\n').Except(before.Split('\n'))), name);

  private static async Task<string> SendRouteAsync(ApiSession session, OrganizationRoute route, ulong organization, Func<string, string> value)
  {
    var path = Fill(route, organization, value);
    return route.Path == "events"
      ? (await session.StreamStatusAsync(path)).ToString(CultureInfo.InvariantCulture)
      : Outcome(await session.SendAsync(new HttpMethod(route.Method), path, route.Body));
  }

  private static bool IsRefused(string outcome) => outcome.StartsWith("403", StringComparison.Ordinal) || outcome.StartsWith("404", StringComparison.Ordinal);

  // Alle Rechte in A helfen nicht in B, auch nicht mit den echten IDs und gültigen Angaben von B.
  private static async Task CheckForeignOrganizationAsync(Tenant own, Tenant foreign)
  {
    var before = await FingerprintAsync(foreign.Id);
    foreach (var route in OrganizationRoutes(foreign.Ids))
    {
      var outcome = await SendRouteAsync(own.Admin, route, foreign.Id, parameter => foreign.Ids[ObjectKey(route.Path, parameter)]);
      Equal(true, IsRefused(outcome), $"fremde Organisation: {route.Name} ({outcome})");
    }
    Unchanged(before, await FingerprintAsync(foreign.Id), "fremde Organisation: nichts geändert");
  }

  // Manipulierte IDs: die eigene Organisation in der Route, aber je ein Platzhalter aus B.
  private static async Task CheckForeignObjectsAsync(Tenant own, Tenant foreign, OrganizationRoute[] routes)
  {
    var (ownBefore, foreignBefore) = (await FingerprintAsync(own.Id), await FingerprintAsync(foreign.Id));
    foreach (var route in routes)
      foreach (var swapped in Parameters(route.Path).Except(["taskKey", "date"]))
      {
        // Rezepte sind für alle Organisationen sichtbar; gezählt wird nur die eigene Verwendung.
        if (route.Name == "GET cookbook/recipes/{recipeId}/usage") continue;
        var key = ObjectKey(route.Path, swapped);
        // Artikel einer Einkaufsliste haben Textschlüssel und gelten nur innerhalb der Liste.
        if (key == "shoppingItemId") continue;
        var outcome = await SendRouteAsync(own.Admin, route, own.Id,
          parameter => (parameter == swapped ? foreign : own).Ids[ObjectKey(route.Path, parameter)]);
        Equal(true, IsRefused(outcome) || outcome.StartsWith("400", StringComparison.Ordinal), $"fremde ID {swapped}: {route.Name} ({outcome})");
      }
    Unchanged(foreignBefore, await FingerprintAsync(foreign.Id), "fremde IDs: fremde Organisation unverändert");
    Unchanged(ownBefore, await FingerprintAsync(own.Id), "fremde IDs: eigene Organisation unverändert");
  }

  // Dieselbe Manipulation im Inhalt der Anfrage.
  private static async Task CheckForeignReferencesAsync(Tenant own, Tenant foreign)
  {
    var (ownBefore, foreignBefore) = (await FingerprintAsync(own.Id), await FingerprintAsync(foreign.Id));
    var (mine, theirs) = (own.Ids, foreign.Ids);
    var material = Number(theirs["materialId"]);
    var person = theirs["victimId"];
    var action = $"actions/{mine["actionId"]}";
    object Block(object extra) => extra;
    foreach (var (method, path, body, name) in new (string, string, object, string)[]
    {
      ("POST", "materials", new { name = "Kiste", category = "zelt", location = "Keller", quantity = 1, status = "Im Lager", parentId = material }, "übergeordnetes Material"),
      ("PUT", $"materials/{mine["materialId"]}?revision=1", new { name = "Zelt", category = "zelt", location = "Keller", quantity = 5, status = "Im Lager", parentId = material }, "übergeordnetes Material ändern"),
      ("POST", "material-groups", GroupBody("Fremd", theirs["materialId"]), "Material einer Gruppe"),
      ("POST", $"{action}/materials", new { materialId = material, quantity = 1 }, "Material einer Aktion"),
      ("POST", $"{action}/materials", new { groupId = Number(theirs["groupId"]), quantity = 1 }, "Gruppe einer Aktion"),
      ("POST", $"{action}/tasks", new { title = "Packen", isDone = false, assignedUserId = person }, "zugewiesene Person"),
      ("POST", $"{action}/tasks", new { title = "Packen", isDone = false, workgroupId = theirs["workgroupId"] }, "Arbeitskreis einer Aufgabe"),
      ("POST", $"{action}/workgroups", new { name = "Küche", icon = "users", kind = "custom", memberIds = new[] { person } }, "Person im Arbeitskreis"),
      ("PUT", $"{action}/workgroups/{mine["workgroupId"]}/members", new { memberIds = new[] { person }, revision = 1 }, "Personen im Arbeitskreis setzen"),
      ("POST", "actions", ActionBody("Fremd", participants: [new { userId = person, name = "Test Person" }]), "Teilnehmende"),
      ("POST", $"{action}/planner/blocks", Block(new { blockDate = "2027-07-02", startMinutes = 600, endMinutes = 660, title = "Block", blockType = "Programm", preferredCol = 0, materials = new[] { new { materialId = material, quantity = 1 } } }), "Material eines Blocks"),
      ("POST", $"{action}/planner/blocks", Block(new { blockDate = "2027-07-02", startMinutes = 600, endMinutes = 660, title = "Block", blockType = "Programm", preferredCol = 0, peopleUserIds = new[] { person } }), "Person eines Blocks"),
      ("POST", $"{action}/planner/blocks", Block(new { blockDate = "2027-07-02", startMinutes = 600, endMinutes = 660, title = "Block", blockType = "Programm", preferredCol = 0, workgroupId = theirs["workgroupId"] }), "Arbeitskreis eines Blocks"),
      ("POST", "damages", new { materialId = material, title = "Riss", description = "Naht", materialStatus = "Beschädigt" }, "Material einer Meldung"),
      ("POST", "damages", new { materialId = Number(mine["materialId"]), actionId = theirs["actionId"], title = "Riss", description = "Naht", materialStatus = "Beschädigt" }, "Aktion einer Meldung"),
      ("POST", "damages", new { materialId = Number(mine["materialId"]), returnId = theirs["returnId"], title = "Riss", description = "Naht", materialStatus = "Beschädigt" }, "Rückgabe einer Meldung"),
      ("POST", "scanner/returns", new { materialId = material, materialRevision = 1, status = "Im Lager" }, "Material einer Rückgabe"),
      ("POST", "scanner/returns", new { materialId = Number(mine["materialId"]), materialRevision = 1, actionId = theirs["actionId"], status = "Im Lager" }, "Aktion einer Rückgabe"),
      ("PUT", $"users/{mine["victimId"]}/roles", new { roleIds = new[] { theirs["roleId"] }, expectedRoleIds = new[] { mine["roleId"] } }, "Rolle einer Person"),
      ("GET", $"scanner/lookup?code={theirs["code"]}", null!, "QR-Code"),
    })
    {
      var outcome = Outcome(await own.Admin.SendAsync(new HttpMethod(method), Organization(own.Id, path), body));
      Equal(true, IsRefused(outcome) || outcome.StartsWith("400", StringComparison.Ordinal) || outcome == "409 RETURN_ACTION_NOT_OPEN", $"fremder Bezug: {name} ({outcome})");
    }
    Unchanged(foreignBefore, await FingerprintAsync(foreign.Id), "fremde Bezüge: fremde Organisation unverändert");
    Unchanged(ownBefore, await FingerprintAsync(own.Id), "fremde Bezüge: eigene Organisation unverändert");

    // Filter mit fremden IDs finden nichts.
    foreach (var path in new[] { $"damages?materialId={material}", $"damages?actionId={theirs["actionId"]}", $"scanner/returns?materialId={material}" })
    {
      var response = await own.Admin.GetAsync(Organization(own.Id, path));
      Equal(false, response.Body.ToString().Contains("mandant-b", StringComparison.OrdinalIgnoreCase), $"Filter mit fremder ID: {path}");
    }
  }

  // Organisations-Admins haben auf der Plattform nichts zu suchen.
  private static async Task CheckPlatformRoutesAsync(TestApi api, Tenant own)
  {
    var routes = AllRoutes(api).Where(route => route.Contains(" api/platform/", StringComparison.Ordinal) || route.Contains(" api/database/", StringComparison.Ordinal)).ToArray();
    Equal(true, routes.Length > 30, $"Plattformrouten gefunden ({routes.Length})");
    var open = new List<string>();
    foreach (var route in routes)
    {
      var (method, template) = (route[..route.IndexOf(' ')], route[(route.IndexOf(' ') + 1)..]);
      var path = "/" + RouteParameter().Replace(template, match => match.Groups[1].Value switch
      {
        "organizationId" => own.Id.ToString(CultureInfo.InvariantCulture),
        "requestId" => own.Ids["requestId"], "id" => own.Ids["victimId"], "key" => "imprint", _ => "1",
      });
      // Angaben, die zu jeder dieser Routen passen; überzählige Felder zählen nicht.
      object body = template switch
      {
        "api/platform/content/branding" => new { changeLogin = true, loginSvg = (string?)null, changeFavicon = false, expectedRevision = 1 },
        "api/platform/content/branding/preview" => new { svg = "<svg/>" },
        "api/platform/content/legal/{key}" => new { body = "Text", expectedRevision = 1 },
        "api/platform/content/program-data" => new { name = "Neu", description = "Neu", version = "1", developer = "Neu", expectedRevision = 1 },
        "api/platform/settings" => new { signupEnabled = false, organizationSignupEnabled = false, signupNotice = "", expectedRevision = 1 },
        "api/platform/organizations/{organizationId}/modules" => new { settings = new { material = true }, expected = new { material = true } },
        _ => new
        {
          name = "Neu", slug = "neu", expected = new { name = "Alt", slug = "alt" }, firstName = "Neu", lastName = "Person", email = "neu-plattform@example.org",
            initialPassword = "Test-Passwort-2027!", organizationId = own.Id.ToString(CultureInfo.InvariantCulture), isActive = false, isAdmin = true, isPlatformAdmin = true,
            status = "archived", expectedStatus = "active", reason = ValidReason, minutes = 30, logoPngBase64 = TinyPng,
        },
      };
      var outcome = Outcome(await own.Admin.SendAsync(new HttpMethod(method), path, method == "GET" ? null : body));
      if (!IsRefused(outcome)) open.Add($"{route} ({outcome})");
    }
    Equal("", string.Join("\n", open), "Plattformrouten für Organisations-Admins");
  }

  // Gesperrt und archiviert heißt zu für alle, auch für die eigenen Admins; danach ist alles wie vorher.
  private static async Task CheckInactiveOrganizationAsync(Tenant own, OrganizationRoute[] routes)
  {
    foreach (var status in new[] { "suspended", "archived" })
    {
      await ExecuteAsync($"UPDATE organizations SET status = '{status}' WHERE id = {own.Id}");
      var before = await FingerprintAsync(own.Id);
      foreach (var route in routes)
      {
        var outcome = await SendRouteAsync(own.Admin, route, own.Id, parameter => own.Ids[ObjectKey(route.Path, parameter)]);
        Equal(true, IsRefused(outcome), $"{status}: {route.Name} ({outcome})");
      }
      Unchanged(before, await FingerprintAsync(own.Id), $"{status}: nichts geändert");
      Equal("fehlt", await MembershipAsync(own.Admin, own.Id), $"{status}: nicht in /me");
      await ExecuteAsync($"UPDATE organizations SET status = 'active' WHERE id = {own.Id}");
      Equal(200, (await own.Admin.GetAsync(Organization(own.Id, "materials"))).Status, $"{status}: danach wieder offen");
    }

    await ExecuteAsync($"UPDATE organization_members SET status = 'suspended' WHERE organization_id = {own.Id} AND user_id = {own.AdminId}");
    foreach (var route in routes)
    {
      var outcome = await SendRouteAsync(own.Admin, route, own.Id, parameter => own.Ids[ObjectKey(route.Path, parameter)]);
      Equal(true, IsRefused(outcome), $"gesperrte Mitgliedschaft: {route.Name} ({outcome})");
    }
    await ExecuteAsync($"UPDATE organization_members SET status = 'active' WHERE organization_id = {own.Id} AND user_id = {own.AdminId}");
  }

  // Fehlt eines der genannten Rechte, bleibt die Route zu, auch mit allen übrigen. Genau die genannten genügen.
  private static async Task CheckRequiredPermissionsAsync(Tenant own, OrganizationRoute[] routes)
  {
    var role = own.Ids["memberRole"];
    string Value(OrganizationRoute route, string parameter) => own.Ids[ObjectKey(route.Path, parameter)];
    var before = await FingerprintAsync(own.Id);
    foreach (var route in routes.Where(route => route.Access == RealAdmin))
      Equal(true, IsRefused(await SendRouteAsync(own.Member, route, own.Id, parameter => Value(route, parameter))), $"alle Rechte, aber kein Admin: {route.Name}");
    foreach (var route in routes)
      foreach (var missing in route.Permissions)
      {
        var area = missing[..missing.IndexOf('.')];
        // Die Eigentümerrechte ersetzen das volle Recht nur an eigenen Meldungen.
        await SetPermissionsAsync(role, $"permission_key NOT IN ('{missing}', '{missing}.own', '{area}.all')");
        Equal(Denied, await SendRouteAsync(own.Member, route, own.Id, parameter => Value(route, parameter)), $"ohne {missing}: {route.Name}");
      }

    // Wer nicht zur Aktion gehört, kommt auch mit allen Rechten nicht an ihre Inhalte.
    await ExecuteAsync($"UPDATE actions SET created_by_user_id = {own.AdminId} WHERE id = {own.Ids["actionId"]}");
    await ExecuteAsync($"DELETE FROM action_workgroup_members WHERE action_id = {own.Ids["actionId"]} AND user_id = {own.MemberId}");
    await SetPermissionsAsync(role, "1 = 1");
    foreach (var route in routes.Where(route => route.Access is ActionPerson or ActionLead))
      Equal(true, IsRefused(await SendRouteAsync(own.Member, route, own.Id, parameter => Value(route, parameter))), $"nicht Teil der Aktion: {route.Name}");
    var usage = await own.Member.GetAsync(Organization(own.Id, $"cookbook/recipes/{own.Ids["recipeId"]}/usage"));
    Equal("200 False", $"{usage.Status} {usage.Body.ToString().Contains("Lager mandant-a", StringComparison.Ordinal)}", "Rezeptverwendung ohne Zugang zur Aktion");

    // Teilnehmende sehen die Aktion, verwalten sie aber nicht.
    await ExecuteAsync($"UPDATE actions SET participants_json = JSON_ARRAY(JSON_OBJECT('userId', '{own.MemberId}', 'name', 'Test Person')) WHERE id = {own.Ids["actionId"]}");
    foreach (var route in routes.Where(route => route.Access == ActionLead))
      Equal("403 ACTION_LEAD_REQUIRED", await SendRouteAsync(own.Member, route, own.Id, parameter => Value(route, parameter)), $"nur Teilnehmende: {route.Name}");
    usage = await own.Member.GetAsync(Organization(own.Id, $"cookbook/recipes/{own.Ids["recipeId"]}/usage"));
    Equal("200 True", $"{usage.Status} {usage.Body.ToString().Contains("Lager mandant-a", StringComparison.Ordinal)}", "Rezeptverwendung mit Zugang zur Aktion");
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 1 WHERE id = {own.Id}");
    usage = await own.Member.GetAsync(Organization(own.Id, $"cookbook/recipes/{own.Ids["recipeId"]}/usage"));
    Equal("200 False", $"{usage.Status} {usage.Body.ToString().Contains("Lager mandant-a", StringComparison.Ordinal)}", "Rezeptverwendung bei abgeschalteten Aktionen");
    await ExecuteAsync($"UPDATE organizations SET disabled_modules = 0 WHERE id = {own.Id}");

    // Den Bestand ändert nur, wer dafür ein eigenes Recht hat.
    await SetPermissionsAsync(role, "permission_key NOT IN ('Material.stock', 'Material.all')");
    Equal(Denied, Outcome(await own.Member.SendAsync(HttpMethod.Put, Organization(own.Id, $"materials/{own.Ids["materialId"]}?revision=1"), MaterialBody("Zelt"))), "ohne Material.stock: Bestand ändern");
    await ExecuteAsync($"""
      INSERT INTO action_workgroup_members (organization_id, action_id, workgroup_id, user_id)
      SELECT organization_id, action_id, id, {own.MemberId} FROM action_workgroups WHERE action_id = {own.Ids["actionId"]} AND kind = 'lead'
      """);
    await ExecuteAsync($"UPDATE actions SET revision = 1, created_by_user_id = {own.MemberId} WHERE id = {own.Ids["actionId"]}");

    await SetPermissionsAsync(role, "1 = 0");
    var open = new List<string>();
    foreach (var route in routes.Where(route => route.Access is AnyMember or ActionPerson or ActionLead && route.Method == "GET"))
      Equal(true, await SendRouteAsync(own.Member, route, own.Id, parameter => Value(route, parameter)) == "200", $"ohne jedes Recht lesbar: {route.Name}");

    // Gegenversuch: Dieselben Anfragen kommen mit genau den nötigen Rechten durch. 409 heißt, nur die Version passte nicht mehr.
    foreach (var route in routes)
    {
      await SetPermissionsAsync(role, route.Permissions.Length == 0 ? "1 = 0" : $"permission_key IN ('{string.Join("', '", route.Permissions)}')");
      var session = route.Access == RealAdmin ? own.Admin : own.Member;
      var outcome = await SendRouteAsync(session, route, own.Id, parameter => Value(route, parameter));
      var expected = route.Path.EndsWith("/join", StringComparison.Ordinal) ? outcome.Contains("CODE", StringComparison.Ordinal)
        : route.Path.Contains("/join-requests/", StringComparison.Ordinal) ? outcome == "404 ACTION_JOIN_REQUEST_NOT_FOUND" : outcome.StartsWith('2') || outcome.StartsWith("409", StringComparison.Ordinal);
      Equal(true, expected, $"genau mit {route.Access}: {route.Name} ({outcome})");
    }
  }
}
