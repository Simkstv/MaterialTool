using Backend.Exceptions;

namespace Backend.DTOs.Material;

// The current editor deliberately changes only these five fields.
public sealed class MaterialWriteRequest
{
  public string? Name { get; init; }
  public string? Category { get; init; }
  public string? Location { get; init; }
  public uint? Quantity { get; init; }
  public string? Status { get; init; }

  public MaterialWriteValues Validate()
  {
    var name = Name?.Trim();
    var location = Location?.Trim();
    if (string.IsNullOrEmpty(name) || name.Length > 150 || name.Any(char.IsControl)
      || string.IsNullOrEmpty(location) || location.Length > 255 || location.Any(char.IsControl)
      || Quantity is null
      || Category is not ("zelt" or "kueche" or "tools" or "hygiene" or "sonstiges")
      || Status is not ("Im Lager" or "Außer Haus" or "In Reparatur" or "Überprüfen"
        or "Beschädigt" or "Defekt" or "Verbraucht" or "Leer"))
      throw new AppException(400, "INVALID_MATERIAL", "Bitte prüfe Name, Kategorie, Lagerort, Menge und Status.");
    return new MaterialWriteValues(name, Category!, location, Quantity.Value, Status!);
  }
}

public sealed record MaterialWriteValues(string Name, string Category, string Location, uint Quantity, string Status);
