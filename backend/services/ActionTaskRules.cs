using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Backend.Services;

public sealed record TaskWorkgroup(
  ulong Id, string Name, string Kind, string? Responsibility, int ActiveMembers, bool HasActor
);

public sealed record TaskPlannerBlock(ulong Id, DateOnly Date, int StartMinutes, int EndMinutes, bool IsMeal, bool NoRecipe = false);

public sealed record TaskPlannedRecipe(ulong BlockId, ulong RecipeId, uint Revision)
{
  // Dieselbe Form speichern die Einkaufslisten.
  public string EntryKey => string.Create(CultureInfo.InvariantCulture, $"{BlockId}-{RecipeId}");
}

public sealed record TaskState(string Status, string? Fingerprint, DateTime SetAtUtc);

public sealed record TaskProgress(int Current, int Total);

// Alles, was die Regeln über eine Aktion wissen müssen. Die Modulangaben enthalten
// bereits die Module der Organisation (Kochbuch, Material).
public sealed record ActionTaskFacts
{
  public required DateOnly StartDate { get; init; }
  public required DateOnly EndDate { get; init; }
  public bool HasLocation { get; init; }
  public bool HasParticipantsCount { get; init; }
  public bool PlannerEnabled { get; init; } = true;
  public bool ShoppingEnabled { get; init; } = true;
  public bool MaterialEnabled { get; init; } = true;
  public bool CookbookEnabled { get; init; } = true;
  public IReadOnlyList<TaskWorkgroup> Workgroups { get; init; } = [];
  public IReadOnlyList<TaskPlannerBlock> Blocks { get; init; } = [];
  // Von Hand gesetzte Tage gehen den Blöcken vor.
  public IReadOnlyDictionary<DateOnly, bool> DayStates { get; init; } = new Dictionary<DateOnly, bool>();
  public IReadOnlyList<TaskPlannedRecipe> Recipes { get; init; } = [];
  public int ShoppingListCount { get; init; }
  public IReadOnlySet<string> ShoppingEntryKeys { get; init; } = new HashSet<string>();
  public IReadOnlyDictionary<string, TaskState> States { get; init; } = new Dictionary<string, TaskState>();
}

public sealed record AutoTask(
  string Key,
  string Title,
  TaskWorkgroup? Workgroup,
  string Status,
  DateOnly TargetDate,
  TaskProgress? Progress,
  string? ProgressLabel,
  DateTime? CompletedAtUtc,
  string? Tab,
  // Von Hand anders gesetzt, als es sich aus den Daten ergibt.
  bool IsManual = false
);

// Regeln für die automatischen Aufgaben einer Aktion, ohne Datenbankzugriff.
public static class ActionTaskRules
{
  public const string Now = "now";
  public const string Later = "later";
  public const string Done = "done";
  public const string NotNeeded = "not_needed";
  // Nur gespeichert: von Hand geöffnet, obwohl die Daten die Aufgabe erledigen.
  public const string Open = "open";

  private const int DayStart = 9 * 60;
  private const int DayEnd = 20 * 60;
  private const int MaxGap = 3 * 60;

  private static readonly string[] Keys =
    ["team", "location", "participants", "schedule", "recipes", "shopping", "print", "material", "return"];

  private static readonly TimeZoneInfo Berlin = TimeZoneInfo.FindSystemTimeZoneById("Europe/Berlin");

  public static bool IsKnownKey(string key) => Keys.Contains(key, StringComparer.Ordinal);

  // Diese Aufgaben hakt immer jemand von Hand ab. Alle anderen erledigen sich durch die Daten,
  // von Hand gesetzt geht aber vor.
  public static bool CanSetDone(string key) => key is "material" or "return" or "print";

  // Selbst angelegte Aufgaben löscht nur der betroffene Arbeitskreis, wer sie angelegt hat oder die AK-Leitung.
  public static bool CanDelete(bool isCreator, bool isInWorkgroup, bool managesAction) =>
    isCreator || isInWorkgroup || managesAction;

