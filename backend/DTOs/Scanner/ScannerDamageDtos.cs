using System.Globalization;
using Backend.Exceptions;

namespace Backend.DTOs.Scanner;

public static class ScannerDamageValidation
{
  public const int MaxQrCodeLength = 100;
  public const int MaxNoteLength = 2000;
  public const int MaxTitleLength = 150;
  public const int MaxReasonLength = 500;
  public const int MaxFileNameLength = 255;
  public const int MaxPhotoBytes = 5 * 1024 * 1024; // 5 MiB
  public const int MaxPhotoCount = 5;
  public const int MaxIssueTagCount = 5;
  public const int MaxMissingChildCount = 200;
  // Muss zu UNDO_WINDOW_MS im Frontend passen.
  public const int UndoHours = 12;

  public static readonly HashSet<string> AllowedReturnStatuses = new(StringComparer.Ordinal)
  {
    "Im Lager",
    "Beschädigt",
    "Defekt",
    "Überprüfen",
    "Verbraucht",
    "Leer",
  };

  public static readonly HashSet<string> AllowedMaterialStatuses = new(StringComparer.Ordinal)
  {
    "Im Lager",
    "Außer Haus",
    "In Reparatur",
    "Überprüfen",
    "Beschädigt",
    "Defekt",
    "Verbraucht",
    "Leer",
  };

  // Diese Zustände bleiben bei einer Rückgabe ohne neuen Mangel bestehen.
  public static readonly HashSet<string> IssueMaterialStatuses = new(StringComparer.Ordinal)
  {
    "In Reparatur",
    "Überprüfen",
    "Beschädigt",
    "Defekt",
    "Verbraucht",
    "Leer",
  };

  public static readonly HashSet<string> AllowedRepairStatuses = new(StringComparer.Ordinal)
  {
    "open",
    "in_repair",
    "resolved",
  };

  public static readonly HashSet<string> AllowedIssueTags = new(StringComparer.Ordinal)
  {
    "riss_bruch",
    "teil_fehlt",
    "funktion_defekt",
    "verschmutzt",
    "leer",
  };

  public static readonly HashSet<string> AllowedPhotoMimeTypes = new(StringComparer.Ordinal)
  {
    "image/jpeg",
    "image/png",
    "image/webp",
  };

  public static string NormalizeQrCode(string? raw, string errorCode = "INVALID_QR_CODE")
  {
    if (string.IsNullOrWhiteSpace(raw))
      throw new AppException(400, errorCode, "Bitte gib einen gültigen QR-Code an.");

    var extracted = ExtractPayloadCode(raw.Trim());
    var normalized = extracted.Trim().ToUpperInvariant();
    if (normalized.Length == 0 || normalized.Length > MaxQrCodeLength || normalized.Any(char.IsControl))
      throw new AppException(400, errorCode, $"Der QR-Code muss zwischen 1 und {MaxQrCodeLength} Zeichen lang sein.");

    return normalized;
  }

  public static string? NormalizeOptionalQrCode(string? raw)
  {
    if (raw is null) return null;
    if (string.IsNullOrWhiteSpace(raw)) return null;
    return NormalizeQrCode(raw);
  }

