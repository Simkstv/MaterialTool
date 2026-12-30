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
public sealed class PlatformContentController(UserRepository users) : ControllerBase
{
  [HttpGet("api/platform/content")]
  public async Task<IActionResult> Get(CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.GetPlatformContentAsync(id, ct));
  }

  [HttpPut("api/platform/content/program-data")]
  [RequestSizeLimit(8192)]
  public async Task<IActionResult> UpdateProgramData([FromBody] UpdateProgramDataRequest request, CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.UpdateProgramDataAsync(id, request, ct));
  }

  [HttpPut("api/platform/content/legal/{key}")]
  [RequestSizeLimit(524288)]
  public async Task<IActionResult> UpdateLegalDocument(
    string key, [FromBody] UpdateLegalDocumentRequest request, CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.UpdateLegalDocumentAsync(id, key, request, ct));
  }

  [HttpGet("api/public/program-data")]
  [AllowAnonymous]
  public async Task<IActionResult> PublicProgramData(CancellationToken ct) =>
    Ok(await users.GetPublicProgramDataAsync(ct));

  [HttpGet("api/public/legal/{key}")]
  [AllowAnonymous]
  public async Task<IActionResult> PublicLegalDocument(string key, CancellationToken ct) =>
    Ok(await users.GetPublicLegalDocumentAsync(key, ct));

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
