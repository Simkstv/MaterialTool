using Backend.Data;

var builder = WebApplication.CreateBuilder(args);

// Database
builder.Services.AddSingleton<Database>();

// Controllers
builder.Services.AddControllers();

// OpenAPI
builder.Services.AddOpenApi();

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

// OpenAPI
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// Middleware
app.UseCors("Frontend");
app.UseAuthorization();

// Controllers
app.MapControllers();

// Start application
app.Run();