  private static string ExtractPayloadCode(string trimmed)
  {
    if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
        (uri.Scheme.Equals("http", StringComparison.OrdinalIgnoreCase) ||
         uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase)))
    {
      var query = uri.Query;
      if (!string.IsNullOrEmpty(query))
      {
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
          var idx = pair.IndexOf('=');
          if (idx <= 0) continue;
          var key = Uri.UnescapeDataString(pair[..idx]);
          if (string.Equals(key, "code", StringComparison.OrdinalIgnoreCase))
          {
            var value = Uri.UnescapeDataString(pair[(idx + 1)..]);
            if (!string.IsNullOrWhiteSpace(value)) return value;
          }
        }
      }

      var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
      if (segments.Length > 0 && !string.Equals(segments[^1], "scanner", StringComparison.OrdinalIgnoreCase))
        return Uri.UnescapeDataString(segments[^1]);
    }

    return trimmed;
  }

  public static ulong ParseRequiredBigIntId(string? raw, string fieldName)
  {
    var parsed = ParseOptionalBigIntId(raw, fieldName);
    if (!parsed.HasValue)
      throw new AppException(400, "INVALID_ID", $"Ungültige {fieldName}.");
    return parsed.Value;
  }

  public static ulong? ParseOptionalBigIntId(string? raw, string fieldName)
  {
    if (raw is null) return null;
    var value = raw.Trim();
    if (value.Length == 0) return null;
    if (value.Length > 20 || value[0] == '0' || !value.All(char.IsAsciiDigit)
        || !ulong.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id == 0)
      throw new AppException(400, "INVALID_ID", $"Ungültige {fieldName}.");
    return id;
  }

  public static string ValidateReturnStatus(string? status)
  {
    var value = status?.Trim();
    if (string.IsNullOrEmpty(value) || !AllowedReturnStatuses.Contains(value))
      throw new AppException(400, "INVALID_RETURN_STATUS", "Ungültiger Rückgabestatus.");
    return value;
  }

  public static string ValidateMaterialStatus(string? status)
  {
    var value = status?.Trim();
    if (string.IsNullOrEmpty(value) || !AllowedMaterialStatuses.Contains(value))
      throw new AppException(400, "INVALID_MATERIAL_STATUS", "Ungültiger Materialstatus.");
    return value;
  }

  public static string ValidateRepairStatus(string? status)
  {
    var value = status?.Trim();
    if (string.IsNullOrEmpty(value) || !AllowedRepairStatuses.Contains(value))
      throw new AppException(400, "INVALID_REPAIR_STATUS", "Ungültiger Reparaturstatus.");
    return value;
  }

  public static List<string> ValidateIssueTags(List<string>? tags)
  {
    if (tags is null || tags.Count == 0) return [];
    if (tags.Count > MaxIssueTagCount)
      throw new AppException(400, "INVALID_ISSUE_TAGS", "Zu viele Problem-Tags ausgewählt.");

    var result = new List<string>(tags.Count);
    var seen = new HashSet<string>(StringComparer.Ordinal);
    foreach (var raw in tags)
    {
      var tag = raw?.Trim();
      if (string.IsNullOrEmpty(tag) || !AllowedIssueTags.Contains(tag))
        throw new AppException(400, "INVALID_ISSUE_TAGS", "Mindestens ein Problem-Tag ist ungültig.");
      if (seen.Add(tag)) result.Add(tag);
    }
    return result;
  }

  public static string ValidateNote(string? note, bool required = false, string fieldLabel = "Notiz")
  {
    var value = (note ?? string.Empty).Trim();
    if (required && value.Length == 0)
      throw new AppException(400, "INVALID_NOTE", $"Bitte gib eine {fieldLabel} an.");
    if (value.Length > MaxNoteLength || HasDisallowedMultilineControl(value))
      throw new AppException(400, "INVALID_NOTE", $"Die {fieldLabel} ist ungültig oder zu lang (max. {MaxNoteLength} Zeichen).");
    return value;
  }

  public static string ValidateTitle(string? title)
  {
    var value = (title ?? string.Empty).Trim();
    if (value.Length == 0 || value.Length > MaxTitleLength || value.Any(char.IsControl))
      throw new AppException(400, "INVALID_TITLE", $"Bitte gib einen gültigen Titel an (1–{MaxTitleLength} Zeichen).");
    return value;
  }

  public static string ValidateReason(string? reason)
  {
    var value = (reason ?? string.Empty).Trim();
    if (value.Length == 0 || value.Length > MaxReasonLength || value.Any(char.IsControl))
      throw new AppException(400, "INVALID_CORRECTION_REASON", $"Bitte gib einen Korrekturgrund an (1–{MaxReasonLength} Zeichen).");
    return value;
  }

  public static List<uint> ValidateMissingChildIds(List<uint>? ids)
  {
    if (ids is null || ids.Count == 0) return [];
    if (ids.Count > MaxMissingChildCount)
      throw new AppException(400, "INVALID_CHILD_IDS", "Zu viele fehlende Unterteile.");

    var result = new List<uint>(ids.Count);
    var seen = new HashSet<uint>();
    foreach (var id in ids)
    {
      if (id == 0)
        throw new AppException(400, "INVALID_CHILD_IDS", "Ungültige ID eines Unterteils.");
      if (seen.Add(id)) result.Add(id);
    }
    return result;
  }

  public static ValidatedDamagePhoto ValidatePhoto(DamagePhotoUploadRequest? photo)
  {
    if (photo is null)
      throw new AppException(400, "INVALID_PHOTO_DATA", "Die Fotodaten fehlen.");

    var contentType = photo.ContentType?.Trim().ToLowerInvariant();
    if (string.IsNullOrEmpty(contentType) || !AllowedPhotoMimeTypes.Contains(contentType))
      throw new AppException(400, "INVALID_PHOTO_TYPE", "Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.");

    var rawFileName = string.IsNullOrWhiteSpace(photo.FileName) ? "schadensfoto" : Path.GetFileName(photo.FileName.Trim());
    rawFileName = new string(rawFileName.Where(ch => !char.IsControl(ch)).ToArray()).Trim();
    if (rawFileName.Length == 0) rawFileName = "schadensfoto";
    if (rawFileName.Length > MaxFileNameLength) rawFileName = rawFileName[..MaxFileNameLength];

    var rawBase64 = photo.Base64Data?.Trim();
    if (string.IsNullOrEmpty(rawBase64))
      throw new AppException(400, "INVALID_PHOTO_DATA", "Die Fotodaten fehlen.");

    if (rawBase64.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
    {
      var commaIndex = rawBase64.IndexOf(',');
      if (commaIndex <= 5)
        throw new AppException(400, "INVALID_PHOTO_DATA", "Ungültiges Fotoformat.");
      var prefix = rawBase64[..commaIndex];
      var expectedPrefix = $"data:{contentType};base64";
      if (!prefix.Equals(expectedPrefix, StringComparison.OrdinalIgnoreCase))
        throw new AppException(400, "INVALID_PHOTO_TYPE", "Der Dateityp des Fotos stimmt nicht mit dem Inhalt überein.");
      rawBase64 = rawBase64[(commaIndex + 1)..];
    }

    // Reject obviously oversized base64 payloads before decoding.
    var maxBase64Chars = ((MaxPhotoBytes + 2) / 3) * 4;
    if (rawBase64.Length > maxBase64Chars)
      throw new AppException(413, "PHOTO_TOO_LARGE", "Das Foto darf maximal 5 MB groß sein.");

    byte[] bytes;
    try
    {
      bytes = Convert.FromBase64String(rawBase64);
    }
    catch (FormatException)
    {
      throw new AppException(400, "INVALID_PHOTO_DATA", "Die Fotodaten sind kein gültiges Base64.");
    }

    if (bytes.Length == 0)
      throw new AppException(400, "INVALID_PHOTO_DATA", "Das Foto ist leer.");
    if (bytes.Length > MaxPhotoBytes)
      throw new AppException(413, "PHOTO_TOO_LARGE", "Das Foto darf maximal 5 MB groß sein.");

    if (!MatchesMagicBytes(bytes, contentType))
      throw new AppException(400, "INVALID_PHOTO_TYPE", "Der Dateiinhalt entspricht nicht dem angegebenen Bildformat.");

    return new ValidatedDamagePhoto(rawFileName, contentType, bytes);
  }

  public static List<ValidatedDamagePhoto> ValidatePhotos(List<DamagePhotoUploadRequest>? photos, int existingCount = 0)
  {
    if (photos is null || photos.Count == 0) return [];
    if (existingCount + photos.Count > MaxPhotoCount)
      throw new AppException(400, "TOO_MANY_PHOTOS", $"Es sind maximal {MaxPhotoCount} Fotos pro Schadensmeldung erlaubt.");

    return photos.Select(ValidatePhoto).ToList();
  }

  private static bool MatchesMagicBytes(byte[] bytes, string contentType) => contentType switch
  {
    "image/jpeg" => bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF,
    "image/png" => bytes.Length >= 8
      && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
      && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A,
    "image/webp" => bytes.Length >= 12
      && bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' && bytes[3] == (byte)'F'
      && bytes[8] == (byte)'W' && bytes[9] == (byte)'E' && bytes[10] == (byte)'B' && bytes[11] == (byte)'P',
    _ => false,
  };

  private static bool HasDisallowedMultilineControl(string value) =>
    value.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t'));
}

