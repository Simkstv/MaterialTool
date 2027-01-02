// Braucht eine leere Testdatenbank mit Basisschema und allen Migrationen, deren Name auf „_smoke“ endet.
// Ausführen: SCANNER_SMOKE_DB="Server=…;Database=mt_smoke;…" dotnet run --project tests/ScannerActionsSmoke
using Backend.Data;
using Backend.DTOs.Material;
using Backend.DTOs.Scanner;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.Extensions.Configuration;
using MySqlConnector;

var connectionString = Environment.GetEnvironmentVariable("SCANNER_SMOKE_DB");
if (string.IsNullOrWhiteSpace(connectionString)
    || !new MySqlConnectionStringBuilder(connectionString).Database.EndsWith("_smoke", StringComparison.Ordinal))
{
  Console.Error.WriteLine("SCANNER_SMOKE_DB fehlt oder zeigt nicht auf eine Datenbank mit der Endung _smoke.");
  return 2;
}

var failed = 0;
void Equal<T>(T expected, T actual, string name)
{
  if (EqualityComparer<T>.Default.Equals(expected, actual)) return;
  failed++;
  Console.Error.WriteLine($"FEHLER {name}\n  erwartet: {expected}\n  erhalten: {actual}");
}

var configuration = new ConfigurationBuilder()
  .AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:MaterialTool"] = connectionString })
  .Build();
var repository = new ScannerDamageRepository(new DatabaseService(new Database(configuration)));
await using var db = new MySqlConnection(connectionString);
await db.OpenAsync();

async Task<ulong> Run(string sql, params object?[] args)
{
  await using var cmd = new MySqlCommand(sql, db);
  for (var i = 0; i < args.Length; i++) cmd.Parameters.AddWithValue($"@{i}", args[i] ?? DBNull.Value);
  await cmd.ExecuteNonQueryAsync();
  return (ulong)cmd.LastInsertedId;
}

async Task<string> Scalar(string sql, params object?[] args)
{
  await using var cmd = new MySqlCommand(sql, db);
  for (var i = 0; i < args.Length; i++) cmd.Parameters.AddWithValue($"@{i}", args[i] ?? DBNull.Value);
  return Convert.ToString(await cmd.ExecuteScalarAsync()) ?? "";
}

async Task<string> Code(Func<Task> operation)
{
  try { await operation(); return "ok"; }
  catch (AppException error) { return error.ErrorCode; }
}

var tag = Guid.NewGuid().ToString("N")[..8];
var org = await Run("INSERT INTO organizations (slug, name) VALUES (@0, 'Teststamm')", $"smoke-{tag}");
await Run("CALL seed_organization_roles(@0)", org);

async Task<ulong> User(string name)
{
  var id = await Run("INSERT INTO users (firstname, lastname, email) VALUES (@0, 'Test', @1)", name, $"{name}-{tag}@example.org");
  await Run("INSERT INTO organization_members (organization_id, user_id, status) VALUES (@0, @1, 'active')", org, id);
  await Run("INSERT INTO organization_member_roles (organization_id, user_id, role_id) SELECT @0, @1, id FROM roles WHERE organization_id = @0 AND role_key = 'Materialwart'", org, id);
  return id;
}

var anna = await User("anna");
var ben = await User("ben");
var outsider = await User("cara");

async Task<uint> Material(string name, string status = "Im Lager") =>
  (uint)await Run("INSERT INTO materials (organization_id, name, category, location, status, qr_code) VALUES (@0, @1, 'zelt', 'Regal A1', @2, @1)", org, name, status);

var today = ActionTaskRules.Today(DateTimeOffset.UtcNow);
async Task<ulong> Action(string title, int start, int end, ulong owner)
{
  var id = await Run("INSERT INTO actions (organization_id, title, start_date, end_date, created_by_user_id, participants_json) VALUES (@0, @1, @2, @3, @4, @5)",
    org, title, today.AddDays(start).ToDateTime(TimeOnly.MinValue), today.AddDays(end).ToDateTime(TimeOnly.MinValue), owner,
    $$"""[{"userId":"{{ben}}"}]""");
  return id;
}
Task<ulong> Book(ulong action, uint? material, uint? group = null, uint quantity = 1) =>
  Run("INSERT INTO action_material_items (organization_id, action_id, material_id, group_id, quantity) VALUES (@0, @1, @2, @3, @4)", org, action, material, group, quantity);

var kothe = await Material("KOTHE");
var poles = await Material("STANGEN");
var pot = await Material("TOPF");
var box = await Material("KISTE", "Defekt");
var axe = await Material("AXT");
var spare = await Material("RESERVE");
var away = await Material("UNTERWEGS", "Außer Haus");

