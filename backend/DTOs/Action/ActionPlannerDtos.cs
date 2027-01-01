using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Backend.Exceptions;
using Backend.Services;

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

public sealed record ActionPlannerBlockCustomMaterialDto(
  string Id,
  string Name,
  uint Quantity
);

public sealed record ActionPlannerBlockRecipeDto(
  string Id,
  string Name
);

public sealed record ActionPlannerBlockAttachmentDto(
  string Id,
  string Kind,
  string FileName,
  string ContentType,
  uint? ByteSize,
  string? ExternalUrl,
  string? ThumbnailUrl,
  string? UploadedByUserId,
  string UploadedByName,
  uint Revision,
  string CreatedAt
);

public sealed record ActionPlannerBlockAttachmentDownloadDto(
  string FileName,
  string ContentType,
  byte[] Content
);

public sealed record ActionPlannerBlockAttachmentMutationResultDto(
  ActionPlannerBlockAttachmentDto Attachment,
  uint BlockRevision
);

public sealed record ActionPlannerRevisionResultDto(
  string BlockId,
  uint Revision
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
  IReadOnlyList<ActionPlannerBlockMaterialDto> Materials,
  IReadOnlyList<ActionPlannerBlockCustomMaterialDto> CustomMaterials,
  IReadOnlyList<string> RecipeIds,
  IReadOnlyList<ActionPlannerBlockRecipeDto> Recipes,
  IReadOnlyList<ActionPlannerBlockAttachmentDto> Attachments,
  bool NoRecipe
);

// Von Hand gesetzt; ohne Eintrag ergibt sich der Stand eines Tages aus seinen Blöcken.
public sealed record ActionPlannerDayStateDto(string Date, bool IsDone);

public sealed class ActionPlannerDayStateRequest
{
  // null: wieder automatisch.
  public bool? IsDone { get; init; }
}

