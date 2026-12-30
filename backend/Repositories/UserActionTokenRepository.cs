using System.Data;
using System.Globalization;
using Backend.Models;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public enum TokenConsumeStatus
{
  Success,
  InvalidOrExpired,
  EmailInUse
}

public sealed record TokenConsumeResult(
  TokenConsumeStatus Status,
  ulong? UserId = null,
  string? Email = null
);

public sealed class UserActionTokenRepository(DatabaseService databaseService)
{
  public const string PurposeEmailChange = "email_change";
  public const string PurposePasswordReset = "password_reset";

  public async Task CreateAsync(
    ulong userId,
    string purpose,
    string? targetEmail,
    string tokenHash,
    int ttlMinutes,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(
      IsolationLevel.ReadCommitted,
      ct
    );

    // Vorherige unbenutzte Tokens desselben Zwecks invalidieren.
    await using (var invalidateCmd = new MySqlCommand("""
      UPDATE user_action_tokens
      SET used_at = UTC_TIMESTAMP(6)
      WHERE user_id = @userId
        AND purpose = @purpose
        AND used_at IS NULL;
      """, connection, transaction))
    {
      invalidateCmd.Parameters.AddWithValue("@userId", userId);
      invalidateCmd.Parameters.AddWithValue("@purpose", purpose);
      await invalidateCmd.ExecuteNonQueryAsync(ct);
    }

    await using (var insertCmd = new MySqlCommand("""
      INSERT INTO user_action_tokens
        (user_id, purpose, target_email, token_hash, expires_at)
      VALUES
        (@userId, @purpose, @targetEmail, @tokenHash, DATE_ADD(UTC_TIMESTAMP(6), INTERVAL @ttlMinutes MINUTE));
      """, connection, transaction))
    {
      insertCmd.Parameters.AddWithValue("@userId", userId);
      insertCmd.Parameters.AddWithValue("@purpose", purpose);
      insertCmd.Parameters.AddWithValue(
        "@targetEmail",
        targetEmail is null ? DBNull.Value : (object)targetEmail
      );
      insertCmd.Parameters.AddWithValue("@tokenHash", tokenHash);
      insertCmd.Parameters.AddWithValue("@ttlMinutes", ttlMinutes);
      await insertCmd.ExecuteNonQueryAsync(ct);
    }

    await transaction.CommitAsync(ct);
  }

  public async Task<TokenConsumeResult> ConsumeEmailChangeAsync(
    string tokenHash,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(
      IsolationLevel.ReadCommitted,
      ct
    );

    ulong tokenId;
    ulong userId;
    string? targetEmail;

    await using (var selectTokenCmd = new MySqlCommand("""
      SELECT id, user_id, target_email
      FROM user_action_tokens
      WHERE token_hash = @tokenHash
        AND purpose = @purpose
        AND used_at IS NULL
        AND expires_at > UTC_TIMESTAMP(6)
      LIMIT 1
      FOR UPDATE;
      """, connection, transaction))
    {
      selectTokenCmd.Parameters.AddWithValue("@tokenHash", tokenHash);
      selectTokenCmd.Parameters.AddWithValue("@purpose", PurposeEmailChange);

      await using var reader = await selectTokenCmd.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
      {
        await reader.CloseAsync();
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
      }

      tokenId = reader.GetUInt64("id");
      userId = reader.GetUInt64("user_id");
      var emailOrdinal = reader.GetOrdinal("target_email");
      targetEmail = reader.IsDBNull(emailOrdinal) ? null : reader.GetString(emailOrdinal);
    }

    if (string.IsNullOrWhiteSpace(targetEmail))
    {
      await transaction.RollbackAsync(ct);
      return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
    }

    // Aktives Benutzerkonto sperren.
    await using (var lockUserCmd = new MySqlCommand("""
      SELECT id
      FROM users
      WHERE id = @userId
        AND is_active = 1
        AND deleted_at IS NULL
      LIMIT 1
      FOR UPDATE;
      """, connection, transaction))
    {
      lockUserCmd.Parameters.AddWithValue("@userId", userId);
      var exists = await lockUserCmd.ExecuteScalarAsync(ct);
      if (exists is null)
      {
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
      }
    }

    // Eindeutigkeit der Ziel-E-Mail prüfen.
    await using (var checkEmailCmd = new MySqlCommand("""
      SELECT id
      FROM users
      WHERE email = @targetEmail
        AND id <> @userId
      LIMIT 1;
      """, connection, transaction))
    {
      checkEmailCmd.Parameters.AddWithValue("@targetEmail", targetEmail);
      checkEmailCmd.Parameters.AddWithValue("@userId", userId);
      var conflict = await checkEmailCmd.ExecuteScalarAsync(ct);
      if (conflict is not null)
      {
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.EmailInUse);
      }
    }

