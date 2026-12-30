namespace Backend.Models;

public sealed record MaterialLastChecked(string Date, string? By, string Source);

public sealed record MaterialNextBooking(string ActionId, string ActionName, string DateRange);

public sealed class Material
{
  public uint Id { get; set; }
  public uint Revision { get; set; } = 1;
  public ulong OrganizationId { get; set; }
  public uint? ParentId { get; set; }

  public string Name { get; set; } = string.Empty;
  public string? Description { get; set; }

  public uint Quantity { get; set; }
  public uint? TargetQuantity { get; set; }

  public string Category { get; set; } = string.Empty;
  public string? SubCategory { get; set; }

  public string Location { get; set; } = string.Empty;
  public string Status { get; set; } = "Im Lager";
  public string Condition { get; set; } = "Intakt";

  public string? InventoryNumber { get; set; }
  public bool IsContainer { get; set; }
  public MaterialLastChecked? LastChecked { get; set; }
  public MaterialNextBooking? NextBooking { get; set; }

  public DateTime CreatedAt { get; set; }
  public DateTime UpdatedAt { get; set; }
  public DateTime? ArchivedAt { get; set; }

  public List<Material> Children { get; set; } = new();
}