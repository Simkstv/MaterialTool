using MySqlConnector;

namespace Backend.Data;

public sealed class Database
{
  private readonly string _connectionString;

  public Database(IConfiguration configuration)
  {
    _connectionString = configuration
      .GetConnectionString("MaterialTool")
      ?? throw new InvalidOperationException(
        "Datenbankverbindung wurde nicht konfiguriert."
      );
  }

  public MySqlConnection CreateConnection()
  {
    return new MySqlConnection(_connectionString);
  }
}