namespace Backend.DTOs.Dashboard;

public sealed record DashboardTodoDto(
  string Id,
  string ActionId,
  string ActionTitle,
  string Title,
  bool Done,
  string? DueDate,
  string? AssignedUserId,
  uint Position,
  uint Revision
);

public sealed record DashboardTodosSummaryDto(
  int TotalCount,
  int DoneCount,
  IReadOnlyList<DashboardTodoDto> OpenTodos
);

public sealed record DashboardNewsItemDto(
  string Id,
  string Kind,
  string Actor,
  string Verb,
  string Subject,
  string AreaLabel,
  string CreatedAt,
  string? To
);

public sealed record DashboardSummaryDto(
  DashboardTodosSummaryDto Todos,
  IReadOnlyList<DashboardNewsItemDto> News
);
