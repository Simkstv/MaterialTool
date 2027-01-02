using System.Globalization;
using System.Text.RegularExpressions;

namespace OrganizationAccessSmoke;

// Alle Routen unter /api/organizations/{organizationId} mit dem nötigen Recht und einer gültigen Anfrage.
// Die Reihenfolge zählt: Der Gegenversuch arbeitet sie mit echten Objekten ab, Löschen kommt zuletzt.
internal static partial class Smoke
{
  // Access: durch „+“ verbundene Rechte, oder eine dieser festen Regeln.
  private const string AnyMember = "Mitglied";
  private const string ActionPerson = "Aktion";
  private const string ActionLead = "Aktionsleitung";
  private const string RealAdmin = "Organisations-Admin";

  private sealed record OrganizationRoute(string Method, string Path, string Access, object? Body = null, string Query = "")
  {
    public string Name => $"{Method} {Path}";
    public string[] Permissions => Access is AnyMember or ActionPerson or ActionLead or RealAdmin ? [] : Access.Split('+');
  }

  private const string TinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  // Logos müssen 256 x 256 Punkte groß sein.
  private static string LogoPng()
  {
    static byte[] Part(string type, byte[] data)
    {
      var content = System.Text.Encoding.ASCII.GetBytes(type).Concat(data).ToArray();
      var crc = 0xffffffffu;
      foreach (var value in content)
      {
        crc ^= value;
        for (var bit = 0; bit < 8; bit++) crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320u : 0u);
      }
      return [.. BitConverter.GetBytes(data.Length).Reverse(), .. content, .. BitConverter.GetBytes(~crc).Reverse()];
    }
    using var packed = new MemoryStream();
    using (var stream = new System.IO.Compression.ZLibStream(packed, System.IO.Compression.CompressionLevel.Fastest, leaveOpen: true))
      stream.Write(new byte[256 * (1 + 256 * 3)]);
    byte[] image = [137, 80, 78, 71, 13, 10, 26, 10, .. Part("IHDR", [0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0]), .. Part("IDAT", packed.ToArray()), .. Part("IEND", [])];
    return Convert.ToBase64String(image);
  }

  private static uint Number(string id) => uint.Parse(id, CultureInfo.InvariantCulture);

  private static OrganizationRoute[] OrganizationRoutes(Dictionary<string, string> ids)
  {
    const string rev = "?revision=1";
    const string days = "?startDate=2027-07-01&endDate=2027-07-08";
    const string view = "Material.view", logs = "Material.view+Material.history", scan = "Material.view+QRCode.scan";
    var material = Number(ids["materialId"]);
    var photo = new { fileName = "foto.png", contentType = "image/png", base64Data = TinyPng };
    var link = new { name = "Plan", title = "Plan", url = "https://example.org/plan" };
    object Group(string name, uint? revision) => new { name, category = "zelt", isLocked = false, revision, items = new[] { new { materialId = material, amount = 1 } } };
    object Preset(string name, uint? revision) => new { name, category = "zelt", revision, items = new[] { new { name = "Hering", amount = 2 } } };
    object Block(uint? revision) => new
    {
      blockDate = "2027-07-02", startMinutes = 600, endMinutes = 660, title = "Aufbau", blockType = "Programm", preferredCol = 0, revision,
      materials = new[] { new { materialId = material, quantity = 1 } },
    };
    object Recipe(uint? revision) => new { name = "Suppe", category = "Hauptgericht", dietForm = "Vegan", portions = 10, revision };
    object Shopping(uint? revision) => new { actionKey = ids["actionId"], revision };
    return
    [
      new("GET", "events", AnyMember), new("GET", "logo", AnyMember),
      new("GET", "tasks", AnyMember), new("GET", "news", AnyMember), new("POST", "news/seen", AnyMember, new { }),
      new("POST", "news/dismiss", AnyMember, new { ids = new[] { ids["auditId"] } }), new("POST", "news/restore", AnyMember, new { ids = new[] { ids["auditId"] } }),

      new("GET", "materials", view), new("GET", "materials/{materialId}/history", "Material.history+Material.view"),
      new("POST", "materials", "Material.view+Material.create", MaterialBody("Topf")),
      new("POST", "materials/from-preset", "Material.view+Material.create",
        new { name = "Set", category = "zelt", location = "Keller", count = 1, createGroups = false, items = new[] { new { name = "Seil", amount = 1 } } }),
      new("PUT", "materials/{materialId}", "Material.view+Material.edit",
        new { name = "Zelt neu", category = "zelt", location = "Keller", quantity = 5, status = "Im Lager" }, rev),
      new("GET", "materials/{materialId}/logs", logs), new("POST", "materials/{materialId}/logs", logs, new { entryType = "note", body = "Notiz" }),
      new("PUT", "materials/{materialId}/logs/{entryId}", logs, new { entryType = "note", body = "Notiz neu" }, rev),
      new("PATCH", "materials/{materialId}/logs/{entryId}/flags", logs, new { isPinned = true }, rev),
      new("POST", "materials/{materialId}/logs/{entryId}/photo", logs, photo, rev),
      new("GET", "materials/{materialId}/logs/photos/{photoId}", logs),

      new("GET", "material-groups", view), new("GET", "material-groups/{groupId}/bookings", view), new("GET", "material-groups/{groupId}/history", logs),
      new("POST", "material-groups", "Material.view+Material.create", Group("Neue Gruppe", null)),
      new("PUT", "material-groups/{groupId}", "Material.view+Material.edit", Group("Gruppe neu", 1)),
      new("GET", "material-groups/{groupId}/logs", logs), new("POST", "material-groups/{groupId}/logs", logs, new { entryType = "note", body = "Notiz" }),
      new("PUT", "material-groups/{groupId}/logs/{entryId}", logs, new { entryType = "note", body = "Notiz neu" }, rev),
      new("PATCH", "material-groups/{groupId}/logs/{entryId}/flags", logs, new { isPinned = true }, rev),
      new("POST", "material-groups/{groupId}/logs/{entryId}/photo", logs, photo, rev),
      new("GET", "material-groups/{groupId}/logs/photos/{photoId}", logs),

      new("GET", "material-presets", view), new("POST", "material-presets", "Material.view+Material.create", Preset("Neue Vorlage", null)),
      new("PUT", "material-presets/{presetId}", "Material.view+Material.edit", Preset("Vorlage neu", 1)),

      new("GET", "cookbook/recipes", "Cookbook.view"), new("POST", "cookbook/recipes", "Cookbook.view+Cookbook.create", Recipe(null)),
      new("PUT", "cookbook/recipes/{recipeId}", "Cookbook.view+Cookbook.edit", Recipe(1)), new("GET", "cookbook/recipes/{recipeId}/usage", "Cookbook.view"),
      new("GET", "cookbook/custom-ingredients", "Cookbook.view"),
      new("POST", "cookbook/custom-ingredients", "Cookbook.view+Cookbook.create", new { mode = "create", name = "Linsen", defaultUnit = "g", category = "Trockenwaren", defaultType = "Zutat" }),
      new("GET", "cookbook/shopping-lists", "Cookbook.view"), new("POST", "cookbook/shopping-lists", "Cookbook.view+Cookbook.create", Shopping(null)),
      new("PUT", "cookbook/shopping-lists/{listId}", "Cookbook.view+Cookbook.edit", Shopping(1)),
      new("PATCH", "cookbook/shopping-lists/{listId}/items/{itemId}/checked", "Cookbook.view+Cookbook.edit", new { isChecked = true, itemKey = "seife", revision = 1 }),
      new("GET", "cookbook/shopping-quick-access", "Cookbook.view"),

      new("GET", "scanner/lookup", scan, null, "?code=" + ids["code"]), new("GET", "scanner/actions", scan),
      new("GET", "scanner/actions/{actionId}/open-items", scan), new("GET", "scanner/returns", scan),
      new("PUT", "scanner/materials/{materialId}/qr-code", "Material.view+QRCode.assign", new { qrCode = "NEU-" + ids["code"], revision = 1 }),
      new("POST", "scanner/returns", scan, new { materialId = material, materialRevision = 1, status = "Im Lager" }),
      new("POST", "scanner/returns/{returnId}/correct", scan, new { expectedRevision = 1, reason = "Vertippt", status = "Im Lager" }),
      new("POST", "scanner/returns/{returnId}/undo", scan, new { expectedRevision = 1 }),

      new("GET", "damages", "Damage.view"), new("POST", "damages", "Damage.create",
        new { materialId = material, title = "Riss", description = "Naht offen", materialStatus = "Beschädigt", updateMaterialStatus = false }),
      new("GET", "damages/photos/{photoId}", "Damage.view"),
      new("PUT", "damages/{damageId}", "Damage.view+Damage.edit", new { revision = 1, title = "Riss", description = "Naht offen", materialStatus = "Beschädigt" }),
      new("PATCH", "damages/{damageId}/status", "Damage.view+Damage.resolve",
        new { revision = 1, repairStatus = "resolved", resolutionNote = "Genäht", updateMaterialStatus = false }),
      new("POST", "damages/{damageId}/undo", "Damage.create", new { expectedRevision = 1 }),
      new("DELETE", "damages/{damageId}", "Damage.view+Damage.delete", null, rev),

      new("GET", "actions", AnyMember), new("POST", "actions", AnyMember, ActionBody("Neue Aktion")),
      // Lesen dürfen alle Mitglieder, ohne Zugang aber nur gekürzt.
      new("GET", "actions/{actionId}", AnyMember), new("PUT", "actions/{actionId}", ActionPerson, ActionBody("Lager neu", 1)),
      new("GET", "actions/{actionId}/join-code", ActionLead), new("POST", "actions/{actionId}/join-code", ActionLead, new { }),
      new("DELETE", "actions/{actionId}/join-code", ActionLead),
      // Beitreten ist der Weg für alle, die noch nicht dabei sind; ohne richtigen Code endet er mit einer Ablehnung.
      new("POST", "actions/{actionId}/join", AnyMember, new { code = "ABCDEFGH" }),
      new("POST", "actions/{actionId}/join-request", AnyMember, new { }), new("DELETE", "actions/{actionId}/join-request", AnyMember),
      // Ohne offene Anfrage enden sie mit einer Ablehnung.
      new("POST", "actions/{actionId}/join-requests/{personId}/accept", ActionLead, new { workgroupId = (string?)null }),
      new("DELETE", "actions/{actionId}/join-requests/{personId}", ActionLead),
      new("PUT", "actions/{actionId}/people/{personId}", ActionLead, new { lead = true }),
      new("DELETE", "actions/{actionId}/people/{personId}", ActionLead),
      new("POST", "actions/{actionId}/workgroups", ActionLead, new { name = "Küche", icon = "users", kind = "custom" }),
      new("PUT", "actions/{actionId}/workgroups/{workgroupId}", ActionLead, new { name = "Technik", icon = "users", kind = "custom", revision = 1 }),
      new("PUT", "actions/{actionId}/workgroups/{workgroupId}/members", ActionLead, new { memberIds = Array.Empty<string>(), revision = 1 }),
      new("GET", "actions/{actionId}/tasks", AnyMember), new("POST", "actions/{actionId}/tasks", ActionPerson, new { title = "Packen", isDone = false }),
      new("PUT", "actions/{actionId}/tasks/{taskId}", ActionPerson, new { title = "Packen", isDone = true, revision = 1 }),
      new("PUT", "actions/{actionId}/auto-tasks/{taskKey}", ActionPerson, new { status = "done" }),
      new("POST", "actions/{actionId}/notes", ActionPerson, new { title = "Notiz", body = "Text", isPinned = false }),
      new("PUT", "actions/{actionId}/notes/{noteId}", ActionPerson, new { title = "Notiz", body = "Neu", isPinned = false, revision = 1 }),
      new("GET", "actions/{actionId}/attachments", ActionPerson), new("POST", "actions/{actionId}/attachments", ActionPerson, Upload),
      new("POST", "actions/{actionId}/attachments/links", ActionPerson, link), new("GET", "actions/{actionId}/attachments/{attachmentId}", ActionPerson),
      new("POST", "actions/{actionId}/materials", ActionPerson, new { materialId = Number(ids["spareId"]), quantity = 1 }),
      new("PUT", "actions/{actionId}/materials/{itemId}", ActionPerson, new { materialId = material, quantity = 1, revision = 1 }),

      new("GET", "actions/{actionId}/planner", AnyMember), new("GET", "actions/{actionId}/planner/people", ActionPerson),
      new("GET", "actions/{actionId}/planner/availability", ActionPerson, null, days),
      new("PUT", "actions/{actionId}/planner/days/{date}", ActionPerson, new { isDone = true }),
      new("POST", "actions/{actionId}/planner/blocks", ActionPerson, Block(null)),
      new("PUT", "actions/{actionId}/planner/blocks/{blockId}", ActionPerson, Block(1)),
      new("PATCH", "actions/{actionId}/planner/blocks/{blockId}/move", ActionPerson, new { blockDate = "2027-07-03", startMinutes = 600, endMinutes = 660, preferredCol = 0, revision = 1 }),
      new("POST", "actions/{actionId}/planner/blocks/{blockId}/attachments", ActionPerson, Upload),
      new("POST", "actions/{actionId}/planner/blocks/{blockId}/attachments/links", ActionPerson, link),
      new("GET", "actions/{actionId}/planner/blocks/{blockId}/attachments/{attachmentId}", ActionPerson),
      new("DELETE", "actions/{actionId}/planner/blocks/{blockId}/attachments/{attachmentId}", ActionPerson, null, rev),
      new("DELETE", "actions/{actionId}/planner/blocks/{blockId}", ActionPerson, null, rev),
      new("POST", "actions/{actionId}/planner/blocks/{blockId}/restore", ActionPerson, new { revision = 2 }),

      new("GET", "master-data/locations", "MasterData.view"), new("GET", "master-data/locations/suggestions", view),
      new("POST", "master-data/locations", "MasterData.view+MasterData.create", new { name = "Dachboden" }),
      new("PUT", "master-data/locations/{id}", "MasterData.view+MasterData.edit", new { name = "Keller links", revision = 1 }),
      new("PUT", "master-data/locations/{id}/state", "MasterData.view+MasterData.delete", new { archived = true, revision = 1 }),

      new("GET", "audit-log", "AuditLog.view"), new("GET", "audit-log/filters", "AuditLog.view"), new("GET", "audit-log/{id}", "AuditLog.view"),
      new("GET", "access-history", RealAdmin), new("GET", "access-history/{grantId}/activities", RealAdmin),
      new("GET", "account-requests", RealAdmin),
      new("POST", "account-requests/{requestId}/reject", RealAdmin, new { }), new("POST", "account-requests/{requestId}/approve", RealAdmin, new { }),
      new("PUT", "details", RealAdmin, new { name = "Umbenannt", slug = ids["slug"], expected = new { name = ids["slug"], slug = ids["slug"] } }),
      new("PUT", "logo", RealAdmin, new { logoPngBase64 = LogoPng() }),
      new("GET", "users", RealAdmin), new("GET", "users/{id}", RealAdmin),
      new("POST", "users", RealAdmin, new { firstName = "Neu", lastName = "Person", email = $"neu-{ids["slug"]}@example.org", initialPassword = "Test-Passwort-2027!" }),
      new("PUT", "users/{id}", RealAdmin, new { firstName = "Neu", lastName = "Person", email = $"opfer-{ids["slug"]}@example.org" }),
      new("GET", "roles", RealAdmin), new("POST", "roles", RealAdmin, new { name = "Zeltwart" }),
      new("PUT", "roles/{roleId}", RealAdmin, new { name = "Köchin", expectedName = "Wart" }),
      new("GET", "roles/{roleId}/members", RealAdmin), new("PUT", "roles/{roleId}/members/{memberId}", RealAdmin, new { assigned = true }),
      new("GET", "roles/{roleId}/permissions", RealAdmin),
      new("PUT", "roles/{roleId}/permissions", RealAdmin, new { permissionKeys = new[] { "Material.view" }, expectedPermissionKeys = Array.Empty<string>() }),
      new("PUT", "users/{id}/roles", RealAdmin, new { roleIds = Array.Empty<string>(), expectedRoleIds = new[] { ids["roleId"] } }),

      new("DELETE", "actions/{actionId}/materials/{itemId}", ActionPerson, null, rev), new("DELETE", "actions/{actionId}/attachments/{attachmentId}", ActionPerson, null, rev),
      new("DELETE", "actions/{actionId}/notes/{noteId}", ActionPerson, null, rev), new("DELETE", "actions/{actionId}/tasks/{taskId}", ActionPerson, null, rev),
      new("DELETE", "actions/{actionId}/workgroups/{workgroupId}", ActionLead, null, rev),
      new("DELETE", "cookbook/shopping-lists/{listId}", "Cookbook.view+Cookbook.delete", null, rev),
      new("DELETE", "cookbook/custom-ingredients/{ingredientId}", "Cookbook.view+Cookbook.delete", null, rev),
      new("DELETE", "cookbook/recipes/{recipeId}", "Cookbook.view+Cookbook.delete", null, rev),
      new("DELETE", "material-groups/{groupId}/logs/{entryId}", logs, null, rev), new("DELETE", "materials/{materialId}/logs/{entryId}", logs, null, rev),
      new("DELETE", "material-presets/{presetId}", "Material.view+Material.delete", null, rev),
      new("DELETE", "material-groups/{groupId}", "Material.view+Material.delete", null, rev),
      new("DELETE", "actions/{actionId}", ActionPerson, null, rev),
      new("DELETE", "materials/{materialId}", "Material.view+Material.delete", null, rev),
      new("DELETE", "roles/{roleId}", RealAdmin), new("DELETE", "users/{id}", RealAdmin),
    ];
  }

  [GeneratedRegex(@"\{(\w+)\}")]
  private static partial Regex RouteParameter();

  private static string[] Parameters(string path) => RouteParameter().Matches(path).Select(match => match.Groups[1].Value).ToArray();

  // Gleich benannte Platzhalter meinen je nach Bereich etwas anderes.
  private static string ObjectKey(string path, string parameter) => parameter switch
  {
    "entryId" when path.StartsWith("material-groups", StringComparison.Ordinal) => "groupEntryId",
    "photoId" when path.StartsWith("material-groups", StringComparison.Ordinal) => "groupPhotoId",
    "photoId" when path.StartsWith("damages", StringComparison.Ordinal) => "damagePhotoId",
    "attachmentId" when path.Contains("/planner/", StringComparison.Ordinal) => "blockAttachmentId",
    "itemId" when path.StartsWith("cookbook", StringComparison.Ordinal) => "shoppingItemId",
    "id" when path.StartsWith("audit-log", StringComparison.Ordinal) => "auditId",
    "id" when path.StartsWith("master-data", StringComparison.Ordinal) => "locationId",
    "id" or "memberId" or "personId" => "victimId",
    _ => parameter,
  };

  private static string Fill(OrganizationRoute route, ulong organization, Func<string, string> value) =>
    Organization(organization, RouteParameter().Replace(route.Path, match => value(match.Groups[1].Value)) + route.Query);
}
