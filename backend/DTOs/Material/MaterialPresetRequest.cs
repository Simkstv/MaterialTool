using Backend.Exceptions;

namespace Backend.DTOs.Material;

// Standard presets are currently supplied by the existing frontend catalog.
// This endpoint accepts a bounded, fully validated create operation, not arbitrary IDs.
public sealed class MaterialPresetRequest
{
  public string? Name { get; init; }
  public string? Category { get; init; }
  public string? Location { get; init; }
  public int? Count { get; init; }
  public bool? CreateGroups { get; init; }
  public List<MaterialPresetItemRequest?>? Items { get; init; }

  public MaterialPresetValues Validate()
  {
    if (Count is not (>= 1 and <= 20) || CreateGroups is null || Items is null || Items.Count is < 1 or > 50)
      throw Invalid();
    var count = Count.Value;
    var grouped = CreateGroups.Value;
    var group = new MaterialWriteRequest { Name = Name, Category = Category, Location = Location,
      Quantity = 1, Status = "Im Lager", IsContainer = true }.Validate();
    // Reserve room for the server-assigned running number.
    if (group.Name.Length > 135) throw Invalid();
    var lines = new List<MaterialPresetLine>();
    foreach (var item in Items)
    {
      if (item?.Amount is null or 0) throw Invalid();
      var amount = item.Amount.Value;
      if (item.IsPool && (ulong)amount * (uint)count > uint.MaxValue) throw Invalid();
      var material = new MaterialWriteRequest { Name = item.Name, Category = Category, Location = Location,
        Quantity = amount, Status = "Im Lager", IsContainer = false }.Validate();
      lines.Add(new MaterialPresetLine(material, item.IsPool));
    }
    var individualCount = lines.Count(line => !line.IsPool);
    var poolCount = lines.Count - individualCount;
    if (grouped && individualCount == 0) throw Invalid();
    if (count * (individualCount + (grouped ? 1 : 0)) + poolCount > 250) throw Invalid();
    return new MaterialPresetValues(group, count, grouped, lines);
  }

  private static AppException Invalid() => new(400, "INVALID_MATERIAL_PRESET",
    "Bitte prüfe die Vorlage, Mengen, den Lagerort und die Anzahl der Sets (maximal 250 neue Materialdatensätze).");
}

public sealed class MaterialPresetItemRequest
{
  public string? Name { get; init; }
  public uint? Amount { get; init; }
  public bool IsPool { get; init; }
}

public sealed record MaterialPresetLine(MaterialWriteValues Material, bool IsPool);
public sealed record MaterialPresetValues(MaterialWriteValues Group, int Count, bool CreateGroups,
  IReadOnlyList<MaterialPresetLine> Items);
