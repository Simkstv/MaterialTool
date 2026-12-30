using System.Text.Json.Serialization;

namespace Backend.DTOs.MasterData;

public sealed record MasterLocationDto(string Id, string Name, uint Revision, bool Archived);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MasterLocationCreateRequest(string? Name);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MasterLocationUpdateRequest(string? Name, uint? Revision);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MasterLocationStateRequest(bool? Archived, uint? Revision);
