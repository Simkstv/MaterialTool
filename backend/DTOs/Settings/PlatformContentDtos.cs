using System.Text.Json.Serialization;

namespace Backend.DTOs.Settings;

public sealed record PublicProgramDataDto(string Name, string Description, string Version, string Developer);
public sealed record PublicLegalDocumentDto(string Key, string Body, DateTime? UpdatedAt);

public sealed record ProgramDataDto(
  string Name, string Description, string Version, string Developer, uint Revision, DateTime? UpdatedAt);
public sealed record LegalDocumentDto(string Key, string Body, uint Revision, DateTime? UpdatedAt);
public sealed record PlatformContentDto(ProgramDataDto ProgramData, IReadOnlyList<LegalDocumentDto> Documents);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateProgramDataRequest(
  string? Name, string? Description, string? Version, string? Developer, uint? ExpectedRevision);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateLegalDocumentRequest(string? Body, uint? ExpectedRevision);
