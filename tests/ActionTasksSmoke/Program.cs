// Ausführen: dotnet run --project tests/ActionTasksSmoke
using Backend.Services;

var failed = 0;
void Equal<T>(T expected, T actual, string name)
{
  if (EqualityComparer<T>.Default.Equals(expected, actual)) return;
  failed++;
  Console.Error.WriteLine($"FEHLER {name}\n  erwartet: {expected}\n  erhalten: {actual}");
}

DateOnly D(string value) => DateOnly.ParseExact(value, "yyyy-MM-dd");
AutoTask? Find(ActionTaskFacts facts, string today, string key) =>
  ActionTaskRules.Evaluate(facts, D(today)).SingleOrDefault(t => t.Key == key);
string Status(ActionTaskFacts facts, string today, string key) => Find(facts, today, key)?.Status ?? "-";
string Keys(ActionTaskFacts facts, string today) =>
  string.Join(",", ActionTaskRules.Evaluate(facts, D(today)).Select(t => t.Key));
Dictionary<string, TaskState> State(string key, string status, string? fingerprint = null) =>
  new() { [key] = new TaskState(status, fingerprint, new DateTime(2027, 6, 1, 10, 0, 0)) };

var lead = new TaskWorkgroup(1, "AK Leitung", "lead", null, 1, true);
var kitchen = new TaskWorkgroup(2, "AK Küche", "custom", "kitchen", 1, false);
var open = new TaskWorkgroup(9, "Nicht zugeteilt", "other", null, 0, false);

// Drei Tage, Freitag bis Sonntag.
var camp = new ActionTaskFacts { StartDate = D("2027-07-02"), EndDate = D("2027-07-04"), Workgroups = [lead, kitchen, open] };

// Richtwerte und Beginn von „jetzt“: 4 Wochen vorher bei mindestens einem Monat Vorlauf, sonst 1 Woche.
foreach (var (key, target, lastLater, firstNow) in new[]
{
  ("team", "2027-01-02", "2026-12-04", "2026-12-05"),
  ("location", "2027-01-02", "2026-12-04", "2026-12-05"),
  ("participants", "2027-05-02", "2027-04-03", "2027-04-04"),
  ("schedule", "2027-06-02", "2027-05-04", "2027-05-05"),
  ("recipes", "2027-06-02", "2027-05-04", "2027-05-05"),
  ("material", "2027-06-11", "2027-06-03", "2027-06-04"),
  ("shopping", "2027-06-25", "2027-06-17", "2027-06-18"),
  ("print", "2027-06-29", "2027-06-21", "2027-06-22"),
})
{
  Equal(D(target), Find(camp, lastLater, key)!.TargetDate, $"{key} Richtwert");
  Equal("later", Status(camp, lastLater, key), $"{key} noch später");
  Equal("now", Status(camp, firstNow, key), $"{key} jetzt");
}
Equal("now", Status(camp, "2027-07-01", "team"), "nach dem Richtwert weiter jetzt");

// Ab dem ersten Tag keine Planung mehr, nach dem Ende nur die Rückgabe.
var ready = camp with { HasLocation = true };
Equal("done", Status(ready, "2027-07-01", "location"), "Ort erledigt");
Equal("", Keys(ready, "2027-07-02"), "erster Tag ohne Planung");
Equal("", Keys(ready, "2027-07-04"), "letzter Tag ohne Rückgabe");
Equal("return", Keys(ready, "2027-07-05"), "Tag nach dem Ende");
Equal("now", Status(camp, "2027-07-05", "return"), "Rückgabe sofort jetzt");
Equal(D("2027-07-11"), Find(camp, "2027-07-05", "return")!.TargetDate, "Rückgabe Richtwert");
var returned = Find(camp with { States = State("return", "done") }, "2027-08-01", "return")!;
Equal("done", returned.Status, "Rückgabe erledigt");
Equal(new DateTime(2027, 6, 1, 10, 0, 0), returned.CompletedAtUtc, "Rückgabe Zeitpunkt");
Equal<DateTime?>(null, Find(ready, "2027-06-01", "location")!.CompletedAtUtc, "Zeitpunkt unbekannt");

