using System.Globalization;
using System.Text.Json;

namespace Backend.DTOs.Material;

public sealed record MaterialGroupHistorySummary(string? Name, bool? IsLocked, int? ItemCount);
public sealed record MaterialGroupHistoryEntry(
  string Id,
  string Action,
  string ActorName,
  string CreatedAt,
  IReadOnlyList<MaterialHistoryChange> Changes,
  MaterialGroupHistorySummary? Summary);
public sealed record MaterialGroupHistoryPage(
  string OrganizationId,
  uint GroupId,
  IReadOnlyList<MaterialGroupHistoryEntry> Entries,
  string? NextBeforeId);

internal static class MaterialGroupHistoryDetails
{
  private static readonly HashSet<string> Fields = new(StringComparer.Ordinal)
    { "name", "category", "notes", "isLocked", "lockReason", "itemCount", "items" };

  internal static List<MaterialHistoryChange> Between(MaterialGroupWriteValues before, MaterialGroupWriteValues after)
  {
    var result = new List<MaterialHistoryChange>();
    void Add(string field, string oldValue, string newValue)
    {
      if (!StringComparer.Ordinal.Equals(oldValue, newValue))
        result.Add(new(field, oldValue, newValue));
    }

    Add("name", before.Name, after.Name);
    Add("category", before.Category, after.Category);
    if (!StringComparer.Ordinal.Equals(before.Notes, after.Notes))
    {
      // Notes can be up to 2000 chars while history diffs are bounded to 255 chars.
      var oldNote = before.Notes.Length == 0 ? "" : "Vorhanden";
      var newNote = after.Notes.Length == 0
        ? "Entfernt"
        : before.Notes.Length == 0 ? "Hinzugefügt" : "Geändert";
      result.Add(new("notes", oldNote, newNote));
    }
    Add("isLocked", before.IsLocked ? "true" : "false", after.IsLocked ? "true" : "false");
    Add("lockReason", before.LockReason ?? "", after.LockReason ?? "");

    if (before.Items.Count != after.Items.Count)
    {
      Add("itemCount",
        before.Items.Count.ToString(CultureInfo.InvariantCulture),
        after.Items.Count.ToString(CultureInfo.InvariantCulture));
    }
    else if (!SameItems(before.Items, after.Items))
    {
      result.Add(new("items", "Vorherige Zuordnung", "Angepasst"));
    }

    return result;
  }

  private static bool SameItems(IReadOnlyList<MaterialGroupItemDto> before, IReadOnlyList<MaterialGroupItemDto> after)
  {
    if (before.Count != after.Count) return false;
    for (var i = 0; i < before.Count; i++)
    {
      if (before[i].MaterialId != after[i].MaterialId || before[i].Amount != after[i].Amount)
        return false;
    }
    return true;
  }

  // Strictly parse known audit detail shapes; never expose arbitrary JSON to clients.
  internal static (IReadOnlyList<MaterialHistoryChange> Changes, MaterialGroupHistorySummary? Summary)
    Read(string action, string? details)
  {
    if (action == "MaterialGroup.delete" || string.IsNullOrEmpty(details) || details.Length > 16_000)
      return ([], null);

    try
    {
      using var doc = JsonDocument.Parse(details);
      if (doc.RootElement.ValueKind != JsonValueKind.Object)
        return ([], null);

      var root = doc.RootElement;
      string? name = null;
      bool? isLocked = null;
      int? itemCount = null;

      if (root.TryGetProperty("name", out var nameProp) && nameProp.ValueKind == JsonValueKind.String)
      {
        var rawName = nameProp.GetString();
        if (rawName is not null && rawName.Length <= 150) name = rawName;
      }
      if (root.TryGetProperty("isLocked", out var lockedProp) &&
        lockedProp.ValueKind is JsonValueKind.True or JsonValueKind.False)
      {
        isLocked = lockedProp.GetBoolean();
      }
      if (root.TryGetProperty("itemCount", out var countProp) &&
        countProp.ValueKind == JsonValueKind.Number &&
        countProp.TryGetInt32(out var parsedCount) &&
        parsedCount >= 0 && parsedCount <= 250)
      {
        itemCount = parsedCount;
      }

      var summary = name is not null || isLocked.HasValue || itemCount.HasValue
        ? new MaterialGroupHistorySummary(name, isLocked, itemCount)
        : null;

      if (action != "MaterialGroup.edit" ||
        !root.TryGetProperty("changes", out var changesProp) ||
        changesProp.ValueKind != JsonValueKind.Array)
      {
        return ([], summary);
      }

      var changes = new List<MaterialHistoryChange>();
      var seen = new HashSet<string>(StringComparer.Ordinal);
      foreach (var item in changesProp.EnumerateArray())
      {
        if (changes.Count >= 7) break;
        if (item.ValueKind != JsonValueKind.Object) continue;
        if (!item.TryGetProperty("field", out var fieldProp) || fieldProp.ValueKind != JsonValueKind.String) continue;
        if (!item.TryGetProperty("before", out var beforeProp) || beforeProp.ValueKind != JsonValueKind.String) continue;
        if (!item.TryGetProperty("after", out var afterProp) || afterProp.ValueKind != JsonValueKind.String) continue;

        var field = fieldProp.GetString();
        var before = beforeProp.GetString();
        var after = afterProp.GetString();
        if (field is null || !Fields.Contains(field) || !seen.Add(field) ||
          before is null || after is null || before.Length > 255 || after.Length > 255)
        {
          continue;
        }
        changes.Add(new(field, before, after));
      }

      return (changes, summary);
    }
    catch (JsonException)
    {
      return ([], null);
    }
  }
}