var camp = await Action("Sommerlager", -3, 1, anna);
var trip = await Action("Herbstfahrt", -1, 2, anna);
var future = await Action("Winterlager", 1, 3, anna);

var group = (uint)await Run("INSERT INTO material_groups (organization_id, name, category, notes) VALUES (@0, 'Küche', 'zelt', '')", org);
await Run("INSERT INTO material_group_items (organization_id, group_id, material_id, amount, position) VALUES (@0, @1, @2, 1, 0), (@0, @1, @3, 1, 1)", org, group, pot, box);
var block = await Run("INSERT INTO action_planner_blocks (organization_id, action_id, block_date, start_minutes, end_minutes, title) VALUES (@0, @1, @2, 600, 660, 'Holz')", org, camp, today.ToDateTime(TimeOnly.MinValue));
await Run("INSERT INTO action_planner_block_materials (organization_id, block_id, material_id, quantity, position) VALUES (@0, @1, @2, 1, 0), (@0, @1, @3, 1, 1)", org, block, axe, kothe);

// Die Kothe steht doppelt: in der Liste und im Block. Die Stangen zählen trotz Menge 12 einmal.
await Book(camp, kothe);
await Book(camp, poles, quantity: 12);
await Book(camp, null, group);
await Book(trip, kothe);
await Book(future, spare);

string Show(IEnumerable<ScannerActionDto> actions) =>
  string.Join(", ", actions.Select(a => $"{a.Title} {a.Returned?.ToString() ?? "-"}/{a.Total?.ToString() ?? "-"}"));
async Task<string> List(ulong user) => Show((await repository.GetActionsAsync(user, org)).Items);
async Task<string> Open(ulong user, ulong action) =>
  string.Join(",", (await repository.GetOpenItemsAsync(user, org, action)).Items.Select(i => i.Name));
Task<ScannerMaterialDto> Scan(ulong user, string code) => repository.LookupByCodeAsync(user, org, code);
async Task<CreateMaterialReturnResponse> Return(ulong user, string code, ulong? action = null, string status = "Im Lager", uint? revision = null)
{
  var material = await Scan(user, code);
  return await repository.CreateReturnAsync(user, org, new CreateMaterialReturnRequest
  {
    MaterialId = material.Id, MaterialRevision = revision ?? material.Revision, ActionId = action?.ToString(), Status = status,
  });
}
Task<string> MaterialStatus(uint id) => Scalar("SELECT status FROM materials WHERE id = @0", id);

// Zählen und Sichtbarkeit
Equal("Sommerlager 0/5, Herbstfahrt 0/1", await List(anna), "Stand zu Beginn");
Equal("Sommerlager 0/5, Herbstfahrt 0/1", await List(ben), "Teilnehmende sehen denselben Stand");
Equal("", await List(outsider), "ohne Zugang keine Karten");
Equal("AXT,KISTE,KOTHE,STANGEN,TOPF", await Open(anna, camp), "offene Teile");
Equal("ACTION_ACCESS_REQUIRED", await Code(() => repository.GetOpenItemsAsync(outsider, org, camp)), "offene Teile ohne Zugang");
Equal("ACTION_NOT_FOUND", await Code(() => repository.GetOpenItemsAsync(anna, org, 999999999)), "unbekannte Aktion");

// Nachschlagen
Equal("Sommerlager 0/5, Herbstfahrt 0/1", Show((await Scan(anna, "KOTHE")).Actions), "mehrere Aktionen");
Equal("Sommerlager -/-", Show((await Scan(outsider, "TOPF")).Actions), "ohne Zugang nur der Name");
Equal("", Show((await Scan(anna, "RESERVE")).Actions), "Aktion hat noch nicht begonnen");

// Zuordnung
Equal("RETURN_ACTION_REQUIRED", await Code(() => Return(anna, "KOTHE")), "mehrere Aktionen brauchen eine Auswahl");
Equal("RETURN_ACTION_NOT_OPEN", await Code(() => Return(anna, "STANGEN", trip)), "falsche Aktion");
Equal("RETURN_ACTION_NOT_OPEN", await Code(() => Return(anna, "STANGEN", 999999999)), "erfundene Aktion");
var first = await Return(anna, "KOTHE", trip);
Equal("Herbstfahrt 1/1", Show([first.Action!]), "Stand nach der Rückgabe");
Equal("Sommerlager 0/5, Herbstfahrt 1/1", await List(anna), "vollständige Aktion bleibt kurz stehen");
Equal("Sommerlager 0/5", Show((await Scan(anna, "KOTHE")).Actions), "nur noch eine Aktion offen");
await Run("UPDATE material_returns SET returned_at = returned_at - INTERVAL 13 HOUR WHERE action_id = @0", trip);
Equal("Sommerlager 0/5", await List(anna), "nach zwölf Stunden ausgeblendet");

