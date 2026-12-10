using Backend.Data;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Route("api/database")]
public class DatabaseController : ControllerBase
{
  private readonly Database _database;
  private readonly ILogger<DatabaseController> _logger;
  private readonly IWebHostEnvironment _environment;

  public DatabaseController(
      Database database,
      ILogger<DatabaseController> logger,
      IWebHostEnvironment environment)
  {
      _database = database;
      _logger = logger;
      _environment = environment;
  }

  [HttpGet("status")]
  public async Task<IActionResult> GetStatus()
  {
    if (!_environment.IsDevelopment())
    {
      return NotFound();
    }

    try
    {
      await using var connection = _database.CreateConnection();

      await connection.OpenAsync();

      return Ok(new
      {
        status = "connected",
        database = connection.Database,
        timestamp = DateTime.UtcNow
      });
    }
    catch (Exception ex)
    {
      _logger.LogError(ex, "Datenbankverbindung fehlgeschlagen.");

      return StatusCode(503, new
      {
        status = "disconnected",
        message = "Datenbankverbindung fehlgeschlagen."
      });
    }
  }
}