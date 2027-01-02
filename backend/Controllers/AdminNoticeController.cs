using System.Security.Claims;
using Backend.DTOs.Settings;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

// Bewusst ohne Passwortbestätigung und ohne Zugriffsfilter: Der Hinweis selbst gibt nichts frei.
[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/admin-notice")]
public sealed class AdminNoticeController(UserRepository users) : ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> Get(CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    return Ok(await users.GetAdminNoticeAsync(actor, ct));
  }

  [HttpPost("acknowledge")]
  [RequestSizeLimit(1024)]
  public async Task<IActionResult> Acknowledge([FromBody] AcknowledgeAdminNoticeRequest request, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    await users.AcknowledgeAdminNoticeAsync(actor, request.Revision, ct);
    return NoContent();
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