// Module der Aktion und der Organisation.
Equal("team,location,participants,schedule,recipes,shopping,print,material", Keys(camp, "2027-06-01"), "alle Module");
Equal("team,location,participants,shopping,material", Keys(camp with { PlannerEnabled = false }, "2027-06-01"), "ohne Planer");
Equal("team,location,participants,schedule,recipes,print,material", Keys(camp with { ShoppingEnabled = false }, "2027-06-01"), "ohne Einkauf");
Equal("team,location,participants,schedule,material", Keys(camp with { CookbookEnabled = false }, "2027-06-01"), "ohne Kochbuch");
Equal("", Keys(camp with { MaterialEnabled = false }, "2027-07-05"), "ohne Material keine Rückgabe");

// Zuständigkeit: eigener AK, sonst die Leitung.
var recipesTask = Find(camp, "2027-06-01", "recipes")!;
Equal("AK Küche", recipesTask.Workgroup!.Name, "Küche zuständig");
Equal(false, recipesTask.Workgroup.HasActor, "nicht meine Aufgabe");
Equal("AK Leitung", Find(camp, "2027-06-01", "schedule")!.Workgroup!.Name, "ohne AK Programm die Leitung");
Equal(true, Find(camp, "2027-06-01", "material")!.Workgroup!.HasActor, "Leitung: meine Aufgabe");
Equal<TaskWorkgroup?>(null, Find(camp with { Workgroups = [] }, "2027-06-01", "team")!.Workgroup, "ganz ohne AK");

// Nicht nötig entfällt für alle.
Equal(false, Keys(camp with { States = State("location", "not_needed") }, "2027-06-01").Contains("location"), "nicht nötig");

// Team
Equal("1 von 2 AKs", Find(camp, "2027-06-01", "team")!.ProgressLabel, "Leitung allein zählt nicht");
var twoLeads = lead with { ActiveMembers = 2 };
Equal("done", Status(camp with { Workgroups = [twoLeads, kitchen, open] }, "2027-06-01", "team"), "Team vollständig");
Equal("now", Status(camp with { Workgroups = [twoLeads, kitchen with { ActiveMembers = 0 }] }, "2027-06-01", "team"), "AK leer");
var oneDay = camp with { EndDate = camp.StartDate, Workgroups = [twoLeads, kitchen with { ActiveMembers = 0 }] };
Equal("done", Status(oneDay, "2027-06-01", "team"), "eintägig reicht die Leitung");
Equal<string?>(null, Find(oneDay, "2027-06-01", "team")!.ProgressLabel, "eintägig ohne AK-Zähler");

// Tagesplan: Lücken zwischen 9 und 20 Uhr
ulong nextId = 100;
TaskPlannerBlock Block(string date, double from, double to, bool meal = false) =>
  new(nextId++, D(date), (int)(from * 60), (int)(to * 60), meal);
bool Filled(bool first, bool last, params (double From, double To)[] blocks) =>
  ActionTaskRules.IsDayFilled(blocks.Select(b => Block("2027-07-03", b.From, b.To)), first, last);

Equal(false, Filled(false, false), "leerer Tag");
Equal(false, Filled(true, false), "leerer erster Tag");
Equal(true, Filled(false, false, (12, 14), (17, 17.5)), "Lücken von genau drei Stunden");
Equal(false, Filled(false, false, (12.25, 14), (17, 18)), "Lücke am Morgen");
Equal(false, Filled(false, false, (12, 13.5), (17, 18)), "Lücke am Mittag");
Equal(false, Filled(false, false, (12, 14), (15, 16.5)), "Lücke am Abend");
Equal(true, Filled(false, false, (8, 19), (10, 11)), "kurzer Block im langen");
Equal(true, Filled(false, false, (22, 23), (9, 12), (15, 18)), "Block nach 20 Uhr");
Equal(true, Filled(true, false, (17, 18)), "erster Tag ab erstem Block");
Equal(true, Filled(true, false, (21, 22)), "Anreise am späten Abend");
Equal(false, Filled(true, false, (12, 13)), "erster Tag bis 20 Uhr");
Equal(true, Filled(false, true, (9, 10), (11, 12)), "letzter Tag bis letztem Block");
Equal(false, Filled(false, true, (13, 14)), "letzter Tag ab 9 Uhr");
Equal(true, Filled(false, true, (7, 8)), "Abreise vor 9 Uhr");

