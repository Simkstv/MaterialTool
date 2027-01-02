using System.Net.Http.Json;
using System.Text.Json;
using Backend.Middleware;
using Backend.Models;
using Backend.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using MySqlConnector;

namespace OrganizationAccessSmoke;

// Das echte Backend gegen die Testdatenbank, dazu Testdaten und angemeldete Sitzungen.
internal sealed class TestApi : IAsyncDisposable
{
  // Meldung eines absichtlich ausgelösten Datenbankfehlers; nur er fehlt in der Ausgabe.
  public const string ExpectedError = "smoke: erwarteter Fehler";

  public const string Password = "Test-Passwort-2027!";
  // HTTPS, weil das Sitzungscookie außerhalb der Entwicklung „Secure“ ist.
  private static readonly Uri Origin = new("https://localhost");
  private static readonly string PasswordHash =
    new PasswordHasher<AuthUser>().HashPassword(new AuthUser(), Password);

  private readonly string connectionString;
  private readonly WebApplicationFactory<Program> factory;

  // Abweichende Einstellungen für einzelne Bereiche, etwa niedrige Anfragegrenzen.
  public TestApi(string connectionString, params (string Key, string Value)[] settings)
  {
    this.connectionString = connectionString;
    // Mvc.Testing sucht sein Manifest im Arbeitsverzeichnis.
    Directory.SetCurrentDirectory(AppContext.BaseDirectory);
    factory = new WebApplicationFactory<Program>().WithWebHostBuilder(host => Apply(host, settings)
      .UseEnvironment("Production")
      .UseSetting("ConnectionStrings:MaterialTool", connectionString)
      .UseSetting("Auth:AllowedOrigin", Origin.GetLeftPart(UriPartial.Authority))
      .UseSetting("Logging:LogLevel:Default", "Warning")
      // TestServer kennt keine Größengrenze je Anfrage und warnt sonst jedes Mal.
      .UseSetting("Logging:LogLevel:Microsoft.AspNetCore", "Error")
      // Keine Schlüssel ins Benutzerprofil schreiben.
      .ConfigureTestServices(services =>
      {
        services.AddDataProtection().UseEphemeralDataProtectionProvider();
        services.AddSingleton<ILogger<GlobalExceptionHandler>, ExpectedErrorFilter<GlobalExceptionHandler>>();
        services.AddSingleton<ILogger<ClientIpRetentionService>, ExpectedErrorFilter<ClientIpRetentionService>>();
      }));
  }

  private static IWebHostBuilder Apply(IWebHostBuilder host, (string Key, string Value)[] settings)
  {
    // Die Prüfungen stellen mehr Anfragen, als ein Mensch je Minute schafft.
    host.UseSetting("RateLimiting:RequestsPerMinute", "1000000");
    foreach (var (key, value) in settings) host.UseSetting(key, value);
    return host;
  }

  public IServiceProvider Services => factory.Services;

  public async Task<ulong> SeedUserAsync(string email, bool platformAdmin = false)
  {
    var id = await InsertAsync(
      "INSERT INTO users (firstname, lastname, email, password_hash) VALUES ('Test', 'Person', @email, @hash)",
      ("@email", email), ("@hash", PasswordHash));
    if (platformAdmin)
      await InsertAsync("""
        INSERT INTO user_platform_roles (user_id, role_id)
        SELECT @user, id FROM platform_roles WHERE role_key = 'PlatformAdmin' AND is_system = 1
        """, ("@user", id));
    return id;
  }

  // Ohne Inventarkürzel lässt sich kein Material anlegen.
  public async Task<ulong> SeedOrganizationAsync(string slug, string status = "active")
  {
    var organization = await InsertAsync(
      "INSERT INTO organizations (name, slug, status) VALUES (@slug, @slug, @status)",
      ("@slug", slug), ("@status", status));
    await InsertAsync("UPDATE organizations SET inventory_code = CONCAT('T', id) WHERE id = @org", ("@org", organization));
    return organization;
  }

  public async Task SeedMembershipAsync(ulong organization, ulong user, string status = "active", bool organizationAdmin = false)
  {
    await InsertAsync("INSERT INTO organization_members (organization_id, user_id, status) VALUES (@org, @user, @status)",
      ("@org", organization), ("@user", user), ("@status", status));
    if (!organizationAdmin) return;

    // Die Rolle gibt es je Organisation nur einmal, auch bei mehreren Administratoren.
    var role = await InsertAsync("""
      INSERT INTO roles (organization_id, role_key, name, is_system)
      VALUES (@org, 'OrganizationAdmin', 'Organisationsadministrator', 1)
      ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
      """, ("@org", organization));
    await InsertAsync("INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES (@org, @user, @role)",
      ("@org", organization), ("@user", user), ("@role", role));
  }

  // Größengrenzen je Anfrage kennt nur der echte Webserver, nicht der TestServer.
  // Muss vor der ersten Anfrage stehen.
  public HttpClient StartWebServer()
  {
    factory.UseKestrel(0);
    factory.StartServer();
    var address = factory.Services.GetRequiredService<IServer>().Features.GetRequiredFeature<IServerAddressesFeature>().Addresses.First();
    // Ohne Cookiespeicher: Das „Secure“-Cookie der Sitzung ginge über HTTP sonst nicht mit.
    return new HttpClient(new SocketsHttpHandler { UseCookies = false }) { BaseAddress = new Uri(address) };
  }

