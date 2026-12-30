using System.Data;
using System.Globalization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed record TwoFactorRecord(
  ulong UserId,
  string SecretProtected,
  bool IsEnabled,
  DateTime? EnabledAt,
  long? LastUsedStep
);

public sealed class TwoFactorRepository(DatabaseService databaseService)
{
  public async Task<(bool Enabled, int RecoveryCodesRemaining)> GetStatusAsync(
    ulong userId,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT
        COALESCE((
          SELECT tf.is_enabled
          FROM user_two_factor tf
          WHERE tf.user_id = @userId
          LIMIT 1
        ), FALSE) AS is_enabled,
        (
          SELECT COUNT(*)
          FROM user_recovery_codes rc
          WHERE rc.user_id = @userId
            AND rc.used_at IS NULL
        ) AS remaining_codes;
      """;

    await using var command = new MySqlCommand(sql, connection);
    command.Parameters.AddWithValue("@userId", userId);

    await using var reader = await command.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
    {
      return (false, 0);
    }

    return (
      reader.GetBoolean("is_enabled"),
      Convert.ToInt32(reader.GetValue("remaining_codes"), CultureInfo.InvariantCulture)
    );
  }

  public async Task<bool> IsEnabledAsync(ulong userId, CancellationToken ct = default)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT is_enabled
      FROM user_two_factor
      WHERE user_id = @userId
      LIMIT 1;
      """;

    await using var command = new MySqlCommand(sql, connection);
    command.Parameters.AddWithValue("@userId", userId);

    var result = await command.ExecuteScalarAsync(ct);
    return result is not null && result != DBNull.Value && Convert.ToBoolean(result, CultureInfo.InvariantCulture);
  }