  // Hat die AK-Leitung kein aktives Mitglied, springen Administratoren ein.
  public static bool ManagesAction(IReadOnlyList<TaskWorkgroup> workgroups, bool isAdministrator)
  {
    var lead = workgroups.Where(w => w.Kind == "lead" && w.ActiveMembers > 0).ToList();
    return lead.Count > 0 ? lead.Any(w => w.HasActor) : isAdministrator;
  }

  public static DateOnly Today(DateTimeOffset now) =>
    DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, Berlin).DateTime);

  // wholeAction: In der Aktion selbst bleibt Erledigtes auch nach dem Beginn stehen,
  // und die Rückgabe ist schon vorher zu sehen.
  public static IReadOnlyList<AutoTask> Evaluate(ActionTaskFacts facts, DateOnly today, bool wholeAction = false)
  {
    var tasks = new List<AutoTask>();
    var start = facts.StartDate;

    // Ab dem ersten Aktionstag ist die Planung vorbei.
    if (today < start || wholeAction)
    {
      var (teamDone, teamProgress) = Team(facts);
      Add("team", "Team aufstellen", "lead", start.AddMonths(-6), teamDone, teamProgress, null,
        teamProgress is null ? null : $"{teamProgress.Current} von {teamProgress.Total} AKs");
      Add("location", "Ort festlegen", "lead", start.AddMonths(-6), facts.HasLocation);
      Add("participants", "Teilnehmendenzahl eintragen", "lead", start.AddMonths(-2), facts.HasParticipantsCount);

      if (facts.PlannerEnabled)
      {
        var schedule = Schedule(facts);
        Add("schedule", "Tagesplan füllen", "program", start.AddMonths(-1), IsComplete(schedule), schedule, "calendar");
      }

      if (facts.PlannerEnabled && facts.CookbookEnabled)
      {
        // Solange der Tagesplan Lücken hat, können noch Mahlzeiten dazukommen.
        AddOnceReady("recipes", "Rezepte auswählen", start.AddMonths(-1), Recipes(facts), "calendar",
          RecipesAreFinal(facts), "Tagesplan noch offen");
      }

      if (facts.ShoppingEnabled && facts.CookbookEnabled)
      {
        var shopping = Shopping(facts);
        if (shopping is null && (!facts.PlannerEnabled || ShoppingIsFinal(facts)))
          Add("shopping", "Einkaufslisten erstellen", "kitchen", start.AddDays(-7), facts.ShoppingListCount > 0, null, "shoppinglist");
        else
          AddOnceReady("shopping", "Einkaufslisten erstellen", start.AddDays(-7), shopping, "shoppinglist",
            ShoppingIsFinal(facts), "Rezepte noch offen");
      }

      if (facts.PlannerEnabled && facts.CookbookEnabled)
        Add("print", "Rezepte drucken", "kitchen", start.AddDays(-3), IsSetDone("print"), null, "calendar");

      if (facts.MaterialEnabled)
        Add("material", "Materialliste zusammenstellen", "material", start.AddDays(-21), IsSetDone("material"), null, "materiallist");
    }

    if ((today > facts.EndDate || wholeAction) && facts.MaterialEnabled)
      Add("return", "Material zurückbringen", "material", facts.EndDate.AddDays(7), IsSetDone("return"), null, "materiallist");

    return tasks;

    // Ist alles Bisherige erledigt, aber noch nicht alles geplant, steht statt „1 von 1“ der Grund da.
    void AddOnceReady(
      string key, string title, DateOnly target, TaskProgress? progress, string tab, bool isFinal, string waitingLabel
    )
    {
      var waiting = IsComplete(progress) && !isFinal;
      Add(key, title, "kitchen", target, IsComplete(progress) && isFinal, waiting ? null : progress, tab,
        waiting ? waitingLabel : null);
    }

    bool IsSetDone(string key) =>
      facts.States.TryGetValue(key, out var state) && state.Status == Done
      && (key != "print" || state.Fingerprint == RecipeFingerprint(facts.Recipes));

    void Add(
      string key, string title, string responsibility, DateOnly target, bool done,
      TaskProgress? progress = null, string? tab = null, string? progressLabel = null
    )
    {
      facts.States.TryGetValue(key, out var state);
      if (state?.Status == NotNeeded) return;
      var manual = ManualDone(facts, key);
      var isManual = manual is not null && manual != done;
      done = manual ?? done;
      if (!done && key != "return" && today >= start) return;
      var isDue = key == "return" ? today > facts.EndDate : IsDue(target, start, today);
      var status = done ? Done : isDue ? Now : Later;
      tasks.Add(new AutoTask(
        key, title, Responsible(facts.Workgroups, responsibility), status, target,
        isManual ? null : progress, isManual ? null : progressLabel,
        done && (isManual || CanSetDone(key)) ? state?.SetAtUtc : null, tab, isManual));
    }
  }

  // Was für eine Aufgabe zu speichern ist. Entspricht der gewünschte Stand den Daten, rechnet sie
  // wieder von selbst weiter, statt ihn für immer festzuhalten.
  public static string? StateToStore(ActionTaskFacts facts, DateOnly today, string key, string? status)
  {
    if (CanSetDone(key)) return status == Open ? null : status;
    if (status is not (Done or Open)) return status;
    var automatic = facts with
    {
      States = facts.States.Where(s => s.Key != key).ToDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal),
    };
    var isDone = Evaluate(automatic, today, wholeAction: true).Any(task => task.Key == key && task.Status == Done);
    return isDone == (status == Done) ? null : status;
  }

  // Vor dem Beginn ist alles erledigt, auch die selbst angelegten Aufgaben. Die Rückgabe zählt nicht mit,
  // und ab dem ersten Aktionstag ist die Planung vorbei, dann zählen nur noch die selbst angelegten.
  public static bool IsReady(ActionTaskFacts facts, bool hasOpenCustomTasks, DateOnly today)
  {
    if (hasOpenCustomTasks) return false;
    if (today >= facts.StartDate) return true;
    var tasks = Evaluate(facts, today);
    return tasks.Count > 0 && tasks.All(task => task.Status == Done);
  }

  // Frühe Aufgaben melden sich vier Wochen vor dem Richtwert, kurzfristige eine Woche vorher.
  internal static bool IsDue(DateOnly target, DateOnly start, DateOnly today) =>
    today >= target.AddDays(target <= start.AddMonths(-1) ? -28 : -7);

  // Ändert sich, sobald ein Rezept dazukommt, wegfällt oder bearbeitet wird.
  public static string RecipeFingerprint(IEnumerable<TaskPlannedRecipe> recipes)
  {
    var parts = recipes
      .OrderBy(r => r.RecipeId)
      .Select(r => string.Create(CultureInfo.InvariantCulture, $"{r.RecipeId}:{r.Revision}"));
    return Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(string.Join(',', parts))));
  }

  // Ohne zuständigen Arbeitskreis liegt die Aufgabe bei der AK-Leitung.
  internal static TaskWorkgroup? Responsible(IReadOnlyList<TaskWorkgroup> workgroups, string responsibility) =>
    workgroups.FirstOrDefault(w => w.Kind == "custom" && w.Responsibility == responsibility)
    ?? workgroups.FirstOrDefault(w => w.Kind == "lead");

  // Die Leitung gilt erst mit einer zweiten Person als besetzt. Bei eintägigen Aktionen reicht das.
  internal static (bool Done, TaskProgress? Progress) Team(ActionTaskFacts facts)
  {
    var leadDone = facts.Workgroups.Any(w => w.Kind == "lead" && w.ActiveMembers >= 2);
    if (facts.StartDate == facts.EndDate) return (leadDone, null);
    var groups = facts.Workgroups.Where(w => w.Kind != "other").ToList();
    var staffed = groups.Count(w => w.ActiveMembers >= (w.Kind == "lead" ? 2 : 1));
    return (leadDone && staffed == groups.Count, new TaskProgress(staffed, groups.Count));
  }

  internal static TaskProgress Schedule(ActionTaskFacts facts)
  {
    var byDate = facts.Blocks.ToLookup(b => b.Date);
    if (facts.StartDate == facts.EndDate)
      return new TaskProgress(IsDone(facts.StartDate, byDate[facts.StartDate].Count() >= 2) ? 1 : 0, 1);

    var total = facts.EndDate.DayNumber - facts.StartDate.DayNumber + 1;
    var filled = 0;
    for (var day = facts.StartDate; day <= facts.EndDate; day = day.AddDays(1))
      if (IsDone(day, IsDayFilled(byDate[day], isFirst: day == facts.StartDate, isLast: day == facts.EndDate))) filled++;
    return new TaskProgress(filled, total);

    bool IsDone(DateOnly day, bool filledByBlocks) => facts.DayStates.GetValueOrDefault(day, filledByBlocks);
  }

  // Am Anreisetag zählt die Zeit ab dem ersten, am Abreisetag die bis zum letzten Block.
  internal static bool IsDayFilled(IEnumerable<TaskPlannerBlock> dayBlocks, bool isFirst, bool isLast)
  {
    var blocks = dayBlocks.OrderBy(b => b.StartMinutes).ToList();
    if (blocks.Count == 0) return false;
    var covered = isFirst ? Math.Max(DayStart, blocks[0].StartMinutes) : DayStart;
    var until = isLast ? Math.Min(DayEnd, blocks.Max(b => b.EndMinutes)) : DayEnd;
    foreach (var block in blocks)
    {
      if (Math.Min(block.StartMinutes, until) - covered > MaxGap) return false;
      covered = Math.Max(covered, block.EndMinutes);
    }
    return until - covered <= MaxGap;
  }

  internal static TaskProgress? Recipes(ActionTaskFacts facts)
  {
    var meals = facts.Blocks.Where(b => b.IsMeal).ToList();
    if (meals.Count == 0) return null;
    var withRecipe = facts.Recipes.Select(r => r.BlockId).ToHashSet();
    return new TaskProgress(meals.Count(b => b.NoRecipe || withRecipe.Contains(b.Id)), meals.Count);
  }

  private static bool IsNotNeeded(ActionTaskFacts facts, string key) =>
    facts.States.TryGetValue(key, out var state) && state.Status == NotNeeded;

  // null: nicht von Hand gesetzt.
  private static bool? ManualDone(ActionTaskFacts facts, string key) =>
    !CanSetDone(key) && facts.States.TryGetValue(key, out var state) && state.Status is (Done or Open)
      ? state.Status == Done
      : null;

  private static bool RecipesAreFinal(ActionTaskFacts facts) =>
    IsNotNeeded(facts, "schedule") || (ManualDone(facts, "schedule") ?? IsComplete(Schedule(facts)));

  private static bool ShoppingIsFinal(ActionTaskFacts facts) =>
    IsNotNeeded(facts, "recipes")
    || (ManualDone(facts, "recipes") ?? (IsComplete(Recipes(facts)) && RecipesAreFinal(facts)));

  // null: Es sind keine Rezepte geplant, dann reicht irgendeine Liste.
  internal static TaskProgress? Shopping(ActionTaskFacts facts)
  {
    if (!facts.PlannerEnabled || facts.Recipes.Count == 0) return null;
    return new TaskProgress(facts.Recipes.Count(r => facts.ShoppingEntryKeys.Contains(r.EntryKey)), facts.Recipes.Count);
  }

  private static bool IsComplete(TaskProgress? progress) =>
    progress is not null && progress.Current == progress.Total;
}
