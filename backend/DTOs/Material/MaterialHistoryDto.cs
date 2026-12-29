using System.Globalization;
using System.Text.Json;

namespace Backend.DTOs.Material;

public sealed record MaterialHistoryChange(string Field, string Before, string After);
public sealed record MaterialHistoryEntry(string Id, string Action, string ActorName, string CreatedAt,
  IReadOnlyList<MaterialHistoryChange> Changes);
public sealed record MaterialHistoryPage(string OrganizationId, uint MaterialId,
  IReadOnlyList<MaterialHistoryEntry> Entries, string? NextBeforeId);

internal static class MaterialHistoryChanges
{
  private static readonly HashSet<string> Fields = new(StringComparer.Ordinal)
    { "name", "category", "location", "quantity", "status", "isContainer", "parentId" };

  internal static List<MaterialHistoryChange> Between(MaterialWriteValues before, MaterialWriteValues after)
  {
    var result = new List<MaterialHistoryChange>();
    void Add(string field, string oldValue, string newValue)
    {
      if (!StringComparer.Ordinal.Equals(oldValue, newValue))
        result.Add(new(field, oldValue, newValue));
    }
    Add("name", before.Name, after.Name);
    Add("category", before.Category, after.Category);
    Add("location", before.Location, after.Location);
    Add("quantity", before.Quantity.ToString(CultureInfo.InvariantCulture), after.Quantity.ToString(CultureInfo.InvariantCulture));
    Add("status", before.Status, after.Status);
    if (after.IsContainer.HasValue)
    {
      Add("isContainer", before.IsContainer == true ? "true" : "false", after.IsContainer.Value ? "true" : "false");
      Add("parentId", before.ParentId?.ToString(CultureInfo.InvariantCulture) ?? "", after.ParentId?.ToString(CultureInfo.InvariantCulture) ?? "");
    }
    return result;
  }

  // Do not expose arbitrary legacy audit JSON to the client.
  internal static IReadOnlyList<MaterialHistoryChange> Read(string? details)
  {
    if (string.IsNullOrEmpty(details) || details.Length > 16_000) return [];
    try
    {
      var changes = JsonSerializer.Deserialize<List<MaterialHistoryChange?>>(details);
      if (changes is null) return [];
      return changes.Where(change => change is not null && Fields.Contains(change.Field)
        && change.Before is not null && change.After is not null
        && change.Before.Length <= 255 && change.After.Length <= 255)
        .Select(change => change!).DistinctBy(change => change.Field).Take(7).ToList();
    }
    catch (JsonException) { return []; }
  }
}