public sealed record ActionPlannerResponseDto(
  string OrganizationId,
  string ActionId,
  ActionPlannerDateRangeDto? DateRange,
  ActionPlannerParticipantSummaryDto? ParticipantSummary,
  IReadOnlyList<ActionPlannerBlockDto> Blocks,
  IReadOnlyList<ActionPlannerDayStateDto> DayStates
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

public sealed class ActionPlannerCustomMaterialWriteItem
{
  public string? Name { get; init; }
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
  public List<string>? RecipeIds { get; init; }
  // Fehlt das Feld beim Ändern, bleibt der Stand.
  public bool? NoRecipe { get; init; }
  public string? NotesHtml { get; init; }
  public int? PreferredCol { get; init; }
  public uint? Revision { get; init; }
  public List<string>? PeopleUserIds { get; init; }
  public List<ActionPlannerMaterialWriteItem>? Materials { get; init; }
  public List<ActionPlannerCustomMaterialWriteItem>? CustomMaterials { get; init; }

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
    var recipeIds = ActionPlannerValidation.ValidateRecipeIds(RecipeIds, RecipeId);
    var primaryRecipeId = recipeIds.Count > 0 ? recipeIds[0] : (ulong?)null;
    var notesHtml = ActionPlannerValidation.ValidateNotesHtml(NotesHtml);
    var preferredCol = ActionPlannerValidation.ValidatePreferredCol(PreferredCol);
    var peopleUserIds = ActionPlannerValidation.ValidatePeopleUserIds(PeopleUserIds);
    var materials = ActionPlannerValidation.ValidateMaterials(Materials);
    var customMaterials = ActionPlannerValidation.ValidateCustomMaterials(CustomMaterials);

    return new ActionPlannerBlockWriteValues(
      blockDate,
      startMinutes,
      endMinutes,
      title,
      blockType,
      workgroupId,
      primaryRecipeId,
      recipeIds,
      notesHtml,
      preferredCol,
      revision,
      peopleUserIds,
      materials,
      customMaterials,
      blockType != "Essen" || recipeIds.Count > 0 ? false : NoRecipe);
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

public sealed class ActionPlannerBlockRestoreRequest
{
  public uint? Revision { get; init; }

  public uint Validate()
  {
    if (Revision is null || Revision == 0)
      throw new AppException(400, "INVALID_PLANNER_REVISION", "Die Block-Version (Revision) ist erforderlich.");
    return Revision.Value;
  }
}

public sealed class ActionPlannerAttachmentUploadRequest
{
  public string? FileName { get; init; }
  public string? ContentType { get; init; }
  public string? ContentBase64 { get; init; }

  public ActionPlannerAttachmentUploadValues Validate()
  {
    var rawName = ActionValidation.RequireSingleLine(FileName, 1, 255, "Der Dateiname muss zwischen 1 und 255 Zeichen lang sein.");
    var safeName = ActionValidation.SanitizeFileName(rawName);
    var contentType = ActionPlannerValidation.ResolveAttachmentContentType(ContentType, safeName);

    if (string.IsNullOrWhiteSpace(ContentBase64))
      throw new AppException(400, "INVALID_ATTACHMENT", "Der Dateiinhalt fehlt.");

    // Guard against oversized payloads before Base64 decoding (5 MB * 4/3 + slack).
    var trimmed = ContentBase64.Trim();
    if (trimmed.Length > 7_000_000)
      throw new AppException(413, "ATTACHMENT_TOO_LARGE", "Der Anhang darf maximal 5 MB groß sein.");

    byte[] bytes;
    try
    {
      bytes = Convert.FromBase64String(trimmed);
    }
    catch (FormatException)
    {
      throw new AppException(400, "INVALID_ATTACHMENT", "Der Dateiinhalt ist kein gültiges Base64.");
    }

    if (bytes.Length == 0)
      throw new AppException(400, "INVALID_ATTACHMENT", "Leere Dateien können nicht hochgeladen werden.");
    if (bytes.Length > ActionValidation.MaxAttachmentBytes)
      throw new AppException(413, "ATTACHMENT_TOO_LARGE", "Der Anhang darf maximal 5 MB groß sein.");

    ActionValidation.VerifyMagicBytes(contentType, bytes);
    var sha256Hex = Convert.ToHexStringLower(SHA256.HashData(bytes));
    return new ActionPlannerAttachmentUploadValues(safeName, contentType, bytes, sha256Hex);
  }
}

public sealed class ActionPlannerAttachmentLinkRequest
{
  public string? Url { get; init; }
  public string? Title { get; init; }
  public string? ThumbnailUrl { get; init; }

  public ActionPlannerAttachmentLinkValues Validate()
  {
    var url = ActionPlannerValidation.ValidateExternalHttpUrl(Url, "Link-URL");
    var parsed = new Uri(url);
    var rawTitle = Title?.Trim();
    var title = string.IsNullOrEmpty(rawTitle)
      ? parsed.Host.TrimStart('w', '.').Length > 0 ? parsed.Host.Replace("www.", "", StringComparison.OrdinalIgnoreCase) : "Externer Link"
      : rawTitle;
    if (title.Length > 255 || title.Any(char.IsControl))
      throw new AppException(400, "INVALID_ATTACHMENT_TITLE", "Der Link-Titel darf maximal 255 Zeichen lang sein.");

    string? thumbnailUrl = null;
    if (!string.IsNullOrWhiteSpace(ThumbnailUrl))
      thumbnailUrl = ActionPlannerValidation.ValidateExternalHttpUrl(ThumbnailUrl, "Vorschaubild-URL");

    return new ActionPlannerAttachmentLinkValues(url, title, thumbnailUrl);
  }
}

public sealed record ActionPlannerMaterialWriteValues(uint MaterialId, uint Quantity);
public sealed record ActionPlannerCustomMaterialWriteValues(string Name, uint Quantity);

public sealed record ActionPlannerAttachmentUploadValues(
  string FileName,
  string ContentType,
  byte[] Content,
  string Sha256Hex
);

public sealed record ActionPlannerAttachmentLinkValues(
  string ExternalUrl,
  string Title,
  string? ThumbnailUrl
);

public sealed record ActionPlannerBlockWriteValues(
  DateOnly BlockDate,
  ushort StartMinutes,
  ushort EndMinutes,
  string Title,
  string BlockType,
  ulong? WorkgroupId,
  ulong? RecipeId,
  IReadOnlyList<ulong> RecipeIds,
  string? NotesHtml,
  int? PreferredCol,
  uint Revision,
  IReadOnlyList<ulong> PeopleUserIds,
  IReadOnlyList<ActionPlannerMaterialWriteValues> Materials,
  IReadOnlyList<ActionPlannerCustomMaterialWriteValues> CustomMaterials,
  bool? NoRecipe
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
  private const int MaxCustomMaterialsPerBlock = 100;
  private const int MaxCustomMaterialNameLength = 160;
  private const int MaxRecipesPerBlock = 50;
  private const uint MaxMaterialQuantity = 1_000_000;
  private const int MaxPreferredCol = 20;
  private const int MaxUrlLength = 2000;

  private static readonly HashSet<string> AllowedBlockTypes = new(StringComparer.Ordinal)
  {
    "Programm",
    "Essen",
    "Neutral",
  };

  private static readonly Dictionary<string, string> ExtensionMimeMap = new(StringComparer.OrdinalIgnoreCase)
  {
    [".pdf"] = "application/pdf",
    [".jpg"] = "image/jpeg",
    [".jpeg"] = "image/jpeg",
    [".png"] = "image/png",
    [".webp"] = "image/webp",
    [".gif"] = "image/gif",
    [".txt"] = "text/plain",
    [".csv"] = "text/csv",
    [".md"] = "text/markdown",
    [".doc"] = "application/msword",
    [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    [".xls"] = "application/vnd.ms-excel",
    [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    [".ppt"] = "application/vnd.ms-powerpoint",
    [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    [".odt"] = "application/vnd.oasis.opendocument.text",
    [".ods"] = "application/vnd.oasis.opendocument.spreadsheet",
    [".odp"] = "application/vnd.oasis.opendocument.presentation",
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

  internal static void RequireAttachmentId(ulong attachmentId)
  {
    if (attachmentId == 0)
      throw new AppException(400, "INVALID_ATTACHMENT_ID",
        "Ungültige Anhang-ID.");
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

  internal static IReadOnlyList<ulong> ValidateRecipeIds(IReadOnlyList<string>? rawList, string? rawSingle)
  {
    if (rawList is not null)
    {
      if (rawList.Count > MaxRecipesPerBlock)
        throw new AppException(400, "INVALID_PLANNER_RECIPES",
          $"Pro Planerblock können höchstens {MaxRecipesPerBlock} Rezepte verknüpft werden.");

      var result = new List<ulong>(rawList.Count);
      var seen = new HashSet<ulong>();
      foreach (var entry in rawList)
      {
        var parsed = ParseOptionalUInt64Id(entry, "Rezept-ID");
        if (parsed is null) continue;
        if (seen.Add(parsed.Value))
          result.Add(parsed.Value);
      }
      return result;
    }

    var single = ParseOptionalUInt64Id(rawSingle, "Rezept-ID");
    return single.HasValue ? [single.Value] : [];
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
    return NotesHtmlSanitizer.Sanitize(raw);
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

  internal static IReadOnlyList<ActionPlannerCustomMaterialWriteValues> ValidateCustomMaterials(
    IReadOnlyList<ActionPlannerCustomMaterialWriteItem>? raw)
  {
    if (raw is null || raw.Count == 0) return [];
    if (raw.Count > MaxCustomMaterialsPerBlock)
      throw new AppException(400, "INVALID_PLANNER_CUSTOM_MATERIALS",
        $"Pro Planerblock können höchstens {MaxCustomMaterialsPerBlock} freie Materialien hinterlegt werden.");

    var result = new List<ActionPlannerCustomMaterialWriteValues>(raw.Count);
    foreach (var item in raw)
    {
      if (item is null)
        throw new AppException(400, "INVALID_PLANNER_CUSTOM_MATERIALS", "Ungültiger Eintrag in den freien Materialien.");
      var name = item.Name?.Trim();
      if (string.IsNullOrEmpty(name) || name.Length > MaxCustomMaterialNameLength || name.Any(char.IsControl))
        throw new AppException(400, "INVALID_PLANNER_CUSTOM_MATERIALS",
          $"Der Name eines freien Materials muss zwischen 1 und {MaxCustomMaterialNameLength} Zeichen lang sein.");
      if (item.Quantity == 0 || item.Quantity > MaxMaterialQuantity)
        throw new AppException(400, "INVALID_PLANNER_CUSTOM_MATERIALS",
          "Die Menge eines freien Materials muss größer als 0 sein.");
      result.Add(new ActionPlannerCustomMaterialWriteValues(name, item.Quantity));
    }
    return result;
  }

  internal static string ResolveAttachmentContentType(string? rawContentType, string fileName)
  {
    var candidate = rawContentType?.Trim().ToLowerInvariant();
    if (string.IsNullOrEmpty(candidate) || candidate == "application/octet-stream")
    {
      var ext = Path.GetExtension(fileName);
      if (!string.IsNullOrEmpty(ext) && ExtensionMimeMap.TryGetValue(ext, out var inferred))
        return inferred;
    }
    return ActionValidation.ValidateAttachmentContentType(candidate);
  }

  internal static string ValidateExternalHttpUrl(string? raw, string label)
  {
    var trimmed = raw?.Trim();
    if (string.IsNullOrEmpty(trimmed) || trimmed.Length > MaxUrlLength || trimmed.Any(char.IsControl))
      throw new AppException(400, "INVALID_ATTACHMENT_URL",
        $"Bitte eine gültige {label} angeben (max. {MaxUrlLength} Zeichen).");
    if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
      || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
      || string.IsNullOrWhiteSpace(uri.Host))
      throw new AppException(400, "INVALID_ATTACHMENT_URL",
        $"Die {label} muss mit http:// oder https:// beginnen.");
    return uri.ToString();
  }
}
