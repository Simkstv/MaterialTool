using System.Text.Json.Serialization;

namespace Backend.DTOs.Settings;

public sealed record PlatformBrandingDto(bool HasLoginLogo, bool HasFavicon, uint Revision, DateTime? UpdatedAt);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePlatformBrandingRequest(
  bool ChangeLogin, string? LoginSvg, bool ChangeFavicon, string? FaviconSvg, uint? ExpectedRevision);
