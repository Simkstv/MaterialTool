using System.Security.Claims;
using Backend.DTOs.MasterData;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/master-data/locations")]
[RequirePasswordConfirmation]
public sealed class MasterLocationController(UserRepository users) : ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> List(ulong organizationId, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return Ok(await users.ListMasterLocationsAsync(actor, organizationId, ct));
  }

  [HttpGet("suggestions")]
  [AllowWithoutPasswordConfirmation]
  public async Task<IActionResult> Suggestions(ulong organizationId, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return Ok(await users.ListMaterialLocationSuggestionsAsync(actor, organizationId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Create(ulong organizationId, MasterLocationCreateRequest request, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (organizationId == 0) return BadRequest();
    return StatusCode(201, await users.CreateMasterLocationAsync(actor, organizationId, request, ct));
  }

  [HttpPut("{id}")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> Update(ulong organizationId, ulong id, MasterLocationUpdateRequest request, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (organizationId == 0 || id == 0) return BadRequest();
    return Ok(await users.UpdateMasterLocationAsync(actor, organizationId, id, request, ct));
  }

  [HttpPut("{id}/state")]
  [RequestSizeLimit(4096)]
  public async Task<IActionResult> State(ulong organizationId, ulong id, MasterLocationStateRequest request, CancellationToken ct)
  {
    if (!Actor(out var actor)) return Unauthorized();
    if (organizationId == 0 || id == 0) return BadRequest();
    return Ok(await users.SetMasterLocationStateAsync(actor, organizationId, id, request, ct));
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