    try
    {
      var consumed = await MarkTokenUsedAsync(connection, transaction, tokenId, ct);
      if (!consumed)
      {
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
      }

      await using (var updateUserCmd = new MySqlCommand("""
        UPDATE users
        SET email = @targetEmail,
            email_verified_at = UTC_TIMESTAMP(6),
            session_version = session_version + 1
        WHERE id = @userId
          AND is_active = 1
          AND deleted_at IS NULL;
        """, connection, transaction))
      {
        updateUserCmd.Parameters.AddWithValue("@targetEmail", targetEmail);
        updateUserCmd.Parameters.AddWithValue("@userId", userId);
        if (await updateUserCmd.ExecuteNonQueryAsync(ct) != 1)
        {
          await transaction.RollbackAsync(ct);
          return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
        }
      }

      await InvalidateRemainingTokensAsync(connection, transaction, userId, PurposeEmailChange, ct);
      await WriteAuditAsync(connection, transaction, userId, "Auth.email.change", ct);
      await transaction.CommitAsync(ct);
      return new TokenConsumeResult(TokenConsumeStatus.Success, userId, targetEmail);
    }
    catch (MySqlException ex) when (ex.Number == 1062)
    {
      await transaction.RollbackAsync(ct);
      return new TokenConsumeResult(TokenConsumeStatus.EmailInUse);
    }
  }

  public async Task<TokenConsumeResult> ConsumePasswordResetAsync(
    string tokenHash,
    Func<AuthUser, string> computePasswordHash,
    CancellationToken ct = default
  )
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(
      IsolationLevel.ReadCommitted,
      ct
    );

    ulong tokenId;
    ulong userId;

    await using (var selectTokenCmd = new MySqlCommand("""
      SELECT id, user_id
      FROM user_action_tokens
      WHERE token_hash = @tokenHash
        AND purpose = @purpose
        AND used_at IS NULL
        AND expires_at > UTC_TIMESTAMP(6)
      LIMIT 1
      FOR UPDATE;
      """, connection, transaction))
    {
      selectTokenCmd.Parameters.AddWithValue("@tokenHash", tokenHash);
      selectTokenCmd.Parameters.AddWithValue("@purpose", PurposePasswordReset);

      await using var reader = await selectTokenCmd.ExecuteReaderAsync(ct);
      if (!await reader.ReadAsync(ct))
      {
        await reader.CloseAsync();
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
      }

      tokenId = reader.GetUInt64("id");
      userId = reader.GetUInt64("user_id");
    }

    AuthUser? user = null;
    await using (var lockUserCmd = new MySqlCommand("""
      SELECT id, firstname, lastname, email, password_hash, avatar_key,
             is_active, email_verified_at, last_login_at, created_at, updated_at
      FROM users
      WHERE id = @userId
        AND is_active = 1
        AND deleted_at IS NULL
      LIMIT 1
      FOR UPDATE;
      """, connection, transaction))
    {
      lockUserCmd.Parameters.AddWithValue("@userId", userId);
      await using var reader = await lockUserCmd.ExecuteReaderAsync(ct);
      if (await reader.ReadAsync(ct))
      {
        user = new AuthUser
        {
          Id = reader.GetUInt64("id"),
          FirstName = reader.GetString("firstname"),
          LastName = reader.GetString("lastname"),
          Email = reader.GetString("email"),
          PasswordHash = reader.IsDBNull(reader.GetOrdinal("password_hash"))
            ? null
            : reader.GetString("password_hash"),
          AvatarKey = reader.IsDBNull(reader.GetOrdinal("avatar_key"))
            ? null
            : reader.GetString("avatar_key"),
          IsActive = reader.GetBoolean("is_active"),
          EmailVerifiedAt = reader.IsDBNull(reader.GetOrdinal("email_verified_at"))
            ? null
            : reader.GetDateTime("email_verified_at"),
          LastLoginAt = reader.IsDBNull(reader.GetOrdinal("last_login_at"))
            ? null
            : reader.GetDateTime("last_login_at"),
          CreatedAt = reader.GetDateTime("created_at"),
          UpdatedAt = reader.GetDateTime("updated_at")
        };
      }
    }

    if (user is null)
    {
      await transaction.RollbackAsync(ct);
      return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
    }

    var newPasswordHash = computePasswordHash(user);

    var consumed = await MarkTokenUsedAsync(connection, transaction, tokenId, ct);
    if (!consumed)
    {
      await transaction.RollbackAsync(ct);
      return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
    }

    await using (var updateUserCmd = new MySqlCommand("""
      UPDATE users
      SET password_hash = @passwordHash,
          session_version = session_version + 1
      WHERE id = @userId
        AND is_active = 1
        AND deleted_at IS NULL;
      """, connection, transaction))
    {
      updateUserCmd.Parameters.AddWithValue("@passwordHash", newPasswordHash);
      updateUserCmd.Parameters.AddWithValue("@userId", userId);
      if (await updateUserCmd.ExecuteNonQueryAsync(ct) != 1)
      {
        await transaction.RollbackAsync(ct);
        return new TokenConsumeResult(TokenConsumeStatus.InvalidOrExpired);
      }
    }

    await InvalidateRemainingTokensAsync(connection, transaction, userId, PurposePasswordReset, ct);
    await WriteAuditAsync(connection, transaction, userId, "Auth.password.reset", ct);
    await transaction.CommitAsync(ct);
    return new TokenConsumeResult(TokenConsumeStatus.Success, userId);
  }

  private static async Task<bool> MarkTokenUsedAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong tokenId,
    CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      UPDATE user_action_tokens
      SET used_at = UTC_TIMESTAMP(6)
      WHERE id = @tokenId
        AND used_at IS NULL;
      """, connection, transaction);
    cmd.Parameters.AddWithValue("@tokenId", tokenId);
    return await cmd.ExecuteNonQueryAsync(ct) == 1;
  }

  private static async Task InvalidateRemainingTokensAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong userId,
    string purpose,
    CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      UPDATE user_action_tokens
      SET used_at = UTC_TIMESTAMP(6)
      WHERE user_id = @userId
        AND purpose = @purpose
        AND used_at IS NULL;
      """, connection, transaction);
    cmd.Parameters.AddWithValue("@userId", userId);
    cmd.Parameters.AddWithValue("@purpose", purpose);
    await cmd.ExecuteNonQueryAsync(ct);
  }

  private static async Task WriteAuditAsync(
    MySqlConnection connection,
    MySqlTransaction transaction,
    ulong userId,
    string action,
    CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      INSERT INTO audit_logs
        (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES
        (NULL, @actorId, @action, 'user', @targetId, NULL);
      """, connection, transaction);
    cmd.Parameters.AddWithValue("@actorId", userId);
    cmd.Parameters.AddWithValue("@action", action);
    cmd.Parameters.AddWithValue("@targetId", userId.ToString(CultureInfo.InvariantCulture));
    await cmd.ExecuteNonQueryAsync(ct);
  }
}
