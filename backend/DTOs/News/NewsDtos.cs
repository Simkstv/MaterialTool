using System.Globalization;
using Backend.Exceptions;

namespace Backend.DTOs.News;

// Der Satz entsteht im Frontend: Actor + Text, darunter Subject.
public sealed record NewsItemDto(
  string Id,
  // Alle Protokolleinträge, die in dieser Neuigkeit zusammengefasst sind; leer, wenn sie sich nicht löschen lässt
  IReadOnlyList<string> SourceIds,
  string Kind,
  // personal, action oder organization
  string Scope,
  string? ActionId,
  string? ActionTitle,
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
  // Stand der Liste. „Gelesen“ gilt höchstens bis hierhin.
  string LoadedAt,
  IReadOnlyList<NewsItemDto> Items
);

public sealed class NewsDismissRequest
{
  public const int MaxIds = 1000;

  // Protokolleinträge aus SourceIds
  public List<string?>? Ids { get; init; }

  public IReadOnlyList<ulong> Validate()
  {
    if (Ids is not { Count: > 0 and <= MaxIds }) throw Invalid();
    return Ids.Select(raw =>
      ulong.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var id) && id != 0 ? id : throw Invalid()
    ).Distinct().ToList();
  }

  private static AppException Invalid() => new(400, "INVALID_NEWS_IDS", "Ungültige Auswahl der Neuigkeiten.");
}
