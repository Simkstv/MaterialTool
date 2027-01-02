using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Backend.Exceptions;

namespace Backend.DTOs.Action;

// --------------------------------------------------
// Response DTOs (all BIGINT IDs serialized as decimal strings)
// --------------------------------------------------

public sealed record ActionStickerDto(
  string Id,
  string Emoji,
  double X,
  double Y,
  double Rotate,
  double Scale,
  int Z
);

public sealed record ActionParticipantMemberDto(
  string? UserId,
  string Name,
  string Role
);

public sealed record ActionSummaryDto(
  string Id,
  string OrganizationId,
  string Title,
  string StartDate,
  string EndDate,
  string Scope,
  string Icon,
  string Color,
  IReadOnlyList<ActionStickerDto> Stickers,
  string LocationName,
  string LocationAddress,
  double? LocationLat,
  double? LocationLon,
  uint? ParticipantsCount,
  uint? HelpersCount,
  string ParticipantsLabel,
  bool HasContent,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  IReadOnlyList<string> Modules,
  bool IsAssigned = false,
  bool CanAccess = true,
  bool IsReady = false
);

public sealed record ActionOrganizationMemberDto(
  string Id,
  string FirstName,
  string LastName,
  string DisplayName,
  string Email,
  string? AvatarKey
);

public sealed record ActionWorkgroupDto(
  string Id,
  string OrganizationId,
  string ActionId,
  string Name,
  string Icon,
  string Kind,
  string? Responsibility,
  bool IsProtected,
  uint Position,
  uint Revision,
  IReadOnlyList<string> MemberIds,
  string CreatedAt,
  string UpdatedAt,
  bool IsAssigned = false
);

public sealed record ActionTaskDto(
  string Id,
  string OrganizationId,
  string ActionId,
  string Title,
  bool IsDone,
  string? DueDate,
  string? AssignedUserId,
  string? AssignedUserName,
  string? WorkgroupId,
  uint Position,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  bool IsAssigned = false
);

public sealed record ActionNoteDto(
  string Id,
  string OrganizationId,
  string ActionId,
  string? AuthorUserId,
  string AuthorName,
  string Title,
  string Body,
  bool IsPinned,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  bool IsAssigned = false
);

public sealed record ActionAttachmentMetaDto(
  string Id,
  string OrganizationId,
  string ActionId,
  string? UploadedByUserId,
  string UploadedByName,
  string FileName,
  string ContentType,
  uint? ByteSize,
  string? Sha256Hex,
  uint Revision,
  string CreatedAt,
  string Kind = "file",
  string? ExternalUrl = null,
  string? ThumbnailUrl = null
);

public sealed record ActionAttachmentDownloadDto(
  string FileName,
  string ContentType,
  byte[] Content
);

public sealed record ActionMaterialItemDto(
  string Id,
  string OrganizationId,
  string ActionId,
  uint? MaterialId,
  uint? GroupId,
  string Name,
  string Kind,
  string Category,
  bool IsArchived,
  uint Quantity,
  string Note,
  uint Position,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  bool IsAssigned = false
);

public sealed record ActionDetailDto(
  string Id,
  string OrganizationId,
  string Title,
  string StartDate,
  string EndDate,
  string Scope,
  string Icon,
  string Color,
  IReadOnlyList<ActionStickerDto> Stickers,
  string LocationName,
  string LocationAddress,
  double? LocationLat,
  double? LocationLon,
  uint? ParticipantsCount,
  uint? HelpersCount,
  string ParticipantsLabel,
  IReadOnlyList<ActionParticipantMemberDto> ParticipantMembers,
  bool HasContent,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  IReadOnlyList<string> Modules,
  IReadOnlyList<ActionWorkgroupDto> Workgroups,
  IReadOnlyList<ActionTaskDto> Tasks,
  IReadOnlyList<ActionNoteDto> Notes,
  IReadOnlyList<ActionAttachmentMetaDto> Attachments,
  IReadOnlyList<ActionMaterialItemDto> MaterialItems,
  IReadOnlyList<ActionOrganizationMemberDto> OrganizationMembers,
  bool CanArchive,
  bool CanManagePeople,
  bool IsAssigned = false,
  string? CreatedByUserId = null,
  bool IsReady = false,
  // false: Die Person liest nur mit.
  bool CanAccess = true,
  // Eigene offene Beitrittsanfrage
  bool HasJoinRequest = false,
  // Offene Anfragen, nur für die AK-Leitung
  IReadOnlyList<string>? JoinRequestUserIds = null
);

// --------------------------------------------------
// Request DTOs & validated value records
// --------------------------------------------------

