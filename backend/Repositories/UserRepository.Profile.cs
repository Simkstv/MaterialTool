using System.Data;
using System.Globalization;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task<bool> UpdateSelfAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong userId,
    string sql,
    string auditAction,
    CancellationToken ct,
    params (string Name, object? Value)[] parameters)
  {
    await using var cmd = Cmd(c, t, sql, parameters);
    var updated = await cmd.ExecuteNonQueryAsync(ct);
    if (updated != 1) return false;
    await Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (NULL, @actor, @action, 'user', @target);
      """, ct, ("@actor", userId), ("@action", auditAction),
      ("@target", userId.ToString(CultureInfo.InvariantCulture)));
    return true;
  }

  public async Task UpdateOwnProfileAsync(ulong userId, string firstName, string lastName, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    var ok = await UpdateSelfAsync(c, t, userId, """
      UPDATE users SET firstname = @first, lastname = @last
      WHERE id = @id AND is_active = 1 AND deleted_at IS NULL;
      """, "Auth.profile.update", ct,
      ("@id", userId), ("@first", firstName), ("@last", lastName));
    if (!ok) throw new AppException(404, "USER_NOT_FOUND", "Das Benutzerkonto ist nicht verfügbar.");
    await t.CommitAsync(ct);
  }

  public async Task UpdateOwnAvatarAsync(ulong userId, string avatarKey, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    var ok = await UpdateSelfAsync(c, t, userId, """
      UPDATE users SET avatar_key = @avatar
      WHERE id = @id AND is_active = 1 AND deleted_at IS NULL;
      """, "Auth.avatar.update", ct,
      ("@id", userId), ("@avatar", avatarKey));
    if (!ok) throw new AppException(404, "USER_NOT_FOUND", "Das Benutzerkonto ist nicht verfügbar.");
    await t.CommitAsync(ct);
  }

  public async Task ChangeOwnPasswordAsync(ulong userId, string newPasswordHash, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    var ok = await UpdateSelfAsync(c, t, userId, """
      UPDATE users SET password_hash = @hash, session_version = session_version + 1
      WHERE id = @id AND is_active = 1 AND deleted_at IS NULL AND password_hash IS NOT NULL;
      """, "Auth.password.change", ct,
      ("@id", userId), ("@hash", newPasswordHash));
    if (!ok) throw new AppException(404, "USER_NOT_FOUND", "Das Benutzerkonto ist nicht verfügbar.");
    await t.CommitAsync(ct);
  }
}
