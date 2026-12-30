using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  public async Task RevokeSessionAsync(string sessionId, DateTimeOffset expiresAt, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    // Abgelaufene Cookies sind ohnehin ungültig, ihre Einträge werden nicht mehr gebraucht.
    await using var cmd = new MySqlCommand("""
      DELETE FROM revoked_sessions WHERE expires_at < UTC_TIMESTAMP(6);
      INSERT INTO revoked_sessions (session_id, expires_at) VALUES (@id, @expires)
      ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at);
      """, c);
    cmd.Parameters.AddWithValue("@id", sessionId);
    cmd.Parameters.AddWithValue("@expires", expiresAt.UtcDateTime);
    await cmd.ExecuteNonQueryAsync(ct);
  }

  public async Task<bool> IsSessionRevokedAsync(string sessionId, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var cmd = new MySqlCommand(
      "SELECT 1 FROM revoked_sessions WHERE session_id = @id LIMIT 1;", c);
    cmd.Parameters.AddWithValue("@id", sessionId);
    return await cmd.ExecuteScalarAsync(ct) is not null;
  }
}