public sealed record ActionJoinCodeDto(string? Code, string? CreatedAt);

public sealed class ActionPersonRequest
{
  public bool Lead { get; init; }
}

public sealed class ActionJoinRequest
{
  public string? Code { get; init; }
}

public sealed class ActionJoinRequestAcceptRequest
{
  // null: „Nicht zugeteilt“
  public string? WorkgroupId { get; init; }

  public ulong? Validate()
  {
    if (WorkgroupId is null) return null;
    return ulong.TryParse(WorkgroupId, NumberStyles.None, CultureInfo.InvariantCulture, out var id) && id != 0
      ? id
      : throw new AppException(400, "INVALID_WORKGROUP_ID", "Der Arbeitskreis ist ungültig.");
  }
}

public sealed class ActionStickerRequest
{
  public string? Id { get; init; }
  public string? Emoji { get; init; }
  public double? X { get; init; }
  public double? Y { get; init; }
  public double? Rotate { get; init; }
  public double? Scale { get; init; }
  public int? Z { get; init; }
}

public sealed class ActionParticipantMemberRequest
{
  public string? UserId { get; init; }
  public string? Name { get; init; }
  public string? Role { get; init; }
}

public sealed class ActionWriteRequest
{
  public string? Title { get; init; }
  public string? StartDate { get; init; }
  public string? EndDate { get; init; }
  public string? Scope { get; init; }
  public string? Icon { get; init; }
  public string? Color { get; init; }
  public List<ActionStickerRequest?>? Stickers { get; init; }
  public string? LocationName { get; init; }
  public string? LocationAddress { get; init; }
  public double? LocationLat { get; init; }
  public double? LocationLon { get; init; }
  public uint? ParticipantsCount { get; init; }
  public uint? HelpersCount { get; init; }
  public string? ParticipantsLabel { get; init; }
  public List<ActionParticipantMemberRequest?>? ParticipantMembers { get; init; }
  public List<string?>? Modules { get; init; }
  // Arbeitskreise, die gleich mit angelegt werden; nur beim Erstellen.
  public List<ActionWorkgroupWriteRequest?>? Workgroups { get; init; }
  public uint? Revision { get; init; }

  public ActionWriteValues Validate(bool updating)
  {
    var title = ActionValidation.RequireSingleLine(Title, 1, 150, "Der Aktionsname muss zwischen 1 und 150 Zeichen lang sein.");
    var startDate = ActionValidation.ParseIsoDate(StartDate, "Das Startdatum muss im Format YYYY-MM-DD angegeben werden.");
    var endDate = ActionValidation.ParseIsoDate(EndDate, "Das Enddatum muss im Format YYYY-MM-DD angegeben werden.");
    if (endDate < startDate)
      throw new AppException(400, "INVALID_ACTION_DATE_RANGE", "Das Enddatum darf nicht vor dem Startdatum liegen.");

    var scope = ActionValidation.RequireScope(Scope ?? "Stamm");
    var icon = ActionValidation.RequireActionIcon(Icon ?? "tent");
    var color = ActionValidation.RequireColor(Color ?? "indigo");

    var locationName = ActionValidation.OptionalSingleLine(LocationName, 200, "Der Ortsname darf maximal 200 Zeichen lang sein.");
    var locationAddress = ActionValidation.OptionalSingleLine(LocationAddress, 300, "Die Adresse darf maximal 300 Zeichen lang sein.");

    if (LocationLat.HasValue != LocationLon.HasValue)
      throw new AppException(400, "INVALID_ACTION_LOCATION", "Breiten- und Längengrad müssen gemeinsam angegeben werden.");
    if (LocationLat.HasValue && (double.IsNaN(LocationLat.Value) || double.IsInfinity(LocationLat.Value) || LocationLat.Value is < -90 or > 90))
      throw new AppException(400, "INVALID_ACTION_LOCATION", "Ungültiger Breitengrad.");
    if (LocationLon.HasValue && (double.IsNaN(LocationLon.Value) || double.IsInfinity(LocationLon.Value) || LocationLon.Value is < -180 or > 180))
      throw new AppException(400, "INVALID_ACTION_LOCATION", "Ungültiger Längengrad.");

    if (ParticipantsCount > 100_000 || HelpersCount > 100_000)
      throw new AppException(400, "INVALID_ACTION_PARTICIPANTS", "Teilnehmenden- oder Helfendenzahl ist unrealistisch groß.");

    var participantsLabel = ActionValidation.OptionalSingleLine(ParticipantsLabel, 80, "Das Teilnehmenden-Label darf maximal 80 Zeichen lang sein.");
    var stickers = ActionValidation.ValidateStickers(Stickers);
    var members = ActionValidation.ValidateParticipantMembers(ParticipantMembers);
    var modules = Modules is null ? null : ActionModules.Parse(Modules);

    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_ACTION_REVISION", updating ? "Eine gültige Versionsnummer ist erforderlich." : "Beim Erstellen darf keine Versionsnummer übergeben werden.");

    if (updating && Workgroups is not null)
      throw new AppException(400, "INVALID_ACTION_WORKGROUPS", "Arbeitskreise lassen sich nur beim Erstellen mitgeben.");
    if (Workgroups?.Count > 20 || Workgroups?.Any(w => w is null || (w.Kind ?? "custom") != "custom" || w.MemberIds is not null) == true)
      throw new AppException(400, "INVALID_ACTION_WORKGROUPS", "Ungültige Auswahl der Arbeitskreise.");
    var workgroups = (Workgroups ?? []).Select(w => w!.Validate(updating: false)).ToList();

    return new ActionWriteValues(
      title, startDate, endDate, scope, icon, color, stickers,
      locationName, locationAddress, LocationLat, LocationLon,
      ParticipantsCount, HelpersCount, participantsLabel, members, modules, workgroups, Revision);
  }
}

