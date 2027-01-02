namespace Backend.DTOs.Organization;

public sealed record CreateAccessGrantRequest(string? Reason, int? Minutes);

public sealed record AccessGrantDto(
  string Id,
  string OrganizationId,
  string Reason,
  string CreatedAt,
  string ExpiresAt,
  int RemainingSeconds
);

// Historie für Organisations-Admins. Kind: read|change|delete.
public sealed record AccessHistoryItemDto(
  string Id, string PersonName, string Reason, string CreatedAt, string ExpiresAt, string? EndedAt, int ActivityCount);

public sealed record AccessActivityDto(string Id, string Kind, string Area, string? TargetId, string CreatedAt);

public sealed record AccessPageDto<T>(T[] Items, string? NextCursor);