var automatic = await Return(outsider, "STANGEN");
Equal(camp.ToString(), automatic.ReturnEntry.ActionId, "einzige Aktion automatisch zugeordnet");
Equal("Sommerlager -/-", Show([automatic.Action!]), "Zahlen bleiben ohne Zugang leer");
Equal("Sommerlager 1/5", await List(ben), "andere sehen die Rückgabe");

// Zwei Personen scannen dasselbe Teil
var stale = (await Scan(ben, "AXT")).Revision;
await Return(anna, "AXT");
Equal("MATERIAL_REVISION_CONFLICT", await Code(() => Return(ben, "AXT", revision: stale)), "doppelt gescannt");
Equal("", Show((await Scan(ben, "AXT")).Actions), "schon zurück");
Equal<string?>(null, (await Return(ben, "UNTERWEGS")).ReturnEntry.ActionId, "von Hand außer Haus ohne Aktion");
Equal("Im Lager", await MaterialStatus(away), "von Hand außer Haus wieder im Lager");

// Mängel bleiben bestehen
await Return(anna, "KISTE");
Equal("Defekt", await MaterialStatus(box), "bekannter Defekt bleibt");
await repository.CreateDamageAsync(ben, org, new CreateDamageReportRequest
{
  MaterialId = pot, ActionId = camp.ToString(), Title = "Griff", Description = "Griff locker", MaterialStatus = "Beschädigt", UpdateMaterialStatus = false,
});
Equal("Sommerlager 3/5", await List(anna), "nur gemeldet zählt nicht");
Equal("Griff locker", (await Scan(anna, "TOPF")).KnownDamages.Single().Description, "bekannter Mangel beim Scannen");
await Return(anna, "TOPF");
Equal("Beschädigt", await MaterialStatus(pot), "unterwegs gemeldeter Mangel bleibt");
Equal("INVALID_ACTION", await Code(() => repository.CreateDamageAsync(ben, org, new CreateDamageReportRequest
{
  MaterialId = pot, ActionId = "999999999", Title = "x", Description = "",
})), "Meldung zu erfundener Aktion");

// Korrektur
var last = await Return(anna, "KOTHE", status: "Defekt");
Equal("Sommerlager 5/5", await List(anna), "Mangel zählt als zurück");
var corrected = await repository.CorrectReturnAsync(anna, org, ulong.Parse(last.ReturnEntry.Id), new CorrectMaterialReturnRequest
{
  ExpectedRevision = last.ReturnEntry.Revision, Reason = "Vertippt", Status = "Im Lager",
});
Equal(camp.ToString(), corrected.ReturnEntry.ActionId, "Korrektur behält die Aktion");
Equal("Im Lager", await MaterialStatus(kothe), "Korrektur ändert den Zustand");
Equal("Sommerlager 5/5", await List(anna), "Korrektur zählt einmal");

// Rückgängig
var hike = await Action("Wanderung", -1, 0, anna);
var rope = await Material("SEIL");
var lamp = await Material("LAMPE", "Außer Haus");
await Book(hike, rope);
await Book(hike, lamp);
Task<UndoMaterialReturnResponse> Undo(ulong user, CreateMaterialReturnResponse entry, uint? revision = null) =>
  repository.UndoReturnAsync(user, org, ulong.Parse(entry.ReturnEntry.Id),
    new UndoMaterialReturnRequest { ExpectedRevision = revision ?? entry.ReturnEntry.Revision });
Task<string> OpenDamages(uint material) =>
  Scalar("SELECT COUNT(*) FROM damage_reports WHERE material_id = @0 AND archived_at IS NULL", material);

var ropeReturn = await Return(anna, "SEIL");
Equal("ACCESS_DENIED", await Code(() => Undo(ben, ropeReturn)), "fremde Rückgabe");
Equal("RETURN_REVISION_CONFLICT", await Code(() => Undo(anna, ropeReturn, 99)), "veraltete Version");
var undone = await Undo(anna, ropeReturn);
Equal("Wanderung 0/2", Show([undone.Action!]), "nach dem Rückgängigmachen wieder offen");
Equal("Wanderung 0/2", Show(undone.Material.Actions), "Material nennt die wieder offene Aktion");
Equal("MATERIAL_RETURN_NOT_FOUND", await Code(() => Undo(anna, ropeReturn)), "zweimal rückgängig");
Equal("Wanderung 0/2", Show((await Scan(anna, "SEIL")).Actions), "lässt sich erneut zurückgeben");

