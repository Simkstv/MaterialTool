using System.Text.Json.Serialization;

namespace Backend.DTOs.Settings;

public sealed record PlatformSettingsDto(bool SignupEnabled, bool OrganizationSignupEnabled, string SignupNotice, uint Revision, DateTime? UpdatedAt);
public sealed record PublicRegistrationSettingsDto(bool SignupEnabled, bool OrganizationSignupEnabled, string SignupNotice);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePlatformSettingsRequest(bool? SignupEnabled, bool? OrganizationSignupEnabled, string? SignupNotice, uint? ExpectedRevision);