public sealed record ActionWriteValues(
  string Title,
  DateOnly StartDate,
  DateOnly EndDate,
  string Scope,
  string Icon,
  string Color,
  IReadOnlyList<ActionStickerDto> Stickers,
  string LocationName,
  string LocationAddress,
  double? LocationLat,
  double? LocationLon,
  uint? ParticipantsCount,
  uint? HelpersCount,
  string ParticipantsLabel,
  IReadOnlyList<ActionParticipantMemberDto> ParticipantMembers,
  ActionModules? Modules,
  IReadOnlyList<ActionWorkgroupWriteValues> Workgroups,
  uint? Revision
);

// Bausteine, die eine Aktion nutzt. Fehlen sie in der Anfrage, bleiben sie unverändert (neu: alle an).
public sealed record ActionModules(bool Planner, bool Shopping, bool Material)
{
  public static readonly ActionModules All = new(true, true, true);

  public IReadOnlyList<string> ToKeys()
  {
    var keys = new List<string>(3);
    if (Planner) keys.Add("planner");
    if (Shopping) keys.Add("shopping");
    if (Material) keys.Add("material");
    return keys;
  }

  internal static ActionModules Parse(List<string?> raw)
  {
    if (raw.Count > 3 || raw.Distinct().Count() != raw.Count || raw.Any(key => key is not ("planner" or "shopping" or "material")))
      throw new AppException(400, "INVALID_ACTION_MODULES", "Ungültige Auswahl der Module.");
    return new ActionModules(raw.Contains("planner"), raw.Contains("shopping"), raw.Contains("material"));
  }
}

public sealed class ActionWorkgroupWriteRequest
{
  public string? Name { get; init; }
  public string? Icon { get; init; }
  public string? Kind { get; init; }
  public List<string?>? MemberIds { get; init; }
  public uint? Position { get; init; }
  public uint? Revision { get; init; }

  // Fehlt das Feld, gilt der Name; ausdrücklich null entfernt die Zuständigkeit.
  private readonly string? _responsibility;
  private readonly bool _hasResponsibility;
  public string? Responsibility
  {
    get => _responsibility;
    init { _responsibility = value; _hasResponsibility = true; }
  }

  public ActionWorkgroupWriteValues Validate(bool updating)
  {
    var name = ActionValidation.RequireSingleLine(Name, 1, 100, "Der Name des Arbeitskreises muss zwischen 1 und 100 Zeichen lang sein.");
    var icon = ActionValidation.RequireWorkgroupIcon(Icon ?? "users");
    var kind = ActionValidation.RequireWorkgroupKind(Kind ?? "custom");
    var memberIds = MemberIds is null ? null : ActionValidation.ParseUserIdList(MemberIds, 200);
    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_WORKGROUP_REVISION", "Ungültige Versionsnummer für den Arbeitskreis.");
    if (Responsibility is not (null or "program" or "kitchen" or "material"))
      throw new AppException(400, "INVALID_WORKGROUP_RESPONSIBILITY", "Ungültige Zuständigkeit für den Arbeitskreis.");
    return new ActionWorkgroupWriteValues(name, icon, kind, memberIds, Position, Revision, Responsibility, _hasResponsibility);
  }
}