var broken = await Return(anna, "LAMPE", status: "Defekt");
Equal("1", await OpenDamages(lamp), "Mangel mit der Rückgabe gemeldet");
await Undo(anna, broken);
Equal("Außer Haus", await MaterialStatus(lamp), "vorheriger Zustand zurück");
Equal("0", await OpenDamages(lamp), "Meldung mit zurückgenommen");

var inRepair = await Return(anna, "LAMPE", status: "Defekt");
await Run("UPDATE damage_reports SET repair_status = 'in_repair', revision = 2 WHERE return_id = @0", ulong.Parse(inRepair.ReturnEntry.Id));
Equal("DAMAGE_IN_PROGRESS", await Code(() => Undo(anna, inRepair)), "Mangel schon in Arbeit");
Equal("Defekt", await MaterialStatus(lamp), "abgelehntes Rückgängig ändert nichts");

var changed = await Return(anna, "SEIL");
await Run("UPDATE materials SET status = 'In Reparatur' WHERE id = @0", rope);
await Undo(anna, changed);
Equal("In Reparatur", await MaterialStatus(rope), "spätere Änderung von Hand bleibt");
await Run("UPDATE materials SET status = 'Im Lager' WHERE id = @0", rope);

var old = await Return(anna, "SEIL");
await Run("UPDATE material_returns SET returned_at = returned_at - INTERVAL 13 HOUR WHERE id = @0", ulong.Parse(old.ReturnEntry.Id));
Equal("RETURN_UNDO_EXPIRED", await Code(() => Undo(anna, old)), "nach zwölf Stunden nicht mehr");
var fixedEntry = await repository.CorrectReturnAsync(anna, org, ulong.Parse(old.ReturnEntry.Id), new CorrectMaterialReturnRequest
{
  ExpectedRevision = old.ReturnEntry.Revision, Reason = "Test", Status = "Im Lager",
});
Equal("RETURN_ALREADY_CORRECTED", await Code(() => Undo(anna, fixedEntry)), "korrigierte Rückgabe");

async Task<DamageReportDto> Report(ulong user, bool update) => await repository.CreateDamageAsync(user, org, new CreateDamageReportRequest
{
  MaterialId = rope, Title = "Riss", Description = "", MaterialStatus = "Beschädigt", UpdateMaterialStatus = update,
});
Task<uint> UndoReport(ulong user, DamageReportDto report, string? previous = null) =>
  repository.UndoDamageAsync(user, org, ulong.Parse(report.Id), new UndoDamageReportRequest { ExpectedRevision = report.Revision, PreviousMaterialStatus = previous });
var report = await Report(anna, true);
Equal("ACCESS_DENIED", await Code(() => UndoReport(ben, report)), "fremde Meldung");
await UndoReport(anna, report, "Im Lager");
Equal("Im Lager", await MaterialStatus(rope), "Meldung zurückgenommen, Zustand wie vorher");
Equal("0", await OpenDamages(rope), "Meldung ist weg");
await Run("UPDATE actions SET archived_at = CURRENT_TIMESTAMP(6) WHERE id = @0", hike);

// Abhaken, Module, entfernte Einträge
await Book(camp, spare);
Equal("Sommerlager 5/6", await List(anna), "später ergänzt");
await Run("UPDATE actions SET module_planner = 0 WHERE id = @0", camp);
Equal("Sommerlager 4/5", await List(anna), "ohne Planer zählen Blöcke nicht");
await Run("UPDATE organizations SET disabled_modules = 1 WHERE id = @0", org);
Equal("", await List(anna), "Modul Aktionen aus");
Equal("", Show((await Scan(anna, "RESERVE")).Actions), "Modul Aktionen aus beim Scannen");
await Run("UPDATE organizations SET disabled_modules = 0 WHERE id = @0", org);
await Run("INSERT INTO action_task_states (organization_id, action_id, task_key, status, set_at) VALUES (@0, @1, 'return', 'done', UTC_TIMESTAMP(6))", org, camp);
Equal("", await List(anna), "als erledigt abgehakt");
Equal("", Show((await Scan(anna, "RESERVE")).Actions), "abgehakte Aktion ist nicht mehr offen");

