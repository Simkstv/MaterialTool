using System.Security.Claims;
using Backend.DTOs.Audit;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequirePasswordConfirmation]
public sealed class AuditLogController(UserRepository users) : ControllerBase
{
  [HttpGet("api/organizations/{organizationId}/audit-log")]
  public Task<IActionResult> OrganizationList(ulong organizationId, [FromQuery] string? search,
    [FromQuery] string? action, [FromQuery] string? from, [FromQuery] string? to,
    [FromQuery] ulong? beforeId, [FromQuery] string? searchActions, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
    List(false, organizationId, new(search, action, from, to, beforeId, pageSize, searchActions), ct);

  [HttpGet("api/platform/audit-log")]
  public Task<IActionResult> PlatformList([FromQuery] ulong? organizationId, [FromQuery] string? search,
    [FromQuery] string? action, [FromQuery] string? from, [FromQuery] string? to,
    [FromQuery] ulong? beforeId, [FromQuery] string? searchActions, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
    List(true, organizationId, new(search, action, from, to, beforeId, pageSize, searchActions), ct);

  [HttpGet("api/organizations/{organizationId}/audit-log/filters")]
  public Task<IActionResult> OrganizationFilters(ulong organizationId, CancellationToken ct) =>
    Filters(false, organizationId, ct);

  [HttpGet("api/platform/audit-log/filters")]
  public Task<IActionResult> PlatformFilters([FromQuery] ulong? organizationId, CancellationToken ct) =>
    Filters(true, organizationId, ct);

  [HttpGet("api/organizations/{organizationId}/audit-log/{id}")]
  public Task<IActionResult> OrganizationDetail(ulong organizationId, ulong id, CancellationToken ct) =>
    Detail(false, organizationId, id, ct);

  [HttpGet("api/platform/audit-log/{id}")]
  public Task<IActionResult> PlatformDetail(ulong id, [FromQuery] ulong? organizationId, CancellationToken ct) =>
    Detail(true, organizationId, id, ct);

  private async Task<IActionResult> List(bool platform, ulong? org, AuditQuery query, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (org == 0 || (!platform && !org.HasValue)) return BadRequest();
    return Ok(await users.ListAuditEntriesAsync(actor, platform, org, query, ct));
  }

  private async Task<IActionResult> Filters(bool platform, ulong? org, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (org == 0 || (!platform && !org.HasValue)) return BadRequest();
    return Ok(await users.GetAuditFiltersAsync(actor, platform, org, ct));
  }

  private async Task<IActionResult> Detail(bool platform, ulong? org, ulong id, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (org == 0 || id == 0 || (!platform && !org.HasValue)) return BadRequest();
    return Ok(await users.GetAuditDetailAsync(actor, platform, org, id, ct));
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
