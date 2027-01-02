using System.Security.Claims;
using Backend.DTOs.Action;
using Backend.DTOs.News;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

// Aufgaben und Neuigkeiten über alle Aktionen und Bereiche einer Organisation.
[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}")]
public sealed class OrganizationInboxController(
  ActionRepository actionRepository,
  NewsRepository newsRepository
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet("tasks")]
  public async Task<IActionResult> GetTasks(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    return Ok(await actionRepository.GetTaskOverviewAsync(userId, organizationId, ct: ct));
  }

  [HttpGet("news")]
  public async Task<IActionResult> GetNews(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    return Ok(await newsRepository.GetAsync(userId, organizationId, ct));
  }

  [HttpPost("news/seen")]
  public async Task<IActionResult> MarkNewsSeen(
    ulong organizationId, [FromQuery] DateTimeOffset? until, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    await newsRepository.MarkSeenAsync(userId, organizationId, until?.UtcDateTime, ct);
    return NoContent();
  }

  [HttpPost("news/dismiss")]
  public async Task<IActionResult> DismissNews(ulong organizationId, [FromBody] NewsDismissRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    await newsRepository.DismissAsync(userId, organizationId, request.Validate(), ct);
    return NoContent();
  }

  [HttpPost("news/restore")]
  public async Task<IActionResult> RestoreNews(ulong organizationId, [FromBody] NewsDismissRequest request, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    await newsRepository.RestoreAsync(userId, organizationId, request.Validate(), ct);
    return NoContent();
  }
}
