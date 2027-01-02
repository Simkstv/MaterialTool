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
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

// --------------------------------------------------
// Application Builder
// --------------------------------------------------

var builder = WebApplication.CreateBuilder(args);

// Ohne eigene Angabe genügen kleine Anfragen. Endpunkte mit Fotos, Dateien oder
// großen Formularen heben die Grenze mit [RequestSizeLimit] an.
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);

// --------------------------------------------------
// Database
// --------------------------------------------------

builder.Services.AddSingleton<Database>();
builder.Services.AddSingleton<DatabaseService>();

// --------------------------------------------------
// Repositories
// --------------------------------------------------

builder.Services.AddDataProtection();
builder.Services.AddScoped<UserRepository>();
builder.Services.AddScoped<TwoFactorRepository>();
builder.Services.AddScoped<UserActionTokenRepository>();
builder.Services.AddScoped<AccountRequestRepository>();
builder.Services.AddScoped<MaterialRepository>();
builder.Services.AddScoped<MaterialPresetRepository>();
builder.Services.AddScoped<MaterialLogRepository>();
builder.Services.AddScoped<MaterialGroupLogRepository>();
builder.Services.AddScoped<ActionRepository>();
builder.Services.AddScoped<ActionPlannerRepository>();
builder.Services.AddScoped<CookbookRepository>();
builder.Services.AddScoped<ScannerDamageRepository>();
builder.Services.AddScoped<AuditLogRepository>();
builder.Services.AddScoped<NewsRepository>();
builder.Services.AddScoped<OrganizationAccessRepository>();

// --------------------------------------------------
// Services
// --------------------------------------------------

builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<AccountTokenService>();
builder.Services.AddSingleton<TotpService>();
builder.Services.AddSingleton<TwoFactorPendingCookie>();
builder.Services.Configure<EmailOptions>(
  builder.Configuration.GetSection(EmailOptions.SectionName)
);
builder.Services.AddSingleton<IEmailSender>(sp =>
{
  var options = sp.GetRequiredService<IOptions<EmailOptions>>();
  var env = sp.GetRequiredService<IHostEnvironment>();
  if (options.Value.IsConfigured)
    return new SmtpEmailSender(options, sp.GetRequiredService<ILogger<SmtpEmailSender>>());
  return env.IsDevelopment()
    ? new DevelopmentEmailSender(sp.GetRequiredService<ILogger<DevelopmentEmailSender>>())
    : new UnconfiguredEmailSender(sp.GetRequiredService<ILogger<UnconfiguredEmailSender>>());
});
builder.Services.AddScoped<MaterialService>();
builder.Services.AddScoped<PermissionService>();
builder.Services.AddScoped<AuthAuditService>();
builder.Services.AddSingleton<LoginAttemptLimiter>();
builder.Services.AddHostedService<ClientIpRetentionService>();
builder.Services.AddSingleton<RealtimeEventBroker>();
builder.Services.AddScoped<UserService>();
builder.Services.AddScoped<OrganizationService>();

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

var allowedOrigins = new HashSet<string>(StringComparer.Ordinal)
{
  frontendOrigin
};

if (
  builder.Environment.IsDevelopment() &&
  Uri.TryCreate(frontendOrigin, UriKind.Absolute, out var parsedFrontendOrigin)
)
{
  var loopbackAliasHost = parsedFrontendOrigin.Host switch
  {
    "localhost" => "127.0.0.1",
    "127.0.0.1" => "localhost",
    _ => null
  };

  if (loopbackAliasHost is not null)
  {
    var aliasBuilder = new UriBuilder(parsedFrontendOrigin)
    {
      Host = loopbackAliasHost
    };
    allowedOrigins.Add(aliasBuilder.Uri.GetLeftPart(UriPartial.Authority));
  }
}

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

    // API-Anfragen erhalten Statuscodes statt Weiterleitungen.
    options.Events.OnRedirectToLogin = context =>
    {
      context.Response.StatusCode = StatusCodes.Status401Unauthorized;
      return Task.CompletedTask;
    };

    options.Events.OnRedirectToAccessDenied = context =>
    {
      context.Response.StatusCode = StatusCodes.Status403Forbidden;
      return Task.CompletedTask;
    };

    // Benutzerkonto und Session-Stamp überprüfen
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

      var stamp = context.Principal?
        .FindFirstValue(SessionStamp.ClaimName);

      var sessionId = context.Principal?
        .FindFirstValue(SessionStamp.SessionIdClaimName);

      if (
        user is null ||
        !user.IsActive ||
        !SessionStamp.MatchesSession(user, stamp) ||
        string.IsNullOrEmpty(sessionId) ||
        await users.IsSessionRevokedAsync(
          sessionId,
          context.HttpContext.RequestAborted
        )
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

builder.Services.AddAuthorization(options =>
{
  options.FallbackPolicy = new AuthorizationPolicyBuilder()
    .RequireAuthenticatedUser()
    .Build();
});

// --------------------------------------------------
// Rate Limiting
// --------------------------------------------------

// Client-IP aus X-Forwarded-For. Vertraut wird nur Proxys auf demselben Rechner
// (Standardwert: Loopback); die Kette wird von rechts nach links ausgewertet.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
  options.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
  options.ForwardLimit = null;
});

