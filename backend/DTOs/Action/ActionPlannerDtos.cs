using System.Globalization;
using System.Text.RegularExpressions;
using Backend.Exceptions;

namespace Backend.DTOs.Action;

public sealed record ActionPlannerDateRangeDto(
  string StartDate,
  string EndDate
);

public sealed record ActionPlannerParticipantSummaryDto(
  int? ParticipantsCount,
  int? HelpersCount,
  int TotalPortions
);

public sealed record ActionPlannerBlockPersonDto(
  string UserId,
  string Name,
  string ShortName,
  string Initials,
  string? AvatarKey
);

public sealed record ActionPlannerBlockMaterialDto(
  uint MaterialId,
  string Name,
  string Category,
  uint Quantity,
  uint TotalStock,
  bool IsArchived
);

public sealed record ActionPlannerBlockDto(
  string Id,
  string OrganizationId,
  string ActionId,
  string BlockDate,
  ushort StartMinutes,
  ushort EndMinutes,
  string Title,
  string BlockType,
  string? WorkgroupId,
  string? RecipeId,
  string? RecipeName,
  string? NotesHtml,
  int? PreferredCol,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  IReadOnlyList<ActionPlannerBlockPersonDto> People,
  IReadOnlyList<ActionPlannerBlockMaterialDto> Materials
);

public sealed record ActionPlannerResponseDto(
  string OrganizationId,
  string ActionId,
  ActionPlannerDateRangeDto? DateRange,
  ActionPlannerParticipantSummaryDto? ParticipantSummary,
  IReadOnlyList<ActionPlannerBlockDto> Blocks
);

public sealed record ActionPlannerPersonOptionDto(
  string Id,
  string Name,
  string ShortName,
  string Email,
  string Initials,
  string? AvatarKey,
  string? RoleLabel
);

public sealed record ActionPlannerMaterialBookingConflictDto(
  string BlockId,
  string ActionId,
  string BlockTitle,
  string BlockDate,
  ushort StartMinutes,
  ushort EndMinutes,
  uint Quantity,
  bool SameAction
);

public sealed record ActionPlannerMaterialAvailabilityDto(
  uint MaterialId,
  string Name,
  string Category,
  uint TotalStock,
  uint BookedQuantity,
  uint AvailableQuantity,
  bool IsOverbooked,
  bool IsArchived,
  IReadOnlyList<ActionPlannerMaterialBookingConflictDto> Bookings
);

public sealed record ActionPlannerAvailabilityResponseDto(
  string OrganizationId,
  string ActionId,
  string StartDate,
  string EndDate,
  IReadOnlyList<ActionPlannerMaterialAvailabilityDto> Materials
);

public sealed class ActionPlannerMaterialWriteItem
{
  public uint MaterialId { get; init; }
  public uint Quantity { get; init; }
}

public sealed class ActionPlannerBlockWriteRequest
{
  public string? BlockDate { get; init; }
  public int? StartMinutes { get; init; }
  public int? EndMinutes { get; init; }
  public string? Title { get; init; }
  public string? BlockType { get; init; }
  public string? WorkgroupId { get; init; }
  public string? RecipeId { get; init; }
  public string? NotesHtml { get; init; }
  public int? PreferredCol { get; init; }
  public uint? Revision { get; init; }
  public List<string>? PeopleUserIds { get; init; }
  public List<ActionPlannerMaterialWriteItem>? Materials { get; init; }

  public ActionPlannerBlockWriteValues Validate(bool requireRevision)
  {
    var revision = requireRevision ? (Revision ?? 0) : 0;
    if (requireRevision && revision == 0)
      throw new AppException(400, "INVALID_PLANNER_REVISION", "Die Block-Version (Revision) ist erforderlich.");

    var blockDate = ActionPlannerValidation.ParseRequiredDate(BlockDate, "Datum");
    var (startMinutes, endMinutes) = ActionPlannerValidation.ValidateTimeRange(StartMinutes, EndMinutes);
    var title = ActionPlannerValidation.ValidateTitle(Title);
    var blockType = ActionPlannerValidation.ValidateBlockType(BlockType);
    var workgroupId = ActionPlannerValidation.ParseOptionalUInt64Id(WorkgroupId, "Arbeitskreis-ID");
    var recipeId = ActionPlannerValidation.ParseOptionalUInt64Id(RecipeId, "Rezept-ID");
    var notesHtml = ActionPlannerValidation.ValidateNotesHtml(NotesHtml);
    var preferredCol = ActionPlannerValidation.ValidatePreferredCol(PreferredCol);
    var peopleUserIds = ActionPlannerValidation.ValidatePeopleUserIds(PeopleUserIds);
    var materials = ActionPlannerValidation.ValidateMaterials(Materials);

    return new ActionPlannerBlockWriteValues(
      blockDate,
      startMinutes,
      endMinutes,
      title,
      blockType,
      workgroupId,
      recipeId,
      notesHtml,
      preferredCol,
      revision,
      peopleUserIds,
      materials);
  }
}

