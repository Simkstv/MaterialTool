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
public sealed class OrganizationUserController(UserService users):ControllerBase
{
  [HttpGet]
  public async Task<IActionResult> GetAll(ulong organizationId,[FromQuery]string? search,[FromQuery]bool? isActive,[FromQuery]ulong? afterId,[FromQuery]int pageSize=50,CancellationToken ct=default)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetAllAsync(a,organizationId,search,isActive,afterId,pageSize,ct)); }
  [HttpGet("{id}")]
  public async Task<IActionResult> GetById(ulong organizationId,ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetByIdAsync(a,organizationId,id,ct)); }
  [HttpPost]
  public async Task<IActionResult> Create(ulong organizationId,CreateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();var result=await users.CreateAsync(a,organizationId,request,ct);return CreatedAtAction(nameof(GetById),new{organizationId,id=result.Id},result); }
  [HttpPut("{id}")]
  public async Task<IActionResult> Update(ulong organizationId,ulong id,UpdateUserRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.UpdateAsync(a,organizationId,id,request,ct)); }
  [HttpPatch("{id}/organization-admin")]
  public async Task<IActionResult> SetOrganizationAdmin(ulong organizationId,ulong id,SetAdminRequest request,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.SetOrganizationAdminAsync(a,organizationId,id,request,ct)); }
  [HttpDelete("{id}")]
  public async Task<IActionResult> Remove(ulong organizationId,ulong id,CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();await users.RemoveMemberAsync(a,organizationId,id,ct);return NoContent(); }
  [HttpGet("~/api/user-administration/organizations")]
  public async Task<IActionResult> GetOrganizations(CancellationToken ct)
  { if(!Actor(out var a))return Unauthorized();return Ok(await users.GetOrganizationsAsync(a,ct)); }
  private bool Actor(out ulong id)=>ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier),out id)&&id!=0;
}