builder.Services.AddRateLimiter(options =>
{
  options.RejectionStatusCode =
    StatusCodes.Status429TooManyRequests;

  // Obergrenzen je Client, damit niemand den Login für alle blockiert.
  // Die Kontogrenze wird zusätzlich im AuthService geprüft.
  options.AddPolicy("login", context => PerClient(context, 30));
  options.AddPolicy("signup", context => PerClient(context, 10));

  // Gilt zusätzlich für jede Anfrage. Angemeldete zählen je Konto, damit sich
  // mehrere Personen hinter einem gemeinsamen Anschluss nicht gegenseitig sperren.
  var requestsPerMinute = builder.Configuration.GetValue("RateLimiting:RequestsPerMinute", 600);
  options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
    context.User.FindFirstValue(ClaimTypes.NameIdentifier) is { Length: > 0 } user
      ? PerMinute($"user:{user}", requestsPerMinute)
      : PerClient(context, requestsPerMinute, requestsPerMinute * 4));

  static RateLimitPartition<string> PerClient(HttpContext context, int permitLimit, int sharedLimit = 120)
  {
    var client = ClientAddress.Key(context.Connection.RemoteIpAddress);

    // Ohne übermittelte Client-IP teilen sich alle diese Grenze.
    return PerMinute(client, client == ClientAddress.Unknown ? sharedLimit : permitLimit);
  }

  static RateLimitPartition<string> PerMinute(string key, int permitLimit) =>
    RateLimitPartition.GetFixedWindowLimiter(
      key,
      _ => new FixedWindowRateLimiterOptions
      {
        PermitLimit = permitLimit,
        Window = TimeSpan.FromMinutes(1),
        QueueLimit = 0
      }
    );
});

// --------------------------------------------------
// Controllers
// --------------------------------------------------

builder.Services
  .AddControllers(options => options.Filters.Add<OrganizationAccessFilter>())
  // Meldungen des JSON-Lesers nennen sonst interne Klassennamen.
  .AddJsonOptions(options => options.AllowInputFormatterExceptionMessages = false);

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

    if (context.ProblemDetails.Status == StatusCodes.Status429TooManyRequests)
      context.ProblemDetails.Detail ??= "Zu viele Anfragen. Bitte warte kurz und versuche es erneut.";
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
      .WithOrigins(allowedOrigins.ToArray())
      .WithHeaders("Content-Type", "X-Client-Id")
      .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE");
  });
});

// --------------------------------------------------
// Build Application
// --------------------------------------------------

var app = builder.Build();

// --------------------------------------------------
// Error Handling Middleware
// --------------------------------------------------

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseStatusCodePages();

// --------------------------------------------------
// OpenAPI
// --------------------------------------------------

if (app.Environment.IsDevelopment())
{
  app.MapOpenApi().AllowAnonymous();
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

    if (!allowedOrigins.Contains(origin))
    {
      context.Response.StatusCode =
        StatusCodes.Status403Forbidden;

      return;
    }
  }

  await next(context);
});

// --------------------------------------------------
// Authentication, Rate Limiting and Authorization Middleware
// --------------------------------------------------

// Die Anfragegrenze zählt Angemeldete je Konto und braucht deshalb die Anmeldung.
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

// --------------------------------------------------
// Controllers
// --------------------------------------------------

app.MapControllers();

// --------------------------------------------------
// Start Application
// --------------------------------------------------

app.Run();