public sealed record ActionWorkgroupWriteValues(
  string Name,
  string Icon,
  string Kind,
  IReadOnlyList<ulong>? MemberIds,
  uint? Position,
  uint? Revision,
  string? Responsibility,
  bool HasResponsibility
)
{
  // Nur eigene Arbeitskreise haben eine Zuständigkeit. Ein Standardname legt sie fest,
  // jeder andere Name lässt sie stehen.
  internal string? ResolveResponsibility(string kind, string? currentName, string? current)
  {
    if (kind != "custom")
      return Responsibility is null
        ? null
        : throw new AppException(400, "INVALID_WORKGROUP_RESPONSIBILITY", "Dieser Arbeitskreis kann keine eigene Zuständigkeit haben.");
    if (HasResponsibility) return Responsibility;
    return Name == currentName ? current : ActionValidation.ResponsibilityFromName(Name) ?? current;
  }
}

public sealed class ActionWorkgroupMembersRequest
{
  public List<string?>? MemberIds { get; init; }
  public uint? Revision { get; init; }

  public ActionWorkgroupMembersValues Validate()
  {
    if (MemberIds is null)
      throw new AppException(400, "INVALID_WORKGROUP_MEMBERS", "Die Mitgliederliste fehlt.");
    if (Revision is null or 0)
      throw new AppException(400, "INVALID_WORKGROUP_REVISION", "Eine gültige Versionsnummer ist erforderlich.");
    return new ActionWorkgroupMembersValues(ActionValidation.ParseUserIdList(MemberIds, 200), Revision.Value);
  }
}

public sealed record ActionWorkgroupMembersValues(IReadOnlyList<ulong> MemberIds, uint Revision);

public sealed class ActionTaskWriteRequest
{
  public string? Title { get; init; }
  public bool? IsDone { get; init; }
  public string? DueDate { get; init; }
  public string? AssignedUserId { get; init; }
  public uint? Position { get; init; }
  public uint? Revision { get; init; }

  // Fehlt das Feld beim Ändern, bleibt der Arbeitskreis; ausdrücklich null entfernt ihn.
  private readonly string? _workgroupId;
  private readonly bool _hasWorkgroupId;
  public string? WorkgroupId
  {
    get => _workgroupId;
    init { _workgroupId = value; _hasWorkgroupId = true; }
  }

  public ActionTaskWriteValues Validate(bool updating)
  {
    var title = ActionValidation.RequireSingleLine(Title, 1, 200, "Der Aufgabentitel muss zwischen 1 und 200 Zeichen lang sein.");
    DateOnly? dueDate = string.IsNullOrWhiteSpace(DueDate)
      ? null
      : ActionValidation.ParseIsoDate(DueDate, "Das Fälligkeitsdatum muss im Format YYYY-MM-DD angegeben werden.");
    ulong? assignedUserId = string.IsNullOrWhiteSpace(AssignedUserId)
      ? null
      : ActionValidation.ParsePositiveId(AssignedUserId, "INVALID_USER_ID", "Ungültige Benutzer-ID.");
    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_TASK_REVISION", "Ungültige Versionsnummer für die Aufgabe.");
    ulong? workgroupId = string.IsNullOrWhiteSpace(WorkgroupId)
      ? null
      : ActionValidation.ParsePositiveId(WorkgroupId, "INVALID_WORKGROUP_ID", "Ungültige Arbeitskreis-ID.");
    return new ActionTaskWriteValues(title, IsDone ?? false, dueDate, assignedUserId, Position, Revision, workgroupId, _hasWorkgroupId);
  }
}

public sealed record ActionTaskWriteValues(
  string Title,
  bool IsDone,
  DateOnly? DueDate,
  ulong? AssignedUserId,
  uint? Position,
  uint? Revision,
  ulong? WorkgroupId,
  bool HasWorkgroupId
);

public sealed class ActionNoteWriteRequest
{
  public string? Title { get; init; }
  public string? Body { get; init; }
  public bool? IsPinned { get; init; }
  public uint? Revision { get; init; }

  public ActionNoteWriteValues Validate(bool updating)
  {
    var title = ActionValidation.OptionalSingleLine(Title, 150, "Der Notiztitel darf maximal 150 Zeichen lang sein.");
    var body = ActionValidation.RequireMultiLine(Body, 1, 10_000, "Der Notiztext muss zwischen 1 und 10.000 Zeichen lang sein.");
    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_NOTE_REVISION", "Ungültige Versionsnummer für die Notiz.");
    return new ActionNoteWriteValues(title, body, IsPinned ?? false, Revision);
  }
}

public sealed record ActionNoteWriteValues(string Title, string Body, bool IsPinned, uint? Revision);

