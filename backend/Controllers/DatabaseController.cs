
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Route("api/database")]
public sealed class DatabaseController : ControllerBase
{
  private readonly DatabaseService _databaseService;
  private readonly IWebHostEnvironment _environment;

  public DatabaseController(
    DatabaseService databaseService,
    IWebHostEnvironment environment
  )
  {
    _databaseService = databaseService;
    _environment = environment;
  }

  [HttpGet("status")]
  public async Task<IActionResult> GetStatus(
    CancellationToken cancellationToken
  )
  {
    if (!_environment.IsDevelopment())
    {
      return NotFound();
    }

    var databaseName =await _databaseService.CheckConnectionAsync(cancellationToken);

    return Ok(new
    {
      status = "connected",
      database = databaseName,
      timestamp = DateTime.UtcNow
    });
  }
}