public sealed record ValidatedDamagePhoto(string FileName, string ContentType, byte[] Content);

public sealed class AssignQrCodeRequest
{
  public string? QrCode { get; init; }
  public uint? Revision { get; init; }
}

public sealed class DamagePhotoUploadRequest
{
  public string? FileName { get; init; }
  public string? ContentType { get; init; }
  public string? Base64Data { get; init; }
}

public sealed class CreateMaterialReturnRequest
{
  public uint? MaterialId { get; init; }
  public uint? MaterialRevision { get; init; }
  public string? ActionId { get; init; }
  public string? Status { get; init; }
  public uint? ReturnedQuantity { get; init; }
  public List<string>? IssueTags { get; init; }
  public string? Note { get; init; }
  public List<uint>? MissingChildIds { get; init; }
  public DamagePhotoUploadRequest? Photo { get; init; }
  public string? DamageTitle { get; init; }
}

public sealed class UndoMaterialReturnRequest
{
  public uint? ExpectedRevision { get; init; }
}

public sealed class UndoDamageReportRequest
{
  public uint? ExpectedRevision { get; init; }
  // Zustand vor der Meldung, falls sie ihn geändert hat
  public string? PreviousMaterialStatus { get; init; }
}

public sealed class CorrectMaterialReturnRequest
{
  public uint? ExpectedRevision { get; init; }
  public string? Reason { get; init; }
  public string? Status { get; init; }
  public uint? ReturnedQuantity { get; init; }
  public List<string>? IssueTags { get; init; }
  public string? Note { get; init; }
}