public sealed class ActionPlannerBlockMoveRequest
{
  public string? BlockDate { get; init; }
  public int? StartMinutes { get; init; }
  public int? EndMinutes { get; init; }
  public int? PreferredCol { get; init; }
  public uint? Revision { get; init; }

  public ActionPlannerBlockMoveValues Validate()
  {
    if (Revision is null || Revision == 0)
      throw new AppException(400, "INVALID_PLANNER_REVISION", "Die Block-Version (Revision) ist erforderlich.");

    var blockDate = ActionPlannerValidation.ParseRequiredDate(BlockDate, "Datum");
    var (startMinutes, endMinutes) = ActionPlannerValidation.ValidateTimeRange(StartMinutes, EndMinutes);
    var preferredCol = ActionPlannerValidation.ValidatePreferredCol(PreferredCol);

    return new ActionPlannerBlockMoveValues(
      blockDate,
      startMinutes,
      endMinutes,
      preferredCol,
      Revision.Value);
  }
}

public sealed record ActionPlannerMaterialWriteValues(uint MaterialId, uint Quantity);

public sealed record ActionPlannerBlockWriteValues(
  DateOnly BlockDate,
  ushort StartMinutes,
  ushort EndMinutes,
  string Title,
  string BlockType,
  ulong? WorkgroupId,
  ulong? RecipeId,
  string? NotesHtml,
  int? PreferredCol,
  uint Revision,
  IReadOnlyList<ulong> PeopleUserIds,
  IReadOnlyList<ActionPlannerMaterialWriteValues> Materials
);

public sealed record ActionPlannerBlockMoveValues(
  DateOnly BlockDate,
  ushort StartMinutes,
  ushort EndMinutes,
  int? PreferredCol,
  uint Revision
);

internal static partial class ActionPlannerValidation
{
  private const int MaxTitleLength = 160;
  private const int MaxNotesLength = 20_000;
  private const int MaxPeoplePerBlock = 100;
  private const int MaxMaterialsPerBlock = 200;
  private const uint MaxMaterialQuantity = 1_000_000;
  private const int MaxPreferredCol = 20;

  private static readonly HashSet<string> AllowedBlockTypes = new(StringComparer.Ordinal)
  {
    "Programm",
    "Essen",
    "Neutral",
  };

  [GeneratedRegex("^[1-9][0-9]{0,19}$", RegexOptions.CultureInvariant)]
  private static partial Regex PositiveUInt64Regex();

  internal static void RequireScope(ulong organizationId, ulong actionId)
  {
    if (organizationId == 0 || actionId == 0)
      throw new AppException(400, "INVALID_PLANNER_SCOPE",
        "Organisations-ID und Aktions-ID sind erforderlich.");
  }

  internal static void RequireBlockId(ulong blockId)
  {
    if (blockId == 0)
      throw new AppException(400, "INVALID_PLANNER_BLOCK_ID",
        "Ungültige Planerblock-ID.");
  }

  internal static void RequireRevision(uint revision)
  {
    if (revision == 0)
      throw new AppException(400, "INVALID_PLANNER_REVISION",
        "Eine gültige Block-Version (Revision) ist erforderlich.");
  }

  internal static ulong? ParseOptionalUInt64Id(string? raw, string fieldLabel)
  {
    if (string.IsNullOrWhiteSpace(raw)) return null;
    var trimmed = raw.Trim();
    if (!PositiveUInt64Regex().IsMatch(trimmed)
      || !ulong.TryParse(trimmed, NumberStyles.None, CultureInfo.InvariantCulture, out var parsed)
      || parsed == 0)
      throw new AppException(400, "INVALID_PLANNER_ID",
        $"Ungültige {fieldLabel}.");
    return parsed;
  }

