using System.Security.Claims;
using Backend.DTOs.User;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
[Route("api/platform/users")]
[RequirePasswordConfirmation]
public sealed class UserController(UserService users):ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> GetAll([FromQuery]string? search,[FromQuery]bool? isActive,[FromQuery]ulong? afterId,[FromQuery]int pageSize=50,CancellationToken ct=default)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetAllAsync(a,null,search,isActive,afterId,pageSize,ct)); }
  [HttpGet("{id}")]
  public async Task<IActionResult> GetById(ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetByIdAsync(a,null,id,ct)); }
  [HttpPost]
  public async Task<IActionResult> Create(CreateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();var result=await users.CreateAsync(a,null,request,ct);return CreatedAtAction(nameof(GetById),new{id=result.Id},result); }
  [HttpPut("{id}")]
  public async Task<IActionResult> Update(ulong id,UpdateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.UpdateAsync(a,null,id,request,ct)); }
  [HttpPatch("{id}/status")]
  public async Task<IActionResult> SetStatus(ulong id,SetUserStatusRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.SetStatusAsync(a,id,request,ct)); }
  [HttpPatch("{id}/platform-admin")]
  public async Task<IActionResult> SetPlatformAdmin(ulong id,SetAdminRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.SetPlatformAdminAsync(a,id,request,ct)); }
  [HttpPost("{id}/organizations/{organizationId}")]
  public async Task<IActionResult> AddExistingMember(ulong id,ulong organizationId,SetAdminRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.AddExistingMemberAsync(a,organizationId,id,request,ct)); }
  [HttpDelete("{id}")]
  public async Task<IActionResult> Delete(ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();await users.DeleteAsync(a,id,ct);return NoContent(); }
  private bool Actor(out ulong id)=>ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier),out id)&&id!=0;
}
