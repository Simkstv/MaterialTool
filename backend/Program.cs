using System.Diagnostics;
using System.Security.Claims;
using System.Threading.RateLimiting;

using Backend.Data;
using Backend.Middleware;
using Backend.Models;
using Backend.Repositories;
using Backend.Services;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;

// --------------------------------------------------
// Application Builder
// --------------------------------------------------

var builder = WebApplication.CreateBuilder(args);

// --------------------------------------------------
// Database
// --------------------------------------------------

builder.Services.AddSingleton<Database>();
builder.Services.AddSingleton<DatabaseService>();

// --------------------------------------------------
// Repositories
// --------------------------------------------------

builder.Services.AddScoped<UserRepository>();
builder.Services.AddScoped<MaterialRepository>();

// --------------------------------------------------
// Services
// --------------------------------------------------

builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<MaterialService>();

// --------------------------------------------------
// Password Hashing
// --------------------------------------------------

builder.Services.AddScoped<
  IPasswordHasher<AuthUser>,
  PasswordHasher<AuthUser>
>();

// --------------------------------------------------
// Frontend Configuration
// --------------------------------------------------

var frontendOrigin =
  builder.Configuration["Auth:AllowedOrigin"]
  ?? (builder.Environment.IsDevelopment()
    ? "http://localhost:3000"
    : null)
  ?? throw new InvalidOperationException(
    "Auth:AllowedOrigin muss konfiguriert werden."
  );

// --------------------------------------------------
// Cookie Authentication
// --------------------------------------------------

builder.Services
  .AddAuthentication(
    CookieAuthenticationDefaults.AuthenticationScheme
  )
  .AddCookie(options =>
  {
    options.Cookie.Name = "vatiplani.session";
    options.Cookie.HttpOnly = true;
    options.Cookie.Path = "/";
    options.Cookie.SameSite = SameSiteMode.Lax;

    options.Cookie.SecurePolicy =
      builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest
        : CookieSecurePolicy.Always;

    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;

    // Benutzerkonto überprüfen
    options.Events.OnValidatePrincipal = async context =>
    {
      var users = context.HttpContext.RequestServices
        .GetRequiredService<UserRepository>();

      var subject = context.Principal?
        .FindFirstValue(ClaimTypes.NameIdentifier);

      var user = ulong.TryParse(subject, out var id)
        ? await users.FindByIdAsync(
            id,
            context.HttpContext.RequestAborted
          )
        : null;

      if (
        user is null ||
        !user.IsActive ||
        user.PasswordHash is null
      )
      {
        context.RejectPrincipal();

        await context.HttpContext.SignOutAsync(
          CookieAuthenticationDefaults.AuthenticationScheme
        );
      }
    };
  });

// --------------------------------------------------
// Authorization
// --------------------------------------------------

builder.Services.AddAuthorization();

// --------------------------------------------------
// Rate Limiting
// --------------------------------------------------

builder.Services.AddRateLimiter(options =>
{
  options.RejectionStatusCode =
    StatusCodes.Status429TooManyRequests;

  options.AddFixedWindowLimiter("login", limiter =>
  {
    limiter.PermitLimit = 10;
    limiter.Window = TimeSpan.FromMinutes(1);
    limiter.QueueLimit = 0;

    limiter.QueueProcessingOrder =
      QueueProcessingOrder.OldestFirst;
  });
});

// --------------------------------------------------
// Controllers
// --------------------------------------------------

builder.Services.AddControllers();

// --------------------------------------------------
// OpenAPI
// --------------------------------------------------

builder.Services.AddOpenApi();

// --------------------------------------------------
// Global Error Handling
// --------------------------------------------------

builder.Services
  .AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddProblemDetails(options =>
{
  options.CustomizeProblemDetails = context =>
  {
    context.ProblemDetails.Extensions["traceId"] =
      Activity.Current?.Id
      ?? context.HttpContext.TraceIdentifier;
  };
});

// --------------------------------------------------
// CORS
// --------------------------------------------------

builder.Services.AddCors(options =>
{
  options.AddPolicy("Frontend", policy =>
  {
    policy
      .WithOrigins(frontendOrigin)
      .AllowAnyHeader()
      .AllowAnyMethod();
  });
});

// --------------------------------------------------
// Build Application
// --------------------------------------------------

var app = builder.Build();

// --------------------------------------------------
// Error Handling Middleware
// --------------------------------------------------

app.UseExceptionHandler();
app.UseStatusCodePages();

// --------------------------------------------------
// OpenAPI
// --------------------------------------------------

if (app.Environment.IsDevelopment())
{
  app.MapOpenApi();
}

// --------------------------------------------------
// Routing and CORS
// --------------------------------------------------

app.UseRouting();
app.UseCors("Frontend");

// --------------------------------------------------
// CSRF Protection
// --------------------------------------------------

app.Use(async (context, next) =>
{
  var method = context.Request.Method;

  if (
    context.Request.Path.StartsWithSegments("/api") &&
    !HttpMethods.IsGet(method) &&
    !HttpMethods.IsHead(method) &&
    !HttpMethods.IsOptions(method)
  )
  {
    var origin = context.Request.Headers["Origin"]
      .ToString();

    if (!string.Equals(
      origin,
      frontendOrigin,
      StringComparison.Ordinal
    ))
    {
      context.Response.StatusCode =
        StatusCodes.Status403Forbidden;

      return;
    }
  }

  await next(context);
});

// --------------------------------------------------
// Rate Limiting Middleware
// --------------------------------------------------

app.UseRateLimiter();

// --------------------------------------------------
// Authentication and Authorization Middleware
// --------------------------------------------------

app.UseAuthentication();
app.UseAuthorization();

// --------------------------------------------------
// Controllers
// --------------------------------------------------

app.MapControllers();

// --------------------------------------------------
// Start Application
// --------------------------------------------------

app.Run();
