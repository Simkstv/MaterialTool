namespace Backend.DTOs.Audit;

public sealed record AuditEntryDto(string Id, string? OrganizationId, string? OrganizationName,
  string? ActorId, string? ActorName, string Action, string? TargetType, string? TargetId, string? TargetName, string RecordedAt);
public sealed record AuditPageDto(AuditEntryDto[] Items, string? NextCursor);
public sealed record AuditOrganizationDto(string Id, string Name);
public sealed record AuditFiltersDto(AuditOrganizationDto[] Organizations, string[] Actions);
public sealed record AuditDetailDto(AuditEntryDto Entry, Dictionary<string, object>? Details, bool DetailsRestricted);
public sealed record AuditQuery(string? Search, string? Action, string? From, string? To,
  ulong? BeforeId, int PageSize, string? SearchActions = null);