var planned = camp with { Blocks = [Block("2027-07-02", 17, 18), Block("2027-07-03", 12, 14), Block("2027-07-04", 9, 12)] };
Equal(new TaskProgress(2, 3), Find(planned, "2027-06-01", "schedule")!.Progress, "Tage gezählt");
planned = planned with { Blocks = [.. planned.Blocks, Block("2027-07-03", 17, 18, meal: true)] };
Equal("done", Status(planned, "2027-06-01", "schedule"), "alle Tage gefüllt");
var single = camp with { EndDate = camp.StartDate, Blocks = [Block("2027-07-02", 10, 11)] };
Equal("now", Status(single, "2027-06-01", "schedule"), "eintägig mit einem Block");
Equal("done", Status(single with { Blocks = [.. single.Blocks, Block("2027-07-02", 18, 19)] }, "2027-06-01", "schedule"), "eintägig mit zwei Blöcken");

// Rezepte
Equal<TaskProgress?>(null, Find(camp, "2027-06-01", "recipes")!.Progress, "kein Essensblock");
Equal("now", Status(camp, "2027-06-01", "recipes"), "ohne Essensblock offen");
var meals = camp with { Blocks = [new(1, D("2027-07-02"), 720, 780, true), new(2, D("2027-07-03"), 720, 780, true)], Recipes = [new(1, 50, 3)] };
Equal(new TaskProgress(1, 2), Find(meals, "2027-06-01", "recipes")!.Progress, "ein Essen ohne Rezept");
var cooked = meals with { Recipes = [new(1, 50, 3), new(1, 51, 1), new(2, 50, 3)] };
Equal("now", Status(cooked, "2027-06-01", "recipes"), "Rezepte fertig, Tagesplan offen");
Equal<TaskProgress?>(null, Find(cooked, "2027-06-01", "recipes")!.Progress, "kein voller Ring bei offenem Tagesplan");
Equal("Tagesplan noch offen", Find(cooked, "2027-06-01", "recipes")!.ProgressLabel, "Grund bei offenem Tagesplan");
Equal("done", Status(cooked with { States = State("schedule", "not_needed") }, "2027-06-01", "recipes"), "Tagesplan nicht nötig");
// Alle Tage von Hand fertig: Jetzt steht fest, welche Mahlzeiten es gibt.
cooked = cooked with { DayStates = new[] { "2027-07-02", "2027-07-03", "2027-07-04" }.ToDictionary(D, _ => true) };
Equal("done", Status(cooked, "2027-06-01", "recipes"), "alle Essen mit Rezept");
Equal("now", Status(cooked with { Recipes = meals.Recipes }, "2027-06-01", "recipes"), "Tagesplan fertig, Rezept fehlt");

Equal(new TaskProgress(1, 2), Find(meals with { Recipes = [], Blocks = [meals.Blocks[0], meals.Blocks[1] with { NoRecipe = true }] }, "2027-06-01", "recipes")!.Progress, "ohne Rezept zählt");

// Von Hand gesetzte Tage gehen vor.
Equal(new TaskProgress(2, 3), Find(planned with { DayStates = new Dictionary<DateOnly, bool> { [D("2027-07-03")] = false } }, "2027-06-01", "schedule")!.Progress, "voller Tag nicht fertig");
Equal("done", Status(single with { DayStates = new Dictionary<DateOnly, bool> { [D("2027-07-02")] = true } }, "2027-06-01", "schedule"), "eintägig von Hand fertig");

// In der Aktion selbst bleibt Erledigtes stehen, und die Rückgabe ist schon vorher zu sehen.
string Whole(ActionTaskFacts facts, string today) =>
  string.Join(",", ActionTaskRules.Evaluate(facts, D(today), wholeAction: true).Select(t => $"{t.Key}:{t.Status}"));
Equal(true, Whole(camp, "2027-06-01").EndsWith("return:later"), "Rückgabe später");
Equal("location:done,return:later", Whole(ready, "2027-07-04"), "letzter Tag in der Aktion");
Equal("location:done,return:now", Whole(ready, "2027-07-05"), "nach dem Ende in der Aktion");