  public HttpClient CreateClient() =>
    factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = Origin, AllowAutoRedirect = false });

  // Admins bestätigen dabei auch den Sicherheitshinweis; ohne ihn bleibt die Verwaltung gesperrt.
  public async Task<ApiSession> SignInAsync(string email, bool confirmPassword = true, bool acknowledgeNotice = true)
  {
    var client = CreateClient();
    client.DefaultRequestHeaders.Add("Origin", Origin.GetLeftPart(UriPartial.Authority));
    var session = new ApiSession(client);

    Require(await session.PostAsync("/api/auth/login", new { email, password = Password }), "Anmeldung");
    if (confirmPassword)
      Require(await session.PostAsync("/api/auth/confirm-password", new { password = Password }), "Passwortbestätigung");
    if (acknowledgeNotice)
    {
      var notice = await session.GetAsync("/api/admin-notice");
      Require(notice, "Sicherheitshinweis");
      if (notice.Body.GetProperty("required").GetBoolean())
        Require(await session.PostAsync("/api/admin-notice/acknowledge",
          new { revision = notice.Body.GetProperty("revision").GetUInt32() }), "Bestätigung des Hinweises", 204);
    }
    return session;

    void Require(ApiResponse response, string step, int expected = 200)
    {
      if (response.Status != expected)
        throw new InvalidOperationException($"{step} für {email} fehlgeschlagen: {response.Status} {response.Body}");
    }
  }

  private async Task<ulong> InsertAsync(string sql, params (string Name, object Value)[] parameters)
  {
    await using var connection = new MySqlConnection(connectionString);
    await connection.OpenAsync();
    await using var command = new MySqlCommand(sql, connection);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    await command.ExecuteNonQueryAsync();
    return (ulong)command.LastInsertedId;
  }

  public ValueTask DisposeAsync() => factory.DisposeAsync();
}

internal sealed class ExpectedErrorFilter<T>(ILoggerFactory factory) : ILogger<T>
{
  private readonly ILogger inner = factory.CreateLogger(typeof(T).FullName!);

  public IDisposable? BeginScope<TState>(TState state) where TState : notnull => inner.BeginScope(state);
  public bool IsEnabled(LogLevel level) => inner.IsEnabled(level);

  public void Log<TState>(
    LogLevel level, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
  {
    if (exception is MySqlException { Message: TestApi.ExpectedError }) return;
    inner.Log(level, id, state, exception, formatter);
  }
}

// Eine Anmeldung mit eigenem Cookiespeicher.
internal sealed class ApiSession(HttpClient client)
{
  // Für Prüfungen der Kopfzeilen und des Rohinhalts.
  public HttpClient Client => client;

  public Task<ApiResponse> GetAsync(string path) => SendAsync(HttpMethod.Get, path);
  public Task<ApiResponse> PostAsync(string path, object body) => SendAsync(HttpMethod.Post, path, body);
  public Task<ApiResponse> DeleteAsync(string path) => SendAsync(HttpMethod.Delete, path);

  // Live-Verbindungen enden nicht von selbst; gelesen werden nur die Kopfzeilen.
  public async Task<int> StreamStatusAsync(string path)
  {
    using var stream = await OpenStreamAsync(path);
    return stream.Status;
  }

  public async Task<ApiStream> OpenStreamAsync(string path) =>
    new(await client.GetAsync(path, HttpCompletionOption.ResponseHeadersRead));

  public async Task<ApiResponse> SendAsync(HttpMethod method, string path, object? body = null)
  {
    using var request = new HttpRequestMessage(method, path);
    if (body is not null) request.Content = JsonContent.Create(body);
    using var response = await client.SendAsync(request);
    var text = await response.Content.ReadAsStringAsync();
    var isJson = response.Content.Headers.ContentType?.MediaType?.EndsWith("json", StringComparison.Ordinal) == true;
    return new((int)response.StatusCode, isJson ? JsonSerializer.Deserialize<JsonElement>(text) : default);
  }
}

internal sealed class ApiStream(HttpResponseMessage response) : IDisposable
{
  public int Status => (int)response.StatusCode;

  public async Task<bool> WaitForEndAsync(TimeSpan limit)
  {
    using var timeout = new CancellationTokenSource(limit);
    try
    {
      await using var content = await response.Content.ReadAsStreamAsync(timeout.Token);
      var buffer = new byte[1024];
      while (await content.ReadAsync(buffer, timeout.Token) > 0) { }
      return true;
    }
    catch (OperationCanceledException)
    {
      return false;
    }
  }

  public void Dispose() => response.Dispose();
}

internal sealed record ApiResponse(int Status, JsonElement Body)
{
  public string? ErrorCode => Text("errorCode");

  public string? Text(string property) =>
    Body.ValueKind == JsonValueKind.Object && Body.TryGetProperty(property, out var value) ? value.ToString() : null;
}