  public async Task<TwoFactorRecord?> GetRecordAsync(ulong userId, CancellationToken ct = default)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT user_id, secret_protected, is_enabled, enabled_at, last_used_step
      FROM user_two_factor
      WHERE user_id = @userId
      LIMIT 1;
      """;

    await using var command = new MySqlCommand(sql, connection);
    command.Parameters.AddWithValue("@userId", userId);

    await using var reader = await command.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
    {
      return null;
    }

    var enabledAtOrdinal = reader.GetOrdinal("enabled_at");
    var lastUsedStepOrdinal = reader.GetOrdinal("last_used_step");

    return new TwoFactorRecord(
      reader.GetUInt64("user_id"),
      reader.GetString("secret_protected"),
      reader.GetBoolean("is_enabled"),
      reader.IsDBNull(enabledAtOrdinal) ? null : reader.GetDateTime(enabledAtOrdinal),
      reader.IsDBNull(lastUsedStepOrdinal) ? null : reader.GetInt64(lastUsedStepOrdinal)
    );
  }

  public async Task SavePendingSecretAsync(
    ulong userId,
    string secretProtected,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string lockSql = """
      SELECT is_enabled
      FROM user_two_factor
      WHERE user_id = @userId
      FOR UPDATE;
      """;

    await using (var lockCommand = new MySqlCommand(lockSql, connection, transaction))
    {
      lockCommand.Parameters.AddWithValue("@userId", userId);
      var existing = await lockCommand.ExecuteScalarAsync(ct);
      if (existing is not null && existing != DBNull.Value && Convert.ToBoolean(existing, CultureInfo.InvariantCulture))
      {
        throw new AppException(
          StatusCodes.Status409Conflict,
          "TWO_FACTOR_ALREADY_ENABLED",
          "Die Zwei-Faktor-Authentifizierung ist bereits aktiviert."
        );
      }
    }

    const string upsertSql = """
      INSERT INTO user_two_factor (user_id, secret_protected, is_enabled, enabled_at, last_used_step)
      VALUES (@userId, @secret, FALSE, NULL, NULL)
      ON DUPLICATE KEY UPDATE
        secret_protected = VALUES(secret_protected),
        is_enabled = FALSE,
        enabled_at = NULL,
        last_used_step = NULL;
      """;

    await using (var upsertCommand = new MySqlCommand(upsertSql, connection, transaction))
    {
      upsertCommand.Parameters.AddWithValue("@userId", userId);
      upsertCommand.Parameters.AddWithValue("@secret", secretProtected);
      await upsertCommand.ExecuteNonQueryAsync(ct);
    }

    await WriteAuditAsync(connection, transaction, userId, "Auth.2fa.setup.started", ct);
    await transaction.CommitAsync(ct);
  }

  public async Task<bool> EnableWithRecoveryCodesAsync(
    ulong userId,
    string expectedSecretProtected,
    long matchedStep,
    IReadOnlyCollection<string> recoveryCodeHashes,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string lockSql = """
      SELECT secret_protected, is_enabled
      FROM user_two_factor
      WHERE user_id = @userId
      FOR UPDATE;
      """;

    await using (var lockCommand = new MySqlCommand(lockSql, connection, transaction))
    {
      lockCommand.Parameters.AddWithValue("@userId", userId);
      await using var reader = await lockCommand.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
      {
        return false;
      }

      var isEnabled = reader.GetBoolean("is_enabled");
      var storedSecret = reader.GetString("secret_protected");
      if (isEnabled || !string.Equals(storedSecret, expectedSecretProtected, StringComparison.Ordinal))
      {
        return false;
      }
    }

    const string enableSql = """
      UPDATE user_two_factor
      SET is_enabled = TRUE,
          enabled_at = UTC_TIMESTAMP(6),
          last_used_step = @step
      WHERE user_id = @userId
        AND is_enabled = FALSE;
      """;

    await using (var enableCommand = new MySqlCommand(enableSql, connection, transaction))
    {
      enableCommand.Parameters.AddWithValue("@userId", userId);
      enableCommand.Parameters.AddWithValue("@step", matchedStep);
      if (await enableCommand.ExecuteNonQueryAsync(ct) != 1)
      {
        return false;
      }
    }

    await ReplaceRecoveryCodesAsync(connection, transaction, userId, recoveryCodeHashes, ct);
    await WriteAuditAsync(connection, transaction, userId, "Auth.2fa.enabled", ct);
    await transaction.CommitAsync(ct);
    return true;
  }

  public async Task<bool> ConsumeTotpStepAsync(
    ulong userId,
    long matchedStep,
    string auditAction = "Auth.2fa.verify.totp",
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string sql = """
      UPDATE user_two_factor
      SET last_used_step = @step
      WHERE user_id = @userId
        AND is_enabled = TRUE
        AND (last_used_step IS NULL OR last_used_step < @step);
      """;

    await using (var command = new MySqlCommand(sql, connection, transaction))
    {
      command.Parameters.AddWithValue("@userId", userId);
      command.Parameters.AddWithValue("@step", matchedStep);
      if (await command.ExecuteNonQueryAsync(ct) != 1)
      {
        return false;
      }
    }

    await WriteAuditAsync(connection, transaction, userId, auditAction, ct);
    await transaction.CommitAsync(ct);
    return true;
  }

  public async Task<bool> ConsumeRecoveryCodeAsync(
    ulong userId,
    string codeHash,
    string auditAction = "Auth.2fa.verify.recovery",
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string enabledSql = """
      SELECT is_enabled
      FROM user_two_factor
      WHERE user_id = @userId
      FOR UPDATE;
      """;

    await using (var enabledCommand = new MySqlCommand(enabledSql, connection, transaction))
    {
      enabledCommand.Parameters.AddWithValue("@userId", userId);
      var enabled = await enabledCommand.ExecuteScalarAsync(ct);
      if (enabled is null || enabled == DBNull.Value || !Convert.ToBoolean(enabled, CultureInfo.InvariantCulture))
      {
        return false;
      }
    }

    const string consumeSql = """
      UPDATE user_recovery_codes
      SET used_at = UTC_TIMESTAMP(6)
      WHERE user_id = @userId
        AND code_hash = @codeHash
        AND used_at IS NULL;
      """;

    await using (var consumeCommand = new MySqlCommand(consumeSql, connection, transaction))
    {
      consumeCommand.Parameters.AddWithValue("@userId", userId);
      consumeCommand.Parameters.AddWithValue("@codeHash", codeHash);
      if (await consumeCommand.ExecuteNonQueryAsync(ct) != 1)
      {
        return false;
      }
    }

    await WriteAuditAsync(connection, transaction, userId, auditAction, ct);
    await transaction.CommitAsync(ct);
    return true;
  }

  public async Task<bool> DisableAsync(
    ulong userId,
    long? consumedTotpStep,
    string? consumedRecoveryCodeHash,
    CancellationToken ct = default
  )
  {
    if (consumedTotpStep.HasValue == !string.IsNullOrEmpty(consumedRecoveryCodeHash))
    {
      throw new ArgumentException("Genau ein Verifizierungsfaktor (TOTP oder Recovery-Code) muss angegeben werden.");
    }

    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string lockSql = """
      SELECT is_enabled, last_used_step
      FROM user_two_factor
      WHERE user_id = @userId
      FOR UPDATE;
      """;

    await using (var lockCommand = new MySqlCommand(lockSql, connection, transaction))
    {
      lockCommand.Parameters.AddWithValue("@userId", userId);
      await using var reader = await lockCommand.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct) || !reader.GetBoolean("is_enabled"))
      {
        return false;
      }

      if (consumedTotpStep.HasValue)
      {
        var lastStepOrdinal = reader.GetOrdinal("last_used_step");
        var lastUsedStep = reader.IsDBNull(lastStepOrdinal) ? (long?)null : reader.GetInt64(lastStepOrdinal);
        if (lastUsedStep.HasValue && lastUsedStep.Value >= consumedTotpStep.Value)
        {
          return false;
        }
      }
    }

    if (!string.IsNullOrEmpty(consumedRecoveryCodeHash))
    {
      const string verifyRecoverySql = """
        SELECT id
        FROM user_recovery_codes
        WHERE user_id = @userId
          AND code_hash = @codeHash
          AND used_at IS NULL
        FOR UPDATE;
        """;

      await using var verifyRecoveryCommand = new MySqlCommand(verifyRecoverySql, connection, transaction);
      verifyRecoveryCommand.Parameters.AddWithValue("@userId", userId);
      verifyRecoveryCommand.Parameters.AddWithValue("@codeHash", consumedRecoveryCodeHash);
      var recoveryId = await verifyRecoveryCommand.ExecuteScalarAsync(ct);
      if (recoveryId is null || recoveryId == DBNull.Value)
      {
        return false;
      }
    }

    await DeleteRecoveryCodesAsync(connection, transaction, userId, ct);

    const string deleteSql = """
      DELETE FROM user_two_factor
      WHERE user_id = @userId;
      """;

    await using (var deleteCommand = new MySqlCommand(deleteSql, connection, transaction))
    {
      deleteCommand.Parameters.AddWithValue("@userId", userId);
      await deleteCommand.ExecuteNonQueryAsync(ct);
    }

    await WriteAuditAsync(connection, transaction, userId, "Auth.2fa.disabled", ct);
    await transaction.CommitAsync(ct);
    return true;
  }

  public async Task<bool> RegenerateRecoveryCodesAsync(
    ulong userId,
    long matchedStep,
    IReadOnlyCollection<string> recoveryCodeHashes,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    const string consumeStepSql = """
      UPDATE user_two_factor
      SET last_used_step = @step
      WHERE user_id = @userId
        AND is_enabled = TRUE
        AND (last_used_step IS NULL OR last_used_step < @step);
      """;

    await using (var consumeCommand = new MySqlCommand(consumeStepSql, connection, transaction))
    {
      consumeCommand.Parameters.AddWithValue("@userId", userId);
      consumeCommand.Parameters.AddWithValue("@step", matchedStep);
      if (await consumeCommand.ExecuteNonQueryAsync(ct) != 1)
      {
        return false;
      }
    }

    await ReplaceRecoveryCodesAsync(connection, transaction, userId, recoveryCodeHashes, ct);
    await WriteAuditAsync(connection, transaction, userId, "Auth.2fa.recovery_codes.regenerated", ct);
    await transaction.CommitAsync(ct);
    return true;
  }

  private static async Task ReplaceRecoveryCodesAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong userId,
    IReadOnlyCollection<string> recoveryCodeHashes,
    CancellationToken ct
  )
  {
    await DeleteRecoveryCodesAsync(connection, transaction, userId, ct);

    const string insertSql = """
      INSERT INTO user_recovery_codes (user_id, code_hash, used_at)
      VALUES (@userId, @codeHash, NULL);
      """;

    foreach (var hash in recoveryCodeHashes)
    {
      await using var insertCommand = new MySqlCommand(insertSql, connection, transaction);
      insertCommand.Parameters.AddWithValue("@userId", userId);
      insertCommand.Parameters.AddWithValue("@codeHash", hash);
      await insertCommand.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task DeleteRecoveryCodesAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong userId,
    CancellationToken ct
  )
  {
    const string deleteSql = """
      DELETE FROM user_recovery_codes
      WHERE user_id = @userId;
      """;

    await using var deleteCommand = new MySqlCommand(deleteSql, connection, transaction);
    deleteCommand.Parameters.AddWithValue("@userId", userId);
    await deleteCommand.ExecuteNonQueryAsync(ct);
  }

  private static async Task WriteAuditAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong userId,
    string action,
    CancellationToken ct
  )
  {
    const string sql = """
      INSERT INTO audit_logs
        (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES
        (NULL, @actorId, @action, 'user', @targetId, NULL);
      """;

    await using var command = new MySqlCommand(sql, connection, transaction);
    command.Parameters.AddWithValue("@actorId", userId);
    command.Parameters.AddWithValue("@action", action);
    command.Parameters.AddWithValue("@targetId", userId.ToString(CultureInfo.InvariantCulture));
    await command.ExecuteNonQueryAsync(ct);
  }
}
