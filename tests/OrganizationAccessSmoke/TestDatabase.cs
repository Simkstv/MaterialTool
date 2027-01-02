using System.Text;
using MySqlConnector;

namespace OrganizationAccessSmoke;

// Wegwerf-Datenbank je Testlauf: Basisschema und alle Migrationen in Dateinamen-Reihenfolge.
internal static class TestDatabase
{
  private const string Variable = "MATERIALTOOL_TEST_CONNECTION";
  private const string Prefix = "materialtool_test_";

  public static async Task<string> CreateAsync()
  {
    var builder = ServerConnection();
    var name = Prefix + Guid.NewGuid().ToString("N");
    await RunOnServerAsync($"CREATE DATABASE `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
    builder.Database = name;
    var connectionString = builder.ConnectionString;

    try
    {
      var sql = FindSqlDirectory();
      var files = Directory.GetFiles(Path.Combine(sql, "migrations"), "*.sql")
        .Order(StringComparer.Ordinal)
        .Prepend(Path.Combine(sql, "materialtool.sql"));
      foreach (var file in files) await ImportAsync(connectionString, file);
      return connectionString;
    }
    catch
    {
      await DropAsync(connectionString);
      throw;
    }
  }

  public static async Task DropAsync(string connectionString)
  {
    var name = new MySqlConnectionStringBuilder(connectionString).Database;
    if (!name.StartsWith(Prefix, StringComparison.Ordinal))
      throw new InvalidOperationException($"„{name}“ ist keine Testdatenbank und wird nicht gelöscht.");
    MySqlConnection.ClearAllPools();
    await RunOnServerAsync($"DROP DATABASE IF EXISTS `{name}`;");
  }

  // Jede Datei läuft auf einer eigenen Verbindung, damit Sitzungseinstellungen nicht nachwirken.
  public static async Task ImportAsync(string connectionString, string file)
  {
    var builder = new MySqlConnectionStringBuilder(connectionString) { Pooling = false, AllowUserVariables = true };
    await using var connection = new MySqlConnection(builder.ConnectionString);
    await connection.OpenAsync();
    foreach (var statement in SplitScript(await File.ReadAllTextAsync(file)))
    {
      try
      {
        await using var command = new MySqlCommand(statement, connection);
        await command.ExecuteNonQueryAsync();
      }
      catch (MySqlException exception)
      {
        throw new InvalidOperationException($"{Path.GetFileName(file)}: {exception.Message}", exception);
      }
    }
  }

  // TestApi wechselt später das Arbeitsverzeichnis, deshalb der Stand vom Start.
  private static readonly string StartDirectory = Directory.GetCurrentDirectory();

  // Mit --artifacts-path liegt der Build außerhalb des Repositorys, dann zählt das Startverzeichnis.
  public static string FindSqlDirectory()
  {
    foreach (var start in new[] { AppContext.BaseDirectory, StartDirectory })
    {
      for (var directory = new DirectoryInfo(start); directory is not null; directory = directory.Parent)
      {
        var sql = Path.Combine(directory.FullName, "backend", "sql");
        if (Directory.Exists(sql)) return sql;
      }
    }
    throw new InvalidOperationException("backend/sql wurde nicht gefunden.");
  }

  // DELIMITER versteht nur der Kommandozeilen-Client, nicht der Server.
  // Abschnitte mit „;“ gehen am Stück an den Server, andere Anweisung für Anweisung.
  private static IEnumerable<string> SplitScript(string script)
  {
    var delimiter = ";";
    var buffer = new StringBuilder();

    foreach (var line in script.ReplaceLineEndings("\n").Split('\n'))
    {
      if (line.StartsWith("DELIMITER ", StringComparison.OrdinalIgnoreCase))
      {
        if (HasSql(buffer)) yield return buffer.ToString();
        buffer.Clear();
        delimiter = line["DELIMITER ".Length..].Trim();
      }
      else if (delimiter != ";" && line.TrimEnd().EndsWith(delimiter, StringComparison.Ordinal))
      {
        buffer.AppendLine(line.TrimEnd()[..^delimiter.Length]);
        yield return buffer.ToString();
        buffer.Clear();
      }
      else
      {
        buffer.AppendLine(line);
      }
    }

    if (HasSql(buffer)) yield return buffer.ToString();
  }

  // Der Server lehnt Abschnitte ab, die nur aus Kommentaren bestehen.
  private static bool HasSql(StringBuilder buffer) =>
    buffer.ToString().Split('\n')
      .Any(line => line.Trim() is { Length: > 0 } text && !text.StartsWith("--", StringComparison.Ordinal));

  private static MySqlConnectionStringBuilder ServerConnection()
  {
    var value = Environment.GetEnvironmentVariable(Variable);
    if (string.IsNullOrWhiteSpace(value))
      throw new InvalidOperationException($"{Variable} ist nicht gesetzt.");
    var builder = new MySqlConnectionStringBuilder(value) { Database = "" };
    if (builder.Server is not ("localhost" or "127.0.0.1"))
      throw new InvalidOperationException($"{Variable} darf nur auf localhost oder 127.0.0.1 zeigen.");
    return builder;
  }

  private static async Task RunOnServerAsync(string sql)
  {
    await using var connection = new MySqlConnection(ServerConnection().ConnectionString);
    await connection.OpenAsync();
    await using var command = new MySqlCommand(sql, connection);
    await command.ExecuteNonQueryAsync();
  }
}
