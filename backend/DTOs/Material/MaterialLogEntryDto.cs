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
  string UpdatedAt
);

public sealed record MaterialLogPageDto(
  string OrganizationId,
  uint MaterialId,
  IReadOnlyList<MaterialLogEntryDto> Entries,
  string? NextBeforeId
);

public sealed class MaterialLogCreateRequest
{
  public string? EntryType { get; init; }
  public string? Body { get; init; }
  public bool? IsPinned { get; init; }

  public MaterialLogCreateValues Validate()
  {
    var entryType = MaterialLogValidation.ValidateEntryType(EntryType ?? "note");
    var body = MaterialLogValidation.ValidateBody(Body);
    return new MaterialLogCreateValues(entryType, body, IsPinned ?? false);
  }
}

public sealed class MaterialLogUpdateRequest
{
  public string? EntryType { get; init; }
  public string? Body { get; init; }

  public MaterialLogUpdateValues Validate()
  {
    var entryType = EntryType is null ? null : MaterialLogValidation.ValidateEntryType(EntryType);
    var body = MaterialLogValidation.ValidateBody(Body);
    return new MaterialLogUpdateValues(entryType, body);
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

public sealed record MaterialLogCreateValues(string EntryType, string Body, bool IsPinned);
public sealed record MaterialLogUpdateValues(string? EntryType, string Body);
public sealed record MaterialLogFlagsValues(bool? IsPinned, bool? IsResolved);

internal static class MaterialLogValidation
{
  private static readonly HashSet<string> AllowedTypes = new(StringComparer.Ordinal)
  {
    "note", "info", "check", "issue"
  };

  internal static string ValidateEntryType(string? raw)
  {
    var value = raw?.Trim();
    if (string.IsNullOrEmpty(value) || !AllowedTypes.Contains(value))
      throw new AppException(400, "INVALID_MATERIAL_LOG_ENTRY",
        "Ungültiger Eintragstyp. Erlaubt sind: note, info, check, issue.");
    return value;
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
}
