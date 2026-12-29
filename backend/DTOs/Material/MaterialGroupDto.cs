using Backend.Exceptions;

namespace Backend.DTOs.Material;

public sealed record MaterialGroupItemDto(uint MaterialId, uint Amount);
public sealed record MaterialGroupDto(uint Id, string OrganizationId, string Name, string Category,
  string Notes, bool IsLocked, string? LockReason, uint Revision, List<MaterialGroupItemDto> Items);
public sealed record MaterialGroupCatalogDto(uint Id, string OrganizationId, string Name, string Category,
  string Location, uint Quantity, string Status, string? InventoryNumber, bool IsContainer, bool Archived);
public sealed record MaterialGroupsDto(string OrganizationId, List<MaterialGroupDto> Groups,
  List<MaterialGroupCatalogDto> Catalog);

public sealed class MaterialGroupItemRequest
{
  public uint? MaterialId { get; init; }
  public uint? Amount { get; init; }
}

public sealed class MaterialGroupWriteRequest
{
  public string? Name { get; init; }
  public string? Category { get; init; }
  public string? Notes { get; init; }
  public bool? IsLocked { get; init; }
  public string? LockReason { get; init; }
  public uint? Revision { get; init; }
  public List<MaterialGroupItemRequest?>? Items { get; init; }

  public MaterialGroupWriteValues Validate(bool updating)
  {
    var name = Name?.Trim();
    var notes = Notes?.Trim() ?? "";
    var reason = LockReason?.Trim() ?? "";
    if (string.IsNullOrEmpty(name) || name.Length > 150 || name.Any(char.IsControl)
      || Category is not ("zelt" or "kueche" or "tools" or "hygiene" or "sonstiges")
      || notes.Length > 2000 || notes.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t'))
      || reason.Length > 255 || reason.Any(char.IsControl) || IsLocked is null
      || (updating ? Revision is null or 0 : Revision.HasValue)
      || Items is null || Items.Count > 250)
      throw Invalid();

    var seen = new HashSet<uint>();
    var items = new List<MaterialGroupItemDto>();
    foreach (var item in Items)
    {
      if (item?.MaterialId is null or 0 || item.Amount is null or 0 || !seen.Add(item.MaterialId.Value))
        throw Invalid();
      items.Add(new MaterialGroupItemDto(item.MaterialId.Value, item.Amount.Value));
    }
    return new MaterialGroupWriteValues(name, Category!, notes, IsLocked.Value,
      IsLocked.Value && reason.Length > 0 ? reason : null, Revision, items);
  }

  private static AppException Invalid() => new(400, "INVALID_MATERIAL_GROUP",
    "Bitte prüfe Gruppenname, Kategorie, Sperre und Materialzuordnungen (maximal 250 unterschiedliche Materialien).");
}

public sealed record MaterialGroupWriteValues(string Name, string Category, string Notes, bool IsLocked,
  string? LockReason, uint? Revision, IReadOnlyList<MaterialGroupItemDto> Items);