// Einkaufslisten
Equal("now", Status(camp, "2027-06-20", "shopping"), "keine Liste");
Equal("done", Status(camp with { PlannerEnabled = false, ShoppingListCount = 1 }, "2027-06-20", "shopping"), "ohne Planer reicht eine Liste");
Equal("done", Status(cooked with { PlannerEnabled = false, ShoppingListCount = 1 }, "2027-06-20", "shopping"), "Planer aus: alte Rezepte egal");
var partly = cooked with { ShoppingListCount = 1, ShoppingEntryKeys = new HashSet<string> { "1-50", "2-50" } };
Equal(new TaskProgress(2, 3), Find(partly, "2027-06-20", "shopping")!.Progress, "ein Rezept fehlt");
Equal("now", Status(partly, "2027-06-20", "shopping"), "Liste unvollständig");
Equal("done", Status(partly with { ShoppingEntryKeys = new HashSet<string> { "1-50", "2-50", "1-51" } }, "2027-06-20", "shopping"), "alle auf der Liste");
var early = Find(meals with { ShoppingListCount = 1, ShoppingEntryKeys = new HashSet<string> { "1-50" } }, "2027-06-20", "shopping")!;
Equal(("now", (TaskProgress?)null, "Rezepte noch offen"), (early.Status, early.Progress, early.ProgressLabel), "Liste vor den Rezepten");
Equal("now", Status(camp with { ShoppingListCount = 1 }, "2027-06-20", "shopping"), "Liste ohne geplante Rezepte");
Equal("done", Status(camp with { ShoppingListCount = 1, States = State("recipes", "not_needed") }, "2027-06-20", "shopping"), "Rezepte nicht nötig, Liste reicht");

// Gedruckt gilt nur für den Stand der Rezepte.
var printed = cooked with { States = State("print", "done", ActionTaskRules.RecipeFingerprint(cooked.Recipes)) };
Equal("done", Status(printed, "2027-06-25", "print"), "gedruckt");
Equal("done", Status(printed with { Recipes = [.. cooked.Recipes.Reverse()] }, "2027-06-25", "print"), "Reihenfolge egal");
Equal("now", Status(printed with { Recipes = [new(1, 50, 4), new(1, 51, 1), new(2, 50, 4)] }, "2027-06-25", "print"), "Rezept geändert");
Equal("now", Status(printed with { Recipes = [.. cooked.Recipes, new(3, 52, 1)] }, "2027-06-25", "print"), "Rezept dazugekommen");
Equal<DateTime?>(null, Find(printed with { Recipes = [] }, "2027-06-25", "print")!.CompletedAtUtc, "veralteter Druck ohne Zeitpunkt");

// Erledigt lässt sich nur setzen, was die Daten nicht verraten.
Equal("print,material,return", string.Join(",", new[] { "team", "location", "participants", "schedule", "recipes", "shopping", "print", "material", "return" }
  .Where(k => ActionTaskRules.IsKnownKey(k) && ActionTaskRules.CanSetDone(k))), "von Hand");
Equal(false, ActionTaskRules.IsKnownKey("unknown"), "unbekannter Schlüssel");

// Von Hand gesetzt geht vor, und danach rechnet das System auf Wunsch wieder selbst.
var byHand = Find(camp with { States = State("location", "done") }, "2027-06-01", "location")!;
Equal(("done", true, (DateTime?)new DateTime(2027, 6, 1, 10, 0, 0)), (byHand.Status, byHand.IsManual, byHand.CompletedAtUtc), "von Hand erledigt");
var reopened = Find(cooked with { States = State("recipes", "open") }, "2027-06-01", "recipes")!;
Equal(("now", true, (TaskProgress?)null), (reopened.Status, reopened.IsManual, reopened.Progress), "von Hand geöffnet, kein voller Ring");
Equal(false, Find(ready with { States = State("location", "done") }, "2027-06-01", "location")!.IsManual, "von Hand wie die Daten");
Equal(false, Find(camp with { States = State("material", "done") }, "2027-06-01", "material")!.IsManual, "Material ist immer von Hand");
Equal("done", Status(cooked with { DayStates = new Dictionary<DateOnly, bool>(), States = State("schedule", "done") }, "2027-06-01", "recipes"), "Tagesplan von Hand fertig");
Equal("now", Status(cooked with { States = State("schedule", "open") }, "2027-06-01", "recipes"), "Tagesplan von Hand offen");
Equal("done", Status(camp with { ShoppingListCount = 1, States = State("recipes", "done") }, "2027-06-20", "shopping"), "Rezepte von Hand fertig, Liste reicht");

