using System.ComponentModel.DataAnnotations;

namespace Backend.DTOs.Organization;

public sealed class CreateOrganizationRequest
{
  [Required, StringLength(150)]
  public string Name { get; init; } = string.Empty;

  [Required, StringLength(100)]
  public string Slug { get; init; } = string.Empty;

  [StringLength(2000)]
  public string? Description { get; init; }

  [StringLength(400_000)]
  public string? LogoPngBase64 { get; init; }
}

public sealed class OrganizationDetailsSnapshot
{
  [StringLength(6)]
  public string? InventoryCode { get; init; }

  [Required, StringLength(150)]
  public string Name { get; init; } = string.Empty;

  [Required, StringLength(100)]
  public string Slug { get; init; } = string.Empty;

  [StringLength(2000)]
  public string? Description { get; init; }
}

public sealed class UpdateOrganizationDetailsRequest
{
  [StringLength(6)]
  public string? InventoryCode { get; init; }

  [Required]
  public OrganizationDetailsSnapshot? Expected { get; init; }

  [Required, StringLength(150)]
  public string Name { get; init; } = string.Empty;

  [Required, StringLength(100)]
  public string Slug { get; init; } = string.Empty;

  [StringLength(2000)]
  public string? Description { get; init; }
}

public sealed class UpdateOrganizationStatusRequest
{
  [Required, StringLength(16)]
  public string Status { get; init; } = string.Empty;

  [Required, StringLength(16)]
  public string ExpectedStatus { get; init; } = string.Empty;
}

public sealed class UpdateOrganizationLogoRequest
{
  [Required, StringLength(400_000)]
  public string LogoPngBase64 { get; init; } = string.Empty;
}

public sealed record CreatedOrganizationDto(
  string Id,
  string Name,
  string Slug,
  string? Description,
  string Status,
  string? LogoKey,
  string? InventoryCode = null,
  bool InventoryCodeLocked = false
);

public sealed class UpdateOrganizationModulesRequest
{
  [Required]
  public Dictionary<string, bool>? Settings { get; init; }

  [Required]
  public Dictionary<string, bool>? Expected { get; init; }
}
