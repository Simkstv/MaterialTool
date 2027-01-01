namespace Backend.DTOs.News;

// Der Satz entsteht im Frontend: Actor + Text + Subject.
public sealed record NewsItemDto(
  string Id,
  string Kind,
  string Actor,
  string Text,
  string Subject,
  string CreatedAt,
  string? Link,
  bool IsNew
);

public sealed record NewsDto(
  string OrganizationId,
  string? LastSeenAt,
  IReadOnlyList<NewsItemDto> Items
);
