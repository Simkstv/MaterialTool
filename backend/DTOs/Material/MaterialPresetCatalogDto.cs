using Backend.Exceptions;

namespace Backend.DTOs.Material;

public sealed record MaterialPresetCatalogItemDto(uint Id, string Name, uint Amount, bool IsPool);

public sealed record MaterialPresetCatalogDto(
  uint Id,
  string OrganizationId,
  string Name,
  string Category,
  uint Revision,
  List<MaterialPresetCatalogItemDto> Items
);

public sealed record MaterialPresetCatalogResponseDto(
  string OrganizationId,
  List<MaterialPresetCatalogDto> Presets
);

public sealed class MaterialPresetCatalogItemRequest
{
  public string? Name { get; init; }
  public uint? Amount { get; init; }
  public bool IsPool { get; init; }
}

public sealed class MaterialPresetCatalogWriteRequest
{
  public string? Name { get; init; }
  public string? Category { get; init; }
  public uint? Revision { get; init; }
  public List<MaterialPresetCatalogItemRequest?>? Items { get; init; }

  public MaterialPresetCatalogWriteValues Validate(bool updating)
  {
    var name = Name?.Trim();
    // Reserve room for the server-assigned running number when creating container sets.
    if (string.IsNullOrEmpty(name) || name.Length > 135 || name.Any(char.IsControl)
      || Category is not ("zelt" or "kueche" or "tools" or "hygiene" or "sonstiges")
      || (updating ? Revision is null or 0 : Revision.HasValue)
      || Items is null || Items.Count is < 1 or > 50)
      throw Invalid();

    var items = new List<MaterialPresetCatalogItemValues>(Items.Count);
    foreach (var item in Items)
    {
      var itemName = item?.Name?.Trim();
      if (item is null || string.IsNullOrEmpty(itemName) || itemName.Length > 150
        || itemName.Any(char.IsControl) || item.Amount is null or 0)
        throw Invalid();
      items.Add(new MaterialPresetCatalogItemValues(itemName, item.Amount.Value, item.IsPool));
    }

    return new MaterialPresetCatalogWriteValues(name, Category!, Revision, items);
  }

  private static AppException Invalid() => new(400, "INVALID_MATERIAL_PRESET",
    "Bitte prüfe Vorlagenname, Kategorie und Teile (1 bis 50 Einträge mit Menge mindestens 1).");
}

public sealed record MaterialPresetCatalogItemValues(string Name, uint Amount, bool IsPool);

public sealed record MaterialPresetCatalogWriteValues(
  string Name,
  string Category,
  uint? Revision,
  IReadOnlyList<MaterialPresetCatalogItemValues> Items
);
