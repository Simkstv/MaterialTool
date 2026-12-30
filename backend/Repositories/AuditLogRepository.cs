using System.Text.Json;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class AuditLogRepository(DatabaseService databaseService)
{
  public async Task WriteAuthEventAsync(
    string action,
    ulong? targetUserId,
    bool authenticatedActor,
    string? clientIp,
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
        (NULL, @actorId, @action, @targetType, @targetId, @details);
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

    command.Parameters.AddWithValue(
      "@details",
      clientIp is null
        ? DBNull.Value
        : (object)JsonSerializer.Serialize(new { clientIp })
    );

    await command.ExecuteNonQueryAsync(ct);
  }

  // Entfernt nur die IP, der Protokolleintrag selbst bleibt bestehen.
  public async Task<int> DeleteExpiredClientIpsAsync(
    int retentionDays,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await databaseService.OpenConnectionAsync(ct);

    await using var command = new MySqlCommand("""
      UPDATE audit_logs
      SET details = NULL
      WHERE organization_id IS NULL
        AND action IN ('Auth.login.failed', 'Auth.login.throttled')
        AND details IS NOT NULL
        AND created_at < CURRENT_TIMESTAMP(6) - INTERVAL @days DAY;
      """, connection);
    command.Parameters.AddWithValue("@days", retentionDays);

    return await command.ExecuteNonQueryAsync(ct);
  }
}