public sealed class CreateDamageReportRequest
{
  public uint? MaterialId { get; init; }
  public string? ActionId { get; init; }
  public string? ReturnId { get; init; }
  public string? Title { get; init; }
  public string? Description { get; init; }
  public string? MaterialStatus { get; init; }
  public List<string>? IssueTags { get; init; }
  public List<DamagePhotoUploadRequest>? Photos { get; init; }
  public bool? UpdateMaterialStatus { get; init; }
}

public sealed class UpdateDamageReportRequest
{
  public uint? Revision { get; init; }
  public string? Title { get; init; }
  public string? Description { get; init; }
  public string? MaterialStatus { get; init; }
  public List<string>? IssueTags { get; init; }
  public List<DamagePhotoUploadRequest>? AddPhotos { get; init; }
  public List<string>? RemovePhotoIds { get; init; }
}

public sealed class UpdateDamageStatusRequest
{
  public uint? Revision { get; init; }
  public string? RepairStatus { get; init; }
  public string? ResolutionNote { get; init; }
  public bool? UpdateMaterialStatus { get; init; }
  public string? MaterialStatus { get; init; }
}

public sealed record ScannerMaterialDto(
  uint Id,
  string OrganizationId,
  uint? ParentId,
  string Name,
  string Category,
  string Location,
  uint Quantity,
  uint? TargetQuantity,
  string Status,
  string? InventoryNumber,
  string? QrCode,
  uint Revision,
  bool IsContainer,
  List<ScannerMaterialDto> Children
)
{
  // Nur beim Nachschlagen gefüllt: Aktionen, für die das Material noch zurück muss, und offene Mängel.
  public List<ScannerActionDto> Actions { get; init; } = [];
  public List<ScannerKnownDamageDto> KnownDamages { get; init; } = [];
}

// Total und Returned fehlen, wenn die Person keinen Zugang zur Aktion hat.
public sealed record ScannerActionDto(
  string Id,
  string Title,
  string Icon,
  string Color,
  int? Total,
  int? Returned
);

public sealed record ScannerKnownDamageDto(
  string Id,
  string MaterialStatus,
  List<string> IssueTags,
  string Description
);

public sealed record ScannerActionListDto(string OrganizationId, List<ScannerActionDto> Items);

public sealed record ScannerOpenItemDto(uint MaterialId, string Name, string Category, string Location);

public sealed record ScannerOpenItemListDto(string OrganizationId, string ActionId, List<ScannerOpenItemDto> Items);

public sealed record DamagePhotoDto(
  string Id,
  string DamageReportId,
  string FileName,
  string ContentType,
  uint SizeBytes,
  string CreatedAt
);

public sealed record DamagePhotoDownload(
  string FileName,
  string ContentType,
  byte[] Content
);

public sealed record MaterialReturnDto(
  string Id,
  string OrganizationId,
  uint MaterialId,
  string MaterialName,
  string? InventoryNumber,
  string? QrCode,
  string? ActionId,
  string PreviousStatus,
  uint PreviousQuantity,
  string Status,
  uint? ReturnedQuantity,
  List<string> IssueTags,
  string Note,
  List<string> MissingChildNames,
  string? DamageReportId,
  List<string> PhotoIds,
  string? ReturnedByUserId,
  string ReturnedByName,
  string ReturnedAt,
  uint Revision,
  string? CorrectedByReturnId,
  string? CorrectionReason,
  string? CorrectedAt
);

public sealed record MaterialReturnPageDto(
  string OrganizationId,
  List<MaterialReturnDto> Items,
  string? NextBeforeId
);

public sealed record CreateMaterialReturnResponse(
  MaterialReturnDto ReturnEntry,
  ScannerMaterialDto Material,
  DamageReportDto? DamageReport,
  ScannerActionDto? Action = null
);

public sealed record UndoMaterialReturnResponse(
  ScannerMaterialDto Material,
  ScannerActionDto? Action,
  string? ArchivedDamageReportId
);

public sealed record DamageReportDto(
  string Id,
  string OrganizationId,
  uint MaterialId,
  string MaterialName,
  string? InventoryNumber,
  string MaterialLocation,
  string MaterialCategory,
  uint MaterialQuantity,
  uint? MaterialTargetQuantity,
  string MaterialCurrentStatus,
  uint MaterialRevision,
  string? ReturnId,
  string? ActionId,
  string? ReportedByUserId,
  string ReportedByName,
  string? AssignedToUserId,
  string? AssignedToName,
  string Title,
  string Description,
  string MaterialStatus,
  List<string> IssueTags,
  string RepairStatus,
  string? ResolutionNote,
  string? ResolvedByUserId,
  string? ResolvedByName,
  string? ResolvedAt,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  List<DamagePhotoDto> Photos
);

public sealed record DamageReportPageDto(
  string OrganizationId,
  List<DamageReportDto> Items,
  string? NextBeforeId
);