public sealed class ActionAttachmentUploadRequest
{
  public string? FileName { get; init; }
  public string? ContentType { get; init; }
  public string? ContentBase64 { get; init; }

  public ActionAttachmentUploadValues Validate()
  {
    var rawName = ActionValidation.RequireSingleLine(FileName, 1, 255, "Der Dateiname muss zwischen 1 und 255 Zeichen lang sein.");
    var safeName = ActionValidation.SanitizeFileName(rawName);
    var contentType = ActionValidation.ValidateAttachmentContentType(ContentType, safeName);

    if (string.IsNullOrWhiteSpace(ContentBase64))
      throw new AppException(400, "INVALID_ATTACHMENT", "Der Dateiinhalt fehlt.");

    // Guard against huge strings before Base64 decoding (5 MB * 4/3 + small slack).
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
    return new ActionAttachmentUploadValues(safeName, contentType, bytes, sha256Hex);
  }
}

public sealed record ActionAttachmentUploadValues(
  string FileName,
  string ContentType,
  byte[] Content,
  string Sha256Hex
);

public sealed class ActionAttachmentLinkCreateRequest
{
  public string? Name { get; init; }
  public string? Url { get; init; }
  public string? ThumbnailUrl { get; init; }

  public ActionAttachmentLinkCreateValues Validate()
  {
    var url = ActionValidation.RequireHttpUrl(Url, 2000, "Bitte gib eine gültige http://- oder https://-URL an.");
    var thumbnailUrl = string.IsNullOrWhiteSpace(ThumbnailUrl)
      ? null
      : ActionValidation.RequireHttpUrl(ThumbnailUrl, 2000, "Ungültige Vorschau-URL.");
    var rawName = string.IsNullOrWhiteSpace(Name)
      ? ActionValidation.DefaultLinkName(url)
      : Name;
    var name = ActionValidation.RequireSingleLine(rawName, 1, 255, "Der Link-Name muss zwischen 1 und 255 Zeichen lang sein.");
    return new ActionAttachmentLinkCreateValues(name, url, thumbnailUrl);
  }
}

public sealed record ActionAttachmentLinkCreateValues(
  string Name,
  string Url,
  string? ThumbnailUrl
);

public sealed class ActionMaterialItemWriteRequest
{
  public uint? MaterialId { get; init; }
  public uint? GroupId { get; init; }
  public uint? Quantity { get; init; }
  public string? Note { get; init; }
  public uint? Position { get; init; }
  public uint? Revision { get; init; }

  public ActionMaterialItemWriteValues Validate(bool updating)
  {
    var hasMaterial = MaterialId.HasValue && MaterialId.Value > 0;
    var hasGroup = GroupId.HasValue && GroupId.Value > 0;
    if (hasMaterial == hasGroup)
      throw new AppException(400, "INVALID_ACTION_MATERIAL", "Gib genau entweder ein Material oder eine Materialgruppe an.");
    if (Quantity is null or 0 || Quantity > 100_000)
      throw new AppException(400, "INVALID_ACTION_MATERIAL", "Die Menge muss zwischen 1 und 100.000 liegen.");
    var note = ActionValidation.OptionalMultiLine(Note, 500, "Die Notiz darf maximal 500 Zeichen lang sein.");
    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_ACTION_MATERIAL_REVISION", "Ungültige Versionsnummer für den Materialeintrag.");
    return new ActionMaterialItemWriteValues(
      hasMaterial ? MaterialId : null,
      hasGroup ? GroupId : null,
      Quantity.Value,
      note,
      Position,
      Revision);
  }
}

public sealed record ActionMaterialItemWriteValues(
  uint? MaterialId,
  uint? GroupId,
  uint Quantity,
  string Note,
  uint? Position,
  uint? Revision
);

internal static partial class ActionValidation
{
  public const int MaxAttachmentBytes = 5 * 1024 * 1024; // 5 MB

  private static readonly HashSet<string> AllowedScopes = new(StringComparer.Ordinal)
  {
    "Stamm", "Wös", "Jupfis", "Pfadis", "Rover", "Leiter", "Diözese", "Bundeslager/-aktion", "International"
  };

  private static readonly HashSet<string> AllowedColors = new(StringComparer.Ordinal)
  {
    "indigo", "mint", "amber", "yellow", "blue", "rose", "cosmos", "ember", "holo"
  };

  private static readonly HashSet<string> AllowedActionIcons = new(StringComparer.Ordinal)
  {
    "tent", "trees", "flame", "compass", "backpack", "mountain", "utensils",
    "calendar-days", "sparkles", "map-pin", "ghost", "snowflake", "footprints",
    "waves", "flag", "dice-5", "church", "gift", "bike", "music", "trophy",
    "heart-handshake", "moon", "hammer"
  };

  private static readonly HashSet<string> AllowedWorkgroupIcons = new(StringComparer.Ordinal)
  {
    "shield", "utensils", "compass", "package", "wrench", "camera",
    "music", "car", "heartPulse", "tent", "users", "megaphone"
  };

  private static readonly HashSet<string> AllowedWorkgroupKinds = new(StringComparer.Ordinal)
  {
    "lead", "custom", "other"
  };

  private static readonly HashSet<string> AllowedAttachmentContentTypes = new(StringComparer.OrdinalIgnoreCase)
  {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "text/plain",
    "text/csv",
    "text/markdown",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet",
    "application/vnd.oasis.opendocument.presentation",
  };

  [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}$")]
  private static partial Regex IsoDateRegex();

  [GeneratedRegex(@"^[1-9][0-9]{0,19}$")]
  private static partial Regex PositiveDecimalIdRegex();

  internal static ulong ParsePositiveId(string? raw, string code, string message)
  {
    if (string.IsNullOrEmpty(raw) || !PositiveDecimalIdRegex().IsMatch(raw)
      || !ulong.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id == 0)
      throw new AppException(400, code, message);
    return id;
  }

  internal static void RequireScopeIds(ulong organizationId, ulong? actionId = null)
  {
    if (organizationId == 0 || (actionId.HasValue && actionId.Value == 0))
      throw new AppException(400, "INVALID_ACTION_SCOPE", "Organisations- und Aktions-ID müssen gültige positive Zahlen sein.");
  }

  internal static void RequireEntityRevision(ulong id, uint revision, string code = "INVALID_ACTION_REVISION")
  {
    if (id == 0 || revision == 0)
      throw new AppException(400, code, "ID und Versionsnummer sind erforderlich.");
  }

