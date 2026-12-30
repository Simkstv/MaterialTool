using System.Text.Json.Serialization;

namespace Backend.DTOs.Settings;

public sealed record PlatformSettingsDto(bool SignupEnabled, string SignupNotice, uint Revision, DateTime? UpdatedAt);
public sealed record PublicRegistrationSettingsDto(bool SignupEnabled, string SignupNotice);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePlatformSettingsRequest(bool? SignupEnabled, string? SignupNotice, uint? ExpectedRevision);
