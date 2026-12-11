
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class UserRepository
{
  private readonly DatabaseService _databaseService;

  public UserRepository(DatabaseService databaseService)
  {
    _databaseService = databaseService;
  }

  public async Task<long> CountAsync(
    CancellationToken cancellationToken = default
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(
        cancellationToken
      );

    const string sql = """
      SELECT COUNT(*)
      FROM users;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    var result = await command.ExecuteScalarAsync(
      cancellationToken
    );

    return Convert.ToInt64(result);
  }
}
