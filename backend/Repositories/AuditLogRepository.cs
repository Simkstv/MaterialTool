using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class AuditLogRepository(DatabaseService databaseService)
{
  public async Task WriteAuthEventAsync(
    string action,
    ulong? targetUserId,
    bool authenticatedActor,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await databaseService.OpenConnectionAsync(ct);

    const string sql = """
      INSERT INTO audit_logs
        (organization_id, actor_user_id, action,
         target_type, target_id, details)
      VALUES
        (NULL, @actorId, @action, @targetType, @targetId, NULL);
      """;

    await using var command = new MySqlCommand(sql, connection);

    // Bei fehlgeschlagenem Login ist kein Akteur authentifiziert.
    command.Parameters.AddWithValue(
      "@actorId",
      authenticatedActor && targetUserId.HasValue
        ? (object)targetUserId.Value
        : DBNull.Value
    );

    command.Parameters.AddWithValue("@action", action);

    command.Parameters.AddWithValue(
      "@targetType",
      targetUserId.HasValue ? (object)"user" : DBNull.Value
    );

    command.Parameters.AddWithValue(
      "@targetId",
      targetUserId.HasValue
        ? (object)targetUserId.Value.ToString(
            System.Globalization.CultureInfo.InvariantCulture
          )
        : DBNull.Value
    );

    await command.ExecuteNonQueryAsync(ct);
  }
}
