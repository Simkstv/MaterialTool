
using Backend.Data;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Services;

public sealed class DatabaseService
{
  private readonly Database _database;

  public DatabaseService(Database database)
  {
    _database = database;
  }

  // Datenbankverbindung öffnen
  public async Task<MySqlConnection> OpenConnectionAsync(
    CancellationToken cancellationToken = default
  )
  {
    var connection = _database.CreateConnection();

    try
    {
      await connection.OpenAsync(cancellationToken);

      return connection;
    }
    catch (MySqlException exception)
    {
      await connection.DisposeAsync();

      throw new AppException(
        StatusCodes.Status503ServiceUnavailable,
        "DATABASE_UNAVAILABLE",
        "Die Datenbank ist derzeit nicht verfügbar.",
        exception
      );
    }
    catch
    {
      await connection.DisposeAsync();
      throw;
    }
  }

  // Datenbankverbindung überprüfen
  public async Task<string> CheckConnectionAsync(
    CancellationToken cancellationToken = default
  )
  {
    await using var connection = await OpenConnectionAsync(cancellationToken);

    return connection.Database;
  }
}