string? Store(ActionTaskFacts facts, string key, string? status) => ActionTaskRules.StateToStore(facts, D("2027-06-01"), key, status);
Equal("done", Store(camp, "location", "done"), "anders als die Daten");
Equal(null, Store(ready, "location", "done"), "wie die Daten, rechnet selbst weiter");
Equal("open", Store(ready, "location", "open"), "trotz Ort wieder offen");
Equal(null, Store(camp with { States = State("location", "done") }, "location", "open"), "zurück auf offen hebt das Häkchen auf");
Equal("open", Store(ready with { States = State("location", "done") }, "location", "open"), "inzwischen erledigt, trotzdem öffnen");
Equal(null, Store(camp, "print", "open"), "Druck hat keinen automatischen Stand");
Equal("not_needed", Store(ready, "location", "not_needed"), "nicht nötig bleibt");
Equal(null, Store(camp, "location", null), "automatisch");

// Startklar: vor dem Beginn alles erledigt, die Rückgabe zählt nicht mit.
var tiny = new ActionTaskFacts
{
  StartDate = D("2027-07-02"), EndDate = D("2027-07-04"), HasLocation = true, HasParticipantsCount = true,
  PlannerEnabled = false, ShoppingEnabled = false, Workgroups = [lead with { ActiveMembers = 2 }],
};
Equal(false, ActionTaskRules.IsReady(tiny, false, D("2027-06-01")), "Materialliste offen");
var allDone = tiny with { States = State("material", "done") };
Equal(true, ActionTaskRules.IsReady(allDone, false, D("2027-06-01")), "startklar trotz offener Rückgabe");
Equal(false, ActionTaskRules.IsReady(allDone, true, D("2027-06-01")), "eigene Aufgabe offen");
Equal(true, ActionTaskRules.IsReady(tiny with { States = State("material", "not_needed") }, false, D("2027-06-01")), "nicht nötig zählt nicht");
Equal(true, ActionTaskRules.IsReady(tiny, false, D("2027-07-02")), "ab dem ersten Tag keine Planung mehr");
Equal(false, ActionTaskRules.IsReady(tiny, true, D("2027-07-02")), "eigene Aufgabe auch während der Aktion");

// Löschen: betroffener AK, Ersteller oder AK-Leitung; ohne aktive Leitung springen Administratoren ein.
Equal(false, ActionTaskRules.CanDelete(false, false, false), "Unbeteiligte löschen nicht");
Equal(true, ActionTaskRules.CanDelete(true, false, false), "Ersteller löscht");
Equal(true, ActionTaskRules.CanDelete(false, true, false), "AK löscht");
Equal(true, ActionTaskRules.ManagesAction([lead with { ActiveMembers = 1, HasActor = true }], false), "AK-Leitung");
Equal(false, ActionTaskRules.ManagesAction([lead with { ActiveMembers = 1, HasActor = false }], true), "Admin neben aktiver Leitung");
Equal(true, ActionTaskRules.ManagesAction([lead with { ActiveMembers = 0, HasActor = false }], true), "Admin ohne aktive Leitung");

// „Heute“ in Berlin
Equal(D("2027-01-02"), ActionTaskRules.Today(DateTimeOffset.Parse("2027-01-01T23:00:00Z")), "Winterzeit");
Equal(D("2027-07-02"), ActionTaskRules.Today(DateTimeOffset.Parse("2027-07-01T22:00:00Z")), "Sommerzeit");
Equal(D("2027-07-01"), ActionTaskRules.Today(DateTimeOffset.Parse("2027-07-01T21:59:00Z")), "vor Mitternacht");

if (failed > 0) return 1;
Console.WriteLine("PASS: Regeln der automatischen Aufgaben.");
return 0;