// Mängel im Logbuch
var database = new DatabaseService(new Database(configuration));
var logbook = new MaterialLogRepository(database);
var groupLogbook = new MaterialGroupLogRepository(database);
async Task<string> Log(uint material) => string.Join(", ", (await logbook.GetAsync(anna, org, material, null)).Entries
  .Where(e => e.EntryType == "issue")
  .Select(e => $"{e.MaterialStatus ?? "-"}: {e.Body} ({(e.IsResolved ? "behoben" : "offen")})"));
async Task Resolve(uint material, bool resolved = true)
{
  var entry = (await logbook.GetAsync(anna, org, material, null)).Entries.First(e => e.EntryType == "issue" && e.IsResolved != resolved);
  await logbook.UpdateFlagsAsync(anna, org, material, ulong.Parse(entry.Id), entry.Revision, new MaterialLogFlagsValues(null, resolved));
}
Task<DamageReportDto> Damage(uint material, string status, string description) =>
  repository.CreateDamageAsync(anna, org, new CreateDamageReportRequest
  {
    MaterialId = material, Title = status, Description = description, MaterialStatus = status, UpdateMaterialStatus = true,
  });
async Task SetRepair(DamageReportDto report, string repairStatus)
{
  var revision = uint.Parse(await Scalar("SELECT revision FROM damage_reports WHERE id = @0", report.Id));
  await repository.UpdateDamageStatusAsync(anna, org, ulong.Parse(report.Id), new UpdateDamageStatusRequest
  {
    Revision = revision, RepairStatus = repairStatus, UpdateMaterialStatus = true,
  });
}
Task<string> Repair(DamageReportDto report) => Scalar("SELECT repair_status FROM damage_reports WHERE id = @0", report.Id);

var tent = await Material("ZELT");
var tents = (uint)await Run("INSERT INTO material_groups (organization_id, name, category, notes) VALUES (@0, 'Zelte', 'zelt', '')", org);
await Run("INSERT INTO material_group_items (organization_id, group_id, material_id, amount, position) VALUES (@0, @1, @2, 1, 0)", org, tents, tent);
var tear = await Damage(tent, "Beschädigt", "Riss im Dach");
Equal("Beschädigt: Riss im Dach (offen)", await Log(tent), "Meldung steht im Logbuch");
Equal("Riss im Dach", string.Join(",", (await groupLogbook.GetFeedAsync(anna, org, tents, default)).Entries.Select(e => e.Body)), "Meldung steht im Gruppenlogbuch");
await Resolve(tent);
Equal("resolved", await Repair(tear), "im Logbuch behoben schließt die Meldung");
Equal("Im Lager", await MaterialStatus(tent), "im Logbuch behoben, wieder im Lager");
await Resolve(tent, false);
Equal("open", await Repair(tear), "im Logbuch wieder geöffnet");
Equal("Beschädigt", await MaterialStatus(tent), "wieder geöffnet, wieder beschädigt");
await SetRepair(tear, "in_repair");
Equal("Beschädigt: Riss im Dach (offen)", await Log(tent), "in Reparatur bleibt im Logbuch offen");
await SetRepair(tear, "resolved");
Equal("Beschädigt: Riss im Dach (behoben)", await Log(tent), "in der Übersicht behoben schließt den Eintrag");

var stove = await Material("KOCHER");
await Damage(stove, "Leer", "");
await Damage(stove, "Defekt", "Ventil klemmt");
Equal("Defekt: Ventil klemmt (offen), -: Leer (offen)", await Log(stove), "Zustand ohne Schweregrad steht im Text");
await Resolve(stove);
Equal("Leer", await MaterialStatus(stove), "älterer Mangel bleibt bestehen");
await Resolve(stove);
Equal("Im Lager", await MaterialStatus(stove), "letzter Mangel behoben");

var tarp = await Material("PLANE", "Außer Haus");
var tarpReturn = await Return(anna, "PLANE", status: "Defekt");
Equal("Defekt", (await logbook.GetAsync(anna, org, tarp, null)).Entries.Single().MaterialStatus, "Rückgabe mit Mangel steht im Logbuch");
await Undo(anna, tarpReturn);
Equal("", await Log(tarp), "Rückgabe zurückgenommen, Eintrag weg");
await Damage(tarp, "Defekt", "Loch");
var hole = (await logbook.GetAsync(anna, org, tarp, null)).Entries.Single();
await logbook.ArchiveAsync(anna, org, tarp, ulong.Parse(hole.Id), hole.Revision);
Equal("0", await OpenDamages(tarp), "Eintrag gelöscht, Meldung weg");

Console.WriteLine(failed == 0 ? "Alle Prüfungen bestanden." : $"{failed} Prüfungen fehlgeschlagen.");
return failed == 0 ? 0 : 1;
