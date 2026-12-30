using System.Security.Claims;
using Backend.DTOs.Settings;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequirePasswordConfirmation]
public sealed class PlatformSettingsController(UserRepository users) : ControllerBase
{
  [HttpGet("api/platform/settings")]
  public async Task<IActionResult> Get(CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.GetPlatformSettingsAsync(id, ct));
  }

  [HttpPut("api/platform/settings")]
  [RequestSizeLimit(8192)]
  public async Task<IActionResult> Update([FromBody] UpdatePlatformSettingsRequest request, CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.UpdatePlatformSettingsAsync(id, request, ct));
  }

  [HttpGet("api/auth/registration-settings")]
  [AllowAnonymous]
  public async Task<IActionResult> Registration(CancellationToken ct) =>
    Ok(await users.GetPublicRegistrationSettingsAsync(ct));

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
