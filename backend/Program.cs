
using System.Diagnostics;
using Backend.Data;
using Backend.Middleware;
using Backend.Services;

var builder = WebApplication.CreateBuilder(args);

// Database
builder.Services.AddSingleton<Database>();
builder.Services.AddSingleton<DatabaseService>();

// Controllers
builder.Services.AddControllers();

// OpenAPI
builder.Services.AddOpenApi();

// Error Handling
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddProblemDetails(options =>
{
  options.CustomizeProblemDetails = context =>
  {
    context.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
  };
});

builder.Services.AddScoped<UserRepository>();
builder.Services.AddScoped<AuthService>();

builder.Services.AddScoped<
    IPasswordHasher<AuthUser>,
    PasswordHasher<AuthUser>
>();

// CORS
builder.Services.AddCors(options =>
{
  options.AddPolicy("Frontend", policy =>
  {
    policy.WithOrigins("http://localhost:3000")
      .AllowAnyHeader()
      .AllowAnyMethod();
  });
});

// Build application
var app = builder.Build();

// Global Error Handling
app.UseExceptionHandler();
app.UseStatusCodePages();

// OpenAPI
if (app.Environment.IsDevelopment())
{
  app.MapOpenApi();
}

// Middleware
app.UseCors("Frontend");
app.UseAuthentication();
app.UseAuthorization();

// Controllers
app.MapControllers();

// Start application
app.Run();