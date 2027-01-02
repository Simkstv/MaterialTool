// Braucht eine leere Testdatenbank mit Basisschema und allen Migrationen, deren Name auf „_smoke“ endet.
// Ausführen: NEWS_SMOKE_DB="Server=…;Database=mt_smoke;…" dotnet run --project tests/NewsSmoke
using Backend.Data;
using Backend.DTOs.Action;
using Backend.DTOs.News;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.Extensions.Configuration;
using MySqlConnector;

var connectionString = Environment.GetEnvironmentVariable("NEWS_SMOKE_DB");
if (string.IsNullOrWhiteSpace(connectionString)
    || !new MySqlConnectionStringBuilder(connectionString).Database.EndsWith("_smoke", StringComparison.Ordinal))
{
  Console.Error.WriteLine("NEWS_SMOKE_DB fehlt oder zeigt nicht auf eine Datenbank mit der Endung _smoke.");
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
var database = new DatabaseService(new Database(configuration));
var actions = new ActionRepository(database);
var news = new NewsRepository(database);
await using var db = new MySqlConnection(connectionString);
await db.OpenAsync();

async Task<ulong> Run(string sql, params object?[] args)
{
  await using var cmd = new MySqlCommand(sql, db);
  for (var i = 0; i < args.Length; i++) cmd.Parameters.AddWithValue($"@{i}", args[i] ?? DBNull.Value);
  await cmd.ExecuteNonQueryAsync();
  return (ulong)cmd.LastInsertedId;
}

var tag = Guid.NewGuid().ToString("N")[..8];
var org = await Run("INSERT INTO organizations (slug, name) VALUES (@0, 'Teststamm')", $"news-{tag}");
await Run("CALL seed_organization_roles(@0)", org);

async Task<ulong> User(string name, string role)
{
  var id = await Run("INSERT INTO users (firstname, lastname, email) VALUES (@0, 'Test', @1)", name, $"{name}-{tag}@example.org");
  await Run("INSERT INTO organization_members (organization_id, user_id, status) VALUES (@0, @1, 'active')", org, id);
  await Run("INSERT INTO organization_member_roles (organization_id, user_id, role_id) SELECT @0, @1, id FROM roles WHERE organization_id = @0 AND role_key = @2", org, id, role);
  return id;
}

var miriam = await User("Miriam", "OrganizationAdmin");
var ben = await User("Ben", "Materialwart");
var cara = await User("Cara", "OrganizationAdmin");

// Neueste zuerst: „bereich/art: Satz | Betreff“
async Task<string> Feed(ulong user) => string.Join("\n", (await news.GetAsync(user, org)).Items
  .Select(i => $"{i.Scope}/{i.Kind}: {$"{i.Actor} {i.Text}".Trim()} | {i.Subject}"));
async Task Clear(ulong user)
{
  var ids = (await news.GetAsync(user, org)).Items.SelectMany(i => i.SourceIds).Select(ulong.Parse).ToList();
  if (ids.Count > 0) await news.DismissAsync(user, org, ids);
}
async Task<string> Code(Func<Task> operation)
{
  try { await operation(); return "ok"; }
  catch (AppException error) { return error.ErrorCode; }
}

ActionWriteValues Camp(string start, string end, string place, uint? revision = null) => new(
  "Sommerlager", DateOnly.Parse(start), DateOnly.Parse(end), "Stamm", "tent", "indigo", [], place, "", null, null,
  null, null, "TN", [], null, [], revision);

var camp = await actions.CreateAsync(miriam, org, Camp("2027-07-30", "2027-08-02", "Westerwald"));
var campId = ulong.Parse(camp.Id);
Equal("organization/action: Miriam hat eine Aktion erstellt | Sommerlager", await Feed(ben), "neue Aktion sehen alle");
Equal("", await Feed(miriam), "eigene Änderungen fehlen");

await actions.UpdateAsync(miriam, org, campId, Camp("2027-08-06", "2027-08-08", "Westerwald", camp.Revision));
Equal("organization/action: Miriam hat eine Aktion erstellt | Sommerlager", await Feed(ben), "Termin fremder Aktionen fehlt");
Equal("organization/action: Miriam hat eine Aktion erstellt | Sommerlager", await Feed(cara), "Admins sind nicht automatisch beteiligt");

await Clear(ben);
await actions.SetPersonAsync(miriam, org, campId, ben, lead: false);
Equal("personal/membership: Miriam hat dich aufgenommen | Sommerlager\npersonal/schedule: Sommerlager verschoben | Jetzt 6.–8. August", await Feed(ben), "Aufnahme");
await Clear(ben);

async Task<uint> Revision() => (await actions.GetByIdAsync(miriam, org, campId)).Revision;
await actions.UpdateAsync(miriam, org, campId, Camp("2027-08-06", "2027-08-08", "Westerwald", await Revision()));
Equal("", await Feed(ben), "Speichern ohne Terminänderung ist keine Neuigkeit");
await actions.UpdateAsync(miriam, org, campId, Camp("2027-07-30", "2027-08-02", "Eifel", await Revision()));
Equal("personal/schedule: Sommerlager: Termin und Ort neu | 30. Juli – 2. August, Eifel", await Feed(ben), "Termin und Ort");
await Clear(ben);

ActionTaskWriteValues Todo(string title, bool done = false, ulong? to = null, uint? revision = null) =>
  new(title, done, null, to, null, revision, null, false);
var bus = await actions.CreateTaskAsync(miriam, org, campId, Todo("Bus buchen"));
var wood = await actions.CreateTaskAsync(miriam, org, campId, Todo("Feuerholz"));
Equal("action/task: Miriam hat 2 Aufgaben erstellt | Feuerholz, Bus buchen", await Feed(ben), "Aufgaben zusammengefasst");
await Clear(ben);
bus = await actions.UpdateTaskAsync(miriam, org, campId, ulong.Parse(bus.Id), Todo("Bus buchen", to: ben, revision: bus.Revision));
Equal("personal/task: Miriam hat dir eine Aufgabe gegeben | Bus buchen", await Feed(ben), "Aufgabe zugewiesen");
bus = await actions.UpdateTaskAsync(miriam, org, campId, ulong.Parse(bus.Id), Todo("Bus mieten", to: ben, revision: bus.Revision));
Equal("personal/task: Miriam hat dir eine Aufgabe gegeben | Bus buchen", await Feed(ben), "Umbenennen weist nicht neu zu");
await Clear(ben);
bus = await actions.UpdateTaskAsync(miriam, org, campId, ulong.Parse(bus.Id), Todo("Bus mieten", true, ben, bus.Revision));
await actions.UpdateTaskAsync(miriam, org, campId, ulong.Parse(bus.Id), Todo("Bus gemietet", true, ben, bus.Revision));
Equal("action/task: Miriam hat eine Aufgabe erledigt | Bus mieten", await Feed(ben), "erledigt zählt nur beim Abhaken");
await Clear(ben);

foreach (var name in new[] { "Heringe", "Planen", "Seile", "Hammer" })
{
  var id = (uint)await Run("INSERT INTO materials (organization_id, name, category, location, status, qr_code) VALUES (@0, @1, 'zelt', 'Regal A1', 'Im Lager', @2)", org, name, $"{name}-{tag}");
  await actions.CreateMaterialItemAsync(miriam, org, campId, new(id, null, 1, "", null, null));
}
var packed = (await news.GetAsync(ben, org)).Items.Single();
Equal("hat 4 Dinge zur Packliste ergänzt | Hammer, Seile und 2 weitere", $"{packed.Text} | {packed.Subject}", "Packliste zusammengefasst");
Equal($"{campId} Sommerlager 4", $"{packed.ActionId} {packed.ActionTitle} {packed.SourceIds.Count}", "Packliste gehört zur Aktion");

// Löschen gilt nur für die Person und lässt sich zurücknehmen.
await actions.SetPersonAsync(miriam, org, campId, cara, lead: false);
await Clear(ben);
Equal("", await Feed(ben), "gelöscht");
Equal(true, (await Feed(cara)).Contains("Dinge zur Packliste"), "für andere noch da");
await news.RestoreAsync(ben, org, packed.SourceIds.Select(ulong.Parse).ToList());
Equal("action/material: Miriam hat 4 Dinge zur Packliste ergänzt | Hammer, Seile und 2 weitere", await Feed(ben), "zurückgeholt");
await Clear(ben);

var kitchen = await actions.CreateWorkgroupAsync(miriam, org, campId, new("AK Küche", "users", "custom", [cara], null, null, null, false));
Equal("action/team: Miriam hat eine Person hinzugefügt | AK Küche", await Feed(ben), "andere im Arbeitskreis");
await Clear(ben);
await actions.ReplaceWorkgroupMembersAsync(miriam, org, campId, ulong.Parse(kitchen.Id), new([cara, ben], kitchen.Revision));
Equal("personal/membership: Miriam hat dich zu AK Küche hinzugefügt | Sommerlager", await Feed(ben), "selbst im Arbeitskreis");
await Clear(ben);

// Schäden nur für Personen, die sie bearbeiten dürfen, und nur solange sie offen sind.
var reader = await User("Lena", "Reader");
var kohte = (uint)await Run("INSERT INTO materials (organization_id, name, category, location, status, qr_code) VALUES (@0, 'Kohte 3', 'zelt', 'Regal A1', 'Im Lager', @1)", org, $"K3-{tag}");
var damage = await Run("INSERT INTO damage_reports (organization_id, material_id, title, description, material_status, reported_by_user_id) VALUES (@0, @1, 'Riss', '', 'Defekt', @2)", org, kohte, cara);
await Run("INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details) VALUES (@0, @1, 'Damage.create', 'damage_report', @2, JSON_OBJECT('materialId', @3))", org, cara, damage.ToString(), kohte);
Equal("personal/damage: Cara hat einen Schaden gemeldet | Kohte 3", await Feed(ben), "Schaden");
Equal(false, (await Feed(reader)).Contains("Schaden"), "Schaden ohne Zuständigkeit");
await Run("UPDATE damage_reports SET archived_at = CURRENT_TIMESTAMP(6) WHERE id = @0", damage);
Equal("", await Feed(ben), "zurückgenommener Schaden");

// Löschen dürfen nur der betroffene AK, wer die Aufgabe angelegt hat und die AK-Leitung.
var crew = await actions.CreateWorkgroupAsync(miriam, org, campId, new("AK Aufbau", "users", "custom", [reader], null, null, null, false));
async Task<(string Shown, string Result)> Delete(ulong user)
{
  var task = await actions.CreateTaskAsync(ben, org, campId, new("Zelte zählen", false, null, null, null, null, ulong.Parse(crew.Id), true));
  var shown = (await actions.GetTaskOverviewAsync(user, org, campId)).Items.Single(i => i.Id == $"custom:{task.Id}").CanDelete;
  var result = await Code(() => actions.ArchiveTaskAsync(user, org, campId, ulong.Parse(task.Id), task.Revision));
  if (result != "ok") await actions.ArchiveTaskAsync(ben, org, campId, ulong.Parse(task.Id), task.Revision);
  return (shown ? "ja" : "nein", result);
}
Equal(("ja", "ok"), await Delete(reader), "AK-Mitglied löscht");
Equal(("ja", "ok"), await Delete(ben), "Ersteller löscht");
Equal(("ja", "ok"), await Delete(miriam), "AK-Leitung löscht");
Equal(("nein", "ACTION_TASK_DELETE_FORBIDDEN"), await Delete(cara), "andere löschen nicht");
await Clear(ben);

await actions.ArchiveAsync(miriam, org, campId, await Revision());
Equal("personal/archive: Sommerlager wurde archiviert | Von Miriam", await Feed(ben), "Archivierung");
await Clear(ben);
// Protokolleinträge lassen sich nicht nachträglich ändern, deshalb gleich mit altem Datum.
foreach (var (days, name) in new[] { (29, "Dal"), (31, "Stockbrot") })
  await Run("INSERT INTO audit_logs (organization_id, actor_user_id, action, target_id, details, created_at) VALUES (@0, @1, 'Cookbook.recipe.create', '1', JSON_OBJECT('name', @2), CURRENT_TIMESTAMP(6) - INTERVAL @3 DAY)", org, miriam, name, days);
Equal("organization/recipe: Miriam hat ein Rezept angelegt | Dal", await Feed(ben), "nach 30 Tagen weg");

Equal("INVALID_NEWS_IDS", await Code(() => Task.FromResult(new NewsDismissRequest { Ids = [] }.Validate())), "leere Auswahl");
Equal("INVALID_NEWS_IDS", await Code(() => Task.FromResult(new NewsDismissRequest { Ids = ["1) OR (1=1"] }.Validate())), "nur Zahlen");

Console.WriteLine(failed == 0 ? "Alle Prüfungen bestanden." : $"{failed} Prüfungen fehlgeschlagen.");
return failed == 0 ? 0 : 1;

