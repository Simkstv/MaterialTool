// Ausführen: dotnet run --project tests/OrganizationAccessSmoke
// Braucht MATERIALTOOL_TEST_CONNECTION (Wegwerf-Server auf localhost, nie die Entwicklungsdatenbank).
using MySqlConnector;

namespace OrganizationAccessSmoke;

// Bewusst keine Top-Level-Anweisungen: „Program“ bleibt die Klasse des Backends.
// Weitere Bereiche kommen als eigene partial-Dateien oder Methoden dazu.
internal static partial class Smoke
{
  private static int failed;
  private static string connectionString = "";

  private static async Task<int> Main()
  {
    connectionString = await TestDatabase.CreateAsync();
    try
    {
      await CheckAuditProtectionAsync();
      await CheckGrantProtectionAsync();
      await CheckSchemaAsync();
      await CheckAccessGrantEndpointsAsync();
      await CheckAccessFilterAsync();
      await CheckAdminNoticeAsync();
      await CheckLastOrganizationAdminAsync();
      await CheckAccessHistoryAsync();
      await CheckAccessRetentionAsync();
      await CheckTemporaryAccessAsync();
      await CheckRecipeDeletionAsync();
      await CheckUploadsAsync();
      await CheckRequestSizesAsync();
      await CheckApiHardeningAsync();
      await CheckRequestLimitsAsync();
      await CheckRouteAuthorizationAsync();
    }
    catch (Exception exception)
    {
      failed++;
      Console.Error.WriteLine($"FEHLER Abbruch\n  {exception.Message}");
    }
    finally
    {
      await TestDatabase.DropAsync(connectionString);
    }

    Console.WriteLine(failed == 0 ? "OrganizationAccessSmoke: alle Prüfungen grün." : $"{failed} Prüfung(en) fehlgeschlagen.");
    return failed == 0 ? 0 : 1;
  }

  private static void Equal<T>(T expected, T actual, string name)
  {
    if (EqualityComparer<T>.Default.Equals(expected, actual)) return;
    failed++;
    Console.Error.WriteLine($"FEHLER {name}\n  erwartet: {expected}\n  erhalten: {actual}");
  }

  private static async Task<MySqlConnection> OpenAsync()
  {
    var connection = new MySqlConnection(connectionString);
    await connection.OpenAsync();
    return connection;
  }

  private static async Task<int> ExecuteAsync(string sql)
  {
    await using var connection = await OpenAsync();
    await using var command = new MySqlCommand(sql, connection);
    return await command.ExecuteNonQueryAsync();
  }

  private static async Task<string> ScalarAsync(string sql)
  {
    await using var connection = await OpenAsync();
    await using var command = new MySqlCommand(sql, connection);
    return Convert.ToString(await command.ExecuteScalarAsync(), System.Globalization.CultureInfo.InvariantCulture) ?? "";
  }

  private static async Task<ulong> InsertAsync(string sql) =>
    ulong.Parse(await ScalarAsync(sql + "; SELECT LAST_INSERT_ID();"));

  // Genau eine Zeile muss betroffen sein, sonst prüft der Fall nichts.
  private static async Task AllowedAsync(string sql, string name)
  {
    try { Equal(1, await ExecuteAsync(sql), name); }
    catch (MySqlException exception) { Equal("erlaubt", exception.Message, name); }
  }

  private static async Task RejectedAsync(string sql, string name, string sqlState = "45000")
  {
    try
    {
      var rows = await ExecuteAsync(sql);
      Equal($"SQLSTATE {sqlState}", $"ausgeführt ({rows} Zeilen)", name);
    }
    catch (MySqlException exception)
    {
      Equal($"SQLSTATE {sqlState}", $"SQLSTATE {exception.SqlState}", name);
    }
  }
}
