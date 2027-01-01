using Backend.Exceptions;
using Backend.Services;

namespace Backend.DTOs.Action;

public sealed record TaskProgressDto(int Current, int Total);

public sealed record TaskItemDto(
  string Id,
  string Kind,
  string? TaskKey,
  string Title,
  string ActionId,
  string ActionTitle,
  string? WorkgroupId,
  string? WorkgroupName,
  bool IsMine,
  string Status,
  string? TargetDate,
  TaskProgressDto? Progress,
  string? ProgressLabel,
  string? CompletedAt,
  string Link,
  uint? Revision,
  bool CanEdit
);

public sealed record TaskOverviewDto(string OrganizationId, IReadOnlyList<TaskItemDto> Items);

public sealed class AutoTaskStatusRequest
{
  public string? Status { get; init; }

  // null: wieder offen.
  public string? Validate(string taskKey)
  {
    if (!ActionTaskRules.IsKnownKey(taskKey))
      throw new AppException(404, "AUTO_TASK_NOT_FOUND", "Diese Aufgabe gibt es nicht.");
    if (Status is not (null or ActionTaskRules.Done or ActionTaskRules.NotNeeded))
      throw new AppException(400, "INVALID_TASK_STATUS", "Ungültiger Aufgabenstatus.");
    if (Status == ActionTaskRules.Done && !ActionTaskRules.CanSetDone(taskKey))
      throw new AppException(400, "AUTO_TASK_NOT_CHECKABLE", "Diese Aufgabe erledigt sich von selbst, sobald alles eingetragen ist.");
    return Status;
  }
}
