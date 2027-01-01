using System.Security.Claims;
using Backend.DTOs.User;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/users")]
[RequirePasswordConfirmation]
public sealed class OrganizationUserController(
  UserService users,
  RealtimeEventBroker realtimeBroker
):ControllerBase
{
  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private void PublishUserChanged(ulong organizationId, ulong actorId, string? userId = null) =>
    realtimeBroker.Publish(
      "user.changed",
      organizationId,
      entityId: userId,
      actorUserId: actorId,
      clientId: ReadClientId());
  [HttpGet]
  public async Task<IActionResult> GetAll(ulong organizationId,[FromQuery]string? search,[FromQuery]bool? isActive,[FromQuery]ulong? afterId,[FromQuery]int pageSize=50,CancellationToken ct=default)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetAllAsync(a,organizationId,search,isActive,afterId,pageSize,ct)); }
  [HttpGet("{id}")]
  public async Task<IActionResult> GetById(ulong organizationId,ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetByIdAsync(a,organizationId,id,ct)); }
  [HttpPost]
  public async Task<IActionResult> Create(ulong organizationId,CreateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();var result=await users.CreateAsync(a,organizationId,request,ct);PublishUserChanged(organizationId,a,result.Id);return CreatedAtAction(nameof(GetById),new{organizationId,id=result.Id},result); }
  [HttpPut("{id}")]
  public async Task<IActionResult> Update(ulong organizationId,ulong id,UpdateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();var result=await users.UpdateAsync(a,organizationId,id,request,ct);PublishUserChanged(organizationId,a,id.ToString());return Ok(result); }
  [HttpPut("{id}/roles")]
  [RequestSizeLimit(16_384)]
  public async Task<IActionResult> SetRoles(ulong organizationId,ulong id,SetMemberRolesRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();var result=await users.SetMemberRolesAsync(a,organizationId,id,request,ct);PublishUserChanged(organizationId,a,id.ToString());return Ok(result); }
  [HttpDelete("{id}")]
  public async Task<IActionResult> Remove(ulong organizationId,ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();await users.RemoveMemberAsync(a,organizationId,id,ct);PublishUserChanged(organizationId,a,id.ToString());return NoContent(); }
  [HttpGet("~/api/user-administration/organizations")]
  public async Task<IActionResult> GetOrganizations(CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetOrganizationsAsync(a,ct)); }
  private bool Actor(out ulong id)=>ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier),out id)&&id!=0;
}
