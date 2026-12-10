using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Route("api/health")]
public class HealthController : ControllerBase
{
  [HttpGet]
  public IActionResult Get()
  {
    return Ok(new
    {
      status = "online",
      application = "VatiPlani",
      version = "1.0.0",
      timestamp = DateTime.UtcNow
    });
  }
}