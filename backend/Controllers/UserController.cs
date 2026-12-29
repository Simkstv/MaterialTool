using System.Security.Claims;

using Backend.DTOs.User;
using Backend.Services;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[Route("api/platform/users")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class UserController(UserService users) : ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> GetAll(
    [FromQuery] string? search,
    [FromQuery] bool? isActive,
    [FromQuery] ulong? afterId,
    [FromQuery] int pageSize = 50,
    CancellationToken ct = default
  )
  {
    if (!TryGetActorId(out var actorId)) return Unauthorized();

    return Ok(await users.GetAllAsync(
      actorId, search, isActive, afterId, pageSize, ct
    ));
  }

  [HttpGet("{id}")]
  public async Task<IActionResult> GetById(ulong id, CancellationToken ct)
  {
    if (!TryGetActorId(out var actorId)) return Unauthorized();
    return Ok(await users.GetByIdAsync(actorId, id, ct));
  }

  [HttpPost]
  public async Task<IActionResult> Create(
    [FromBody] CreateUserRequest request,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId)) return Unauthorized();

    var result = await users.CreateAsync(actorId, request, ct);
    return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
  }

  [HttpPut("{id}")]
  public async Task<IActionResult> Update(
    ulong id,
    [FromBody] UpdateUserRequest request,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId)) return Unauthorized();
    return Ok(await users.UpdateAsync(actorId, id, request, ct));
  }

  [HttpPatch("{id}/status")]
  public async Task<IActionResult> SetStatus(
    ulong id,
    [FromBody] SetUserStatusRequest request,
    CancellationToken ct
  )
  {
    if (!TryGetActorId(out var actorId)) return Unauthorized();
    return Ok(await users.SetStatusAsync(actorId, id, request, ct));
  }

  private bool TryGetActorId(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id)
    && id != 0;
}