  internal static DateOnly ParseIsoDate(string? raw, string message)
  {
    var trimmed = raw?.Trim();
    if (string.IsNullOrEmpty(trimmed) || !IsoDateRegex().IsMatch(trimmed)
      || !DateOnly.TryParseExact(trimmed, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
      || date.Year is < 1900 or > 2199)
      throw new AppException(400, "INVALID_ACTION_DATE", message);
    return date;
  }

  internal static string RequireSingleLine(string? raw, int min, int max, string message)
  {
    var value = raw?.Trim();
    if (string.IsNullOrEmpty(value) || value.Length < min || value.Length > max || value.Any(char.IsControl))
      throw new AppException(400, "INVALID_ACTION_INPUT", message);
    return value;
  }

  internal static string OptionalSingleLine(string? raw, int max, string message)
  {
    var value = raw?.Trim() ?? "";
    if (value.Length > max || value.Any(char.IsControl))
      throw new AppException(400, "INVALID_ACTION_INPUT", message);
    return value;
  }

  internal static string RequireMultiLine(string? raw, int min, int max, string message)
  {
    var value = raw?.Trim();
    if (string.IsNullOrEmpty(value) || value.Length < min || value.Length > max
      || value.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
      throw new AppException(400, "INVALID_ACTION_INPUT", message);
    return value;
  }

  internal static string OptionalMultiLine(string? raw, int max, string message)
  {
    var value = raw?.Trim() ?? "";
    if (value.Length > max || value.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
      throw new AppException(400, "INVALID_ACTION_INPUT", message);
    return value;
  }

  internal static string RequireScope(string raw)
  {
    var value = raw.Trim();
    if (!AllowedScopes.Contains(value))
      throw new AppException(400, "INVALID_ACTION_SCOPE_LABEL", "Ungültige Ebene/Stufe.");
    return value;
  }

  internal static string RequireColor(string raw)
  {
    var value = raw.Trim();
    if (!AllowedColors.Contains(value))
      throw new AppException(400, "INVALID_ACTION_COLOR", "Ungültige Aktionsfarbe oder Kartenhintergrund.");
    return value;
  }

  internal static string RequireActionIcon(string raw)
  {
    var value = raw.Trim();
    if (!AllowedActionIcons.Contains(value))
      throw new AppException(400, "INVALID_ACTION_ICON", "Ungültiges Aktions-Icon.");
    return value;
  }

  internal static string RequireWorkgroupIcon(string raw)
  {
    var value = raw.Trim();
    if (!AllowedWorkgroupIcons.Contains(value))
      throw new AppException(400, "INVALID_WORKGROUP_ICON", "Ungültiges Arbeitskreis-Icon.");
    return value;
  }

  internal static string RequireWorkgroupKind(string raw)
  {
    var value = raw.Trim();
    if (!AllowedWorkgroupKinds.Contains(value))
      throw new AppException(400, "INVALID_WORKGROUP_KIND", "Ungültiger Arbeitskreis-Typ.");
    return value;
  }

  // Dieselben Namen trägt Migration 041 für bestehende Arbeitskreise nach.
  internal static string? ResponsibilityFromName(string name)
  {
    var value = name.Trim().ToLowerInvariant();
    if (value.StartsWith("ak ", StringComparison.Ordinal) || value.StartsWith("ak-", StringComparison.Ordinal))
      value = value[3..].Trim();
    return value switch
    {
      "küche" => "kitchen",
      "programm" => "program",
      "material" => "material",
      _ => null,
    };
  }

  internal static IReadOnlyList<ActionStickerDto> ValidateStickers(List<ActionStickerRequest?>? raw)
  {
    if (raw is null) return [];
    if (raw.Count > 32)
      throw new AppException(400, "INVALID_ACTION_STICKERS", "Maximal 32 Sticker pro Aktion sind erlaubt.");

    var result = new List<ActionStickerDto>(raw.Count);
    var seen = new HashSet<string>(StringComparer.Ordinal);
    foreach (var item in raw)
    {
      if (item is null)
        throw new AppException(400, "INVALID_ACTION_STICKERS", "Ungültiger Sticker-Eintrag.");
      var id = RequireSingleLine(item.Id, 1, 64, "Ungültige Sticker-ID.");
      if (!seen.Add(id))
        throw new AppException(400, "INVALID_ACTION_STICKERS", "Doppelte Sticker-ID.");
      var emoji = RequireSingleLine(item.Emoji, 1, 64, "Ungültiges Sticker-Motiv.");
      if (item.X is null || item.Y is null || item.Rotate is null || item.Scale is null || item.Z is null
        || !double.IsFinite(item.X.Value) || item.X.Value is < -20 or > 120
        || !double.IsFinite(item.Y.Value) || item.Y.Value is < -20 or > 120
        || !double.IsFinite(item.Rotate.Value) || item.Rotate.Value is < -360 or > 360
        || !double.IsFinite(item.Scale.Value) || item.Scale.Value is < 0.2 or > 4
        || item.Z.Value is < 0 or > 10_000)
        throw new AppException(400, "INVALID_ACTION_STICKERS", "Ungültige Sticker-Position oder Skalierung.");

      result.Add(new ActionStickerDto(id, emoji, item.X.Value, item.Y.Value, item.Rotate.Value, item.Scale.Value, item.Z.Value));
    }
    return result;
  }

  internal static IReadOnlyList<ActionParticipantMemberDto> ValidateParticipantMembers(List<ActionParticipantMemberRequest?>? raw)
  {
    if (raw is null) return [];
    if (raw.Count > 500)
      throw new AppException(400, "INVALID_ACTION_PARTICIPANTS", "Maximal 500 Teilnehmenden-Einträge sind erlaubt.");

    var result = new List<ActionParticipantMemberDto>(raw.Count);
    foreach (var item in raw)
    {
      if (item is null)
        throw new AppException(400, "INVALID_ACTION_PARTICIPANTS", "Ungültiger Teilnehmenden-Eintrag.");
      string? userId = null;
      if (!string.IsNullOrWhiteSpace(item.UserId))
      {
        var parsed = ParsePositiveId(item.UserId.Trim(), "INVALID_USER_ID", "Ungültige Benutzer-ID in der Teilnehmendenliste.");
        userId = parsed.ToString(CultureInfo.InvariantCulture);
      }
      var name = RequireSingleLine(item.Name, 1, 120, "Der Name eines Teilnehmenden-Eintrags muss zwischen 1 und 120 Zeichen lang sein.");
      var role = OptionalSingleLine(item.Role, 40, "Die Rolle eines Teilnehmenden-Eintrags darf maximal 40 Zeichen lang sein.");
      result.Add(new ActionParticipantMemberDto(userId, name, role));
    }
    return result;
  }

  internal static IReadOnlyList<ulong> ParseUserIdList(List<string?> raw, int maxCount)
  {
    if (raw.Count > maxCount)
      throw new AppException(400, "INVALID_WORKGROUP_MEMBERS", $"Maximal {maxCount} Mitglieder sind erlaubt.");
    var seen = new HashSet<ulong>();
    var result = new List<ulong>(raw.Count);
    foreach (var item in raw)
    {
      var id = ParsePositiveId(item?.Trim(), "INVALID_USER_ID", "Ungültige Benutzer-ID.");
      if (seen.Add(id)) result.Add(id);
    }
    return result;
  }

  internal static string SanitizeFileName(string raw)
  {
    var name = raw.Replace('\\', '/');
    var lastSlash = name.LastIndexOf('/');
    if (lastSlash >= 0) name = name[(lastSlash + 1)..];
    name = name.Trim().Replace("\"", "");
    if (string.IsNullOrEmpty(name) || name is "." or ".." || name.Length > 255)
      throw new AppException(400, "INVALID_ATTACHMENT", "Ungültiger Dateiname.");
    return name;
  }

  private static readonly Dictionary<string, string> ExtensionToContentType = new(StringComparer.OrdinalIgnoreCase)
  {
    [".pdf"] = "application/pdf",
    [".jpg"] = "image/jpeg",
    [".jpeg"] = "image/jpeg",
    [".png"] = "image/png",
    [".webp"] = "image/webp",
  };

  internal static string ValidateAttachmentContentType(string? raw, string? fileName = null)
  {
    var value = raw?.Trim().ToLowerInvariant();
    if (string.IsNullOrEmpty(value) || value == "application/octet-stream")
    {
      var ext = string.IsNullOrEmpty(fileName) ? "" : Path.GetExtension(fileName);
      if (ExtensionToContentType.TryGetValue(ext, out var inferred))
      {
        value = inferred;
      }
    }
    if (string.IsNullOrEmpty(value) || !AllowedAttachmentContentTypes.Contains(value))
      throw new AppException(400, "UNSUPPORTED_ATTACHMENT_TYPE", "Dieser Dateityp ist aus Sicherheitsgründen nicht erlaubt.");
    return value;
  }

  internal static string RequireHttpUrl(string? raw, int maxLength, string message)
  {
    var value = raw?.Trim();
    if (string.IsNullOrEmpty(value) || value.Length > maxLength || value.Any(char.IsControl))
      throw new AppException(400, "INVALID_ATTACHMENT_LINK", message);
    if (!Uri.TryCreate(value, UriKind.Absolute, out var uri)
      || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
      || string.IsNullOrWhiteSpace(uri.Host))
      throw new AppException(400, "INVALID_ATTACHMENT_LINK", message);
    var canonical = uri.AbsoluteUri;
    if (canonical.Length > maxLength)
      throw new AppException(400, "INVALID_ATTACHMENT_LINK", message);
    return canonical;
  }

  internal static string DefaultLinkName(string url)
  {
    if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && !string.IsNullOrWhiteSpace(uri.Host))
    {
      var host = uri.Host;
      if (host.StartsWith("www.", StringComparison.OrdinalIgnoreCase) && host.Length > 4)
        host = host[4..];
      return host.Length > 255 ? host[..255] : host;
    }
    return "Externer Link";
  }

  // Nur diese Typen zeigt der Browser direkt an, alles andere wird heruntergeladen.
  internal static bool IsInlineContentType(string contentType) =>
    contentType is "application/pdf" or "image/jpeg" or "image/png" or "image/webp" or "image/gif";

  private static bool IsZipFile(byte[] bytes) =>
    bytes.AsSpan().StartsWith((ReadOnlySpan<byte>)[0x50, 0x4B, 0x03, 0x04]);

  private static bool IsOleFile(byte[] bytes) =>
    bytes.AsSpan().StartsWith((ReadOnlySpan<byte>)[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);

  internal static void VerifyMagicBytes(string contentType, byte[] bytes)
  {
    var valid = contentType switch
    {
      "application/pdf" => bytes.Length >= 5 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F' && bytes[4] == '-',
      "image/png" => bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47,
      "image/jpeg" => bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF,
      "image/gif" => bytes.Length >= 6 && bytes[0] == 'G' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == '8',
      "image/webp" => bytes.Length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
        && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P',
      "application/msword" or "application/vnd.ms-excel" or "application/vnd.ms-powerpoint" => IsOleFile(bytes),
      // Kennwortgeschützte Office-Dateien (docx, xlsx, pptx) liegen ebenfalls im OLE-Format vor.
      _ when contentType.StartsWith("application/vnd.openxmlformats-", StringComparison.Ordinal) =>
        IsZipFile(bytes) || IsOleFile(bytes),
      _ when contentType.StartsWith("application/vnd.oasis.", StringComparison.Ordinal) => IsZipFile(bytes),
      _ => true,
    };
    if (!valid)
      throw new AppException(400, "INVALID_ATTACHMENT_CONTENT", "Der Dateiinhalt entspricht nicht dem angegebenen Dateityp.");
  }
}
