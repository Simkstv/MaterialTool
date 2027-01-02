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

  [HttpGet("api/platform/content/branding")]
  public async Task<IActionResult> GetBranding(CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.GetPlatformBrandingAsync(id, ct));
  }

  [HttpPut("api/platform/content/branding")]
  [RequestSizeLimit(2097152)]
  public async Task<IActionResult> UpdateBranding([FromBody] UpdatePlatformBrandingRequest request, CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    return Ok(await users.UpdatePlatformBrandingAsync(id, request, ct));
  }

  [HttpPost("api/platform/content/branding/preview")]
  [RequestSizeLimit(1048576)]
  public async Task<IActionResult> PreviewBranding([FromBody] BrandingPreviewRequest request, CancellationToken ct)
  {
    if (!Actor(out var id)) return Unauthorized();
    if (string.IsNullOrWhiteSpace(request.Svg)) return BadRequest();
    return Ok(new { svg = await users.PreviewPlatformBrandingAsync(id, request.Svg, ct) });
  }

  public sealed record BrandingPreviewRequest(string Svg);

  [HttpGet("api/public/branding")]
  [AllowAnonymous]
  public async Task<IActionResult> PublicBranding(CancellationToken ct) =>
    Ok(await users.GetPlatformBrandingAsync(null, ct));

  [HttpGet("api/public/branding/{kind}")]
  [AllowAnonymous]
  public async Task<IActionResult> PublicBrandingImage(string kind, CancellationToken ct)
  {
    var svg = await users.GetPlatformBrandingImageAsync(kind, ct);
    if (svg is null) return NotFound();
    Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    return File(System.Text.Encoding.UTF8.GetBytes(svg), "image/svg+xml");
  }

  private bool Actor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;
}
