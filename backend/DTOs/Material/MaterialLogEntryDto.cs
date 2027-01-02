using System.Security.Cryptography;
using Backend.Exceptions;

namespace Backend.DTOs.Material;

public sealed record MaterialLogEntryDto(
  string Id,
  string OrganizationId,
  uint MaterialId,
  string? AuthorUserId,
  string AuthorName,
  string EntryType,
  string Body,
  bool IsPinned,
  bool IsResolved,
  string? ResolvedAt,
  uint Revision,
  string CreatedAt,
  string UpdatedAt,
  string? PhotoUrl = null,
  string? PhotoName = null,
  string? ActionId = null,
  string? MaterialStatus = null
);

public sealed record MaterialLogMutationResult(
  MaterialLogEntryDto Entry,
  bool MaterialStatusChanged,
  ulong? DamageReportId = null
);

public sealed record MaterialLogArchiveResult(
  bool MaterialStatusChanged,
  ulong? DamageReportId
);

public sealed record MaterialLogPageDto(
  string OrganizationId,
  uint MaterialId,
  IReadOnlyList<MaterialLogEntryDto> Entries,
  string? NextBeforeId
);

public sealed class MaterialLogPhotoUploadRequest
{
  public string? FileName { get; init; }
  public string? ContentType { get; init; }
  public string? Base64Data { get; init; }

  public ValidatedMaterialLogPhoto Validate() => MaterialLogValidation.ValidatePhoto(this);
}

public sealed record ValidatedMaterialLogPhoto(
  string FileName,
  string ContentType,
  uint ByteSize,
  string Sha256Hex,
  byte[] Content
);

public sealed record MaterialLogPhotoDownload(
  string FileName,
  string ContentType,
  byte[] Content
);

public sealed class MaterialLogCreateRequest
{
  public string? EntryType { get; init; }
  public string? Body { get; init; }
  public bool? IsPinned { get; init; }
  public string? MaterialStatus { get; init; }
  public MaterialLogPhotoUploadRequest? Photo { get; init; }

  public MaterialLogCreateValues Validate()
  {
    var entryType = MaterialLogValidation.ValidateEntryType(EntryType ?? "note");
    var body = MaterialLogValidation.ValidateBody(Body);
    var materialStatus = MaterialLogValidation.ValidateIssueStatus(MaterialStatus, entryType, defaultForIssue: true);
    var photo = Photo is null ? null : MaterialLogValidation.ValidatePhoto(Photo);
    return new MaterialLogCreateValues(entryType, body, IsPinned ?? false, photo, materialStatus);
  }
}

public sealed class MaterialLogUpdateRequest
{
  public string? EntryType { get; init; }
  public string? Body { get; init; }
  public string? MaterialStatus { get; init; }

  public MaterialLogUpdateValues Validate()
  {
    var entryType = EntryType is null ? null : MaterialLogValidation.ValidateEntryType(EntryType);
    var body = MaterialLogValidation.ValidateBody(Body);
    string? materialStatus = null;
    if (MaterialStatus is not null)
    {
      materialStatus = MaterialLogValidation.ValidateIssueStatus(
        MaterialStatus,
        entryType ?? "issue",
        defaultForIssue: false);
    }
    return new MaterialLogUpdateValues(entryType, body, materialStatus);
  }
}

public sealed class MaterialLogFlagsRequest
{
  public bool? IsPinned { get; init; }
  public bool? IsResolved { get; init; }

  public MaterialLogFlagsValues Validate()
  {
    if (IsPinned is null && IsResolved is null)
      throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
        "Mindestens eine Markierung (Angeheftet oder Erledigt) muss angegeben werden.");
    return new MaterialLogFlagsValues(IsPinned, IsResolved);
  }
}

public sealed record MaterialLogCreateValues(
  string EntryType,
  string Body,
  bool IsPinned,
  ValidatedMaterialLogPhoto? Photo = null,
  string? MaterialStatus = null
);
public sealed record MaterialLogUpdateValues(string? EntryType, string Body, string? MaterialStatus = null);
public sealed record MaterialLogFlagsValues(bool? IsPinned, bool? IsResolved);

internal static class MaterialLogValidation
{
  internal const int MaxPhotoBytes = 5 * 1024 * 1024; // 5 MiB (5242880)
  internal const int MaxFileNameLength = 255;

