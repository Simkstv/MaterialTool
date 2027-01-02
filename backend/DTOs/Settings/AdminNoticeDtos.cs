using System.Text.Json.Serialization;

namespace Backend.DTOs.Settings;

// Body und Revision bleiben leer, wenn das Konto den Hinweis nicht braucht.
public sealed record AdminNoticeDto(bool Required, string Body, uint Revision);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record AcknowledgeAdminNoticeRequest(uint? Revision);
