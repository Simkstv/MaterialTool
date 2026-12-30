namespace Backend.DTOs.Material;

// Unified feed item for a material group logbook:
// - SourceType == "group": manual entry owned by material_group_log_entries (never shown in single material)
// - SourceType == "material": live projection of material_log_entries for a material assigned to this group
public sealed record MaterialGroupLogEntryDto(
  string SourceType,
  string Id,
  string OrganizationId,
  uint GroupId,
  uint? MaterialId,
  string? MaterialName,
  string? AuthorUserId,
  string AuthorName,
  string EntryType,
  string Body,
  bool IsPinned,
  bool IsResolved,
  string? ResolvedAt,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  string? PhotoUrl = null,
  string? PhotoName = null,
  string? ActionId = null,
  string? MaterialStatus = null
);

public sealed record MaterialGroupLogFeedDto(
  string OrganizationId,
  uint GroupId,
  IReadOnlyList<MaterialGroupLogEntryDto> Entries
);