  private static readonly HashSet<string> AllowedTypes = new(StringComparer.Ordinal)
  {
    "note", "info", "check", "issue"
  };

  private static readonly HashSet<string> AllowedIssueStatuses = new(StringComparer.Ordinal)
  {
    "Beschädigt", "Defekt"
  };

  private static readonly HashSet<string> AllowedPhotoMimeTypes = new(StringComparer.Ordinal)
  {
    "image/jpeg", "image/png", "image/webp"
  };

  internal static string ValidateEntryType(string? raw)
  {
    var value = raw?.Trim();
    if (string.IsNullOrEmpty(value) || !AllowedTypes.Contains(value))
      throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
        "Ungültiger Eintragstyp. Erlaubt sind: note, info, check, issue.");
    return value;
  }

  internal static string? ValidateIssueStatus(string? raw, string entryType, bool defaultForIssue)
  {
    var trimmed = raw?.Trim();
    if (!string.Equals(entryType, "issue", StringComparison.Ordinal))
    {
      if (!string.IsNullOrEmpty(trimmed))
        throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
          "Ein Schadensstatus ist nur für Mangel-Einträge erlaubt.");
      return null;
    }

    if (string.IsNullOrEmpty(trimmed))
      return defaultForIssue ? "Beschädigt" : null;

    if (!AllowedIssueStatuses.Contains(trimmed))
      throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
        "Ungültiger Schadensstatus. Erlaubt sind: Beschädigt, Defekt.");

    return trimmed;
  }

  internal static string ValidateBody(string? raw)
  {
    var body = raw?.Trim();
    if (string.IsNullOrEmpty(body) || body.Length > 2000
      || body.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
      throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
        "Der Logbuchtext muss zwischen 1 und 2000 Zeichen lang sein.");
    return body;
  }

  internal static ValidatedMaterialLogPhoto ValidatePhoto(MaterialLogPhotoUploadRequest? photo)
  {
    if (photo is null)
      throw new AppException(400, "INVALID_PHOTO_DATA", "Die Fotodaten fehlen.");

    var rawFileName = string.IsNullOrWhiteSpace(photo.FileName) ? "logbuchfoto" : Path.GetFileName(photo.FileName.Trim());
    rawFileName = new string(rawFileName.Where(ch => !char.IsControl(ch)).ToArray()).Trim();
    if (rawFileName.Length == 0) rawFileName = "logbuchfoto";
    if (rawFileName.Length > MaxFileNameLength) rawFileName = rawFileName[..MaxFileNameLength];

    var contentType = photo.ContentType?.Trim().ToLowerInvariant();
    if (string.IsNullOrEmpty(contentType))
    {
      contentType = InferMimeTypeFromFileName(rawFileName);
    }

    if (string.IsNullOrEmpty(contentType) || !AllowedPhotoMimeTypes.Contains(contentType))
      throw new AppException(400, "INVALID_PHOTO_TYPE", "Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.");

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

    var sha256Hex = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    return new ValidatedMaterialLogPhoto(rawFileName, contentType, checked((uint)bytes.Length), sha256Hex, bytes);
  }

  private static string? InferMimeTypeFromFileName(string fileName)
  {
    var ext = Path.GetExtension(fileName).ToLowerInvariant();
    return ext switch
    {
      ".jpg" or ".jpeg" => "image/jpeg",
      ".png" => "image/png",
      ".webp" => "image/webp",
      _ => null,
    };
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

  internal static void RequireScope(ulong organizationId, uint materialId)
  {
    if (organizationId == 0 || materialId == 0)
      throw new AppException(400, "INVALID_MATERIAL_LOG_SCOPE",
        "Organisations-ID und Material-ID sind erforderlich.");
  }

  internal static void RequireEntryRevision(ulong entryId, uint revision)
  {
    if (entryId == 0 || revision == 0)
      throw new AppException(400, "INVALID_MATERIAL_LOG_REVISION",
        "Eintrags-ID und Version sind erforderlich.");
  }

  internal static void RequirePhotoScope(ulong organizationId, ulong photoId)
  {
    if (organizationId == 0 || photoId == 0)
      throw new AppException(400, "INVALID_PHOTO_SCOPE",
        "Organisations-ID und Foto-ID sind erforderlich.");
  }
}