  internal static DateOnly ParseRequiredDate(string? raw, string fieldLabel)
  {
    var trimmed = raw?.Trim();
    if (string.IsNullOrEmpty(trimmed)
      || !DateOnly.TryParseExact(trimmed, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
      throw new AppException(400, "INVALID_PLANNER_DATE",
        $"{fieldLabel} muss im Format JJJJ-MM-TT angegeben werden.");
    return date;
  }

  internal static (DateOnly StartDate, DateOnly EndDate) ParseDateRange(string? rawStart, string? rawEnd)
  {
    var start = ParseRequiredDate(rawStart, "Startdatum");
    var end = ParseRequiredDate(rawEnd, "Enddatum");
    if (end < start)
      throw new AppException(400, "INVALID_PLANNER_DATE_RANGE",
        "Das Enddatum darf nicht vor dem Startdatum liegen.");
    if (end.DayNumber - start.DayNumber > 366)
      throw new AppException(400, "INVALID_PLANNER_DATE_RANGE",
        "Der abgefragte Zeitraum darf höchstens 366 Tage umfassen.");
    return (start, end);
  }

  internal static (ushort StartMinutes, ushort EndMinutes) ValidateTimeRange(int? rawStart, int? rawEnd)
  {
    if (rawStart is null || rawEnd is null)
      throw new AppException(400, "INVALID_PLANNER_TIME_RANGE",
        "Start- und Endzeit sind erforderlich.");
    var start = rawStart.Value;
    var end = rawEnd.Value;
    if (start < 0 || start >= 1440 || end <= 0 || end > 1440 || start >= end)
      throw new AppException(400, "INVALID_PLANNER_TIME_RANGE",
        "Die Startzeit muss vor der Endzeit liegen (00:00 bis 24:00).");
    return ((ushort)start, (ushort)end);
  }

  internal static string ValidateTitle(string? raw)
  {
    var title = raw?.Trim();
    if (string.IsNullOrEmpty(title) || title.Length > MaxTitleLength || title.Any(char.IsControl))
      throw new AppException(400, "INVALID_PLANNER_TITLE",
        $"Der Titel muss zwischen 1 und {MaxTitleLength} Zeichen lang sein.");
    return title;
  }

  internal static string ValidateBlockType(string? raw)
  {
    var value = string.IsNullOrWhiteSpace(raw) ? "Programm" : raw.Trim();
    if (!AllowedBlockTypes.Contains(value))
      throw new AppException(400, "INVALID_PLANNER_BLOCK_TYPE",
        "Ungültiger Blocktyp. Erlaubt sind: Programm, Essen, Neutral.");
    return value;
  }

  internal static string? ValidateNotesHtml(string? raw)
  {
    if (raw is null) return null;
    if (raw.Length > MaxNotesLength)
      throw new AppException(400, "INVALID_PLANNER_NOTES",
        $"Notizen dürfen höchstens {MaxNotesLength} Zeichen enthalten.");
    if (raw.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
      throw new AppException(400, "INVALID_PLANNER_NOTES",
        "Notizen enthalten ungültige Steuerzeichen.");
    return raw.Trim().Length == 0 ? null : raw;
  }

  internal static int? ValidatePreferredCol(int? raw)
  {
    if (raw is null) return null;
    if (raw.Value < 0 || raw.Value > MaxPreferredCol)
      throw new AppException(400, "INVALID_PLANNER_COLUMN",
        $"Die Spaltenposition muss zwischen 0 und {MaxPreferredCol} liegen.");
    return raw.Value;
  }

  internal static IReadOnlyList<ulong> ValidatePeopleUserIds(IReadOnlyList<string>? raw)
  {
    if (raw is null || raw.Count == 0) return [];
    if (raw.Count > MaxPeoplePerBlock)
      throw new AppException(400, "INVALID_PLANNER_PEOPLE",
        $"Pro Planerblock können höchstens {MaxPeoplePerBlock} Personen zugeordnet werden.");

    var result = new List<ulong>(raw.Count);
    var seen = new HashSet<ulong>();
    foreach (var entry in raw)
    {
      var parsed = ParseOptionalUInt64Id(entry, "Benutzer-ID")
        ?? throw new AppException(400, "INVALID_PLANNER_PEOPLE", "Ungültige Benutzer-ID in der Personenliste.");
      if (!seen.Add(parsed))
        throw new AppException(400, "INVALID_PLANNER_PEOPLE", "Eine Person darf einem Planerblock nicht mehrfach zugeordnet werden.");
      result.Add(parsed);
    }
    return result;
  }

  internal static IReadOnlyList<ActionPlannerMaterialWriteValues> ValidateMaterials(
    IReadOnlyList<ActionPlannerMaterialWriteItem>? raw)
  {
    if (raw is null || raw.Count == 0) return [];
    if (raw.Count > MaxMaterialsPerBlock)
      throw new AppException(400, "INVALID_PLANNER_MATERIALS",
        $"Pro Planerblock können höchstens {MaxMaterialsPerBlock} Materialien gebucht werden.");

    var result = new List<ActionPlannerMaterialWriteValues>(raw.Count);
    var seen = new HashSet<uint>();
    foreach (var item in raw)
    {
      if (item is null || item.MaterialId == 0)
        throw new AppException(400, "INVALID_PLANNER_MATERIALS", "Ungültige Material-ID in den Buchungen.");
      if (item.Quantity == 0 || item.Quantity > MaxMaterialQuantity)
        throw new AppException(400, "INVALID_PLANNER_MATERIALS",
          "Die gebuchte Materialmenge muss größer als 0 sein.");
      if (!seen.Add(item.MaterialId))
        throw new AppException(400, "INVALID_PLANNER_MATERIALS",
          "Ein Material darf pro Planerblock nur einmal gebucht werden.");
      result.Add(new ActionPlannerMaterialWriteValues(item.MaterialId, item.Quantity));
    }
    return result;
  }
}
