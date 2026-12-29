using System.Globalization;

using Backend.DTOs.User;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // Nur freigegebene Felder; Passwort-Hashes werden nicht ausgelesen.
  private const string ManagementColumns = """
    SELECT u.id, u.firstname, u.lastname, u.email, u.avatar_key,
           u.is_active, (u.password_hash IS NOT NULL AND u.password_hash <> '') AS has_password,
           EXISTS (SELECT 1 FROM user_platform_roles ur WHERE ur.user_id = u.id) AS has_platform_role,
           u.email_verified_at, u.last_login_at, u.created_at, u.updated_at
    FROM users u
    """;

  public async Task<List<UserManagementDto>> GetManagementPageAsync(
    string? search, bool? isActive, ulong? afterId, int limit,
    CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    const string filters = """

      WHERE (@afterId IS NULL OR u.id > @afterId)
        AND (@active IS NULL OR u.is_active = @active)
        AND (@search IS NULL OR LOCATE(@search, u.firstname) > 0
          OR LOCATE(@search, u.lastname) > 0
          OR LOCATE(@search, CONCAT(u.firstname, ' ', u.lastname)) > 0
          OR LOCATE(@search, u.email) > 0)
      ORDER BY u.id
      LIMIT @limit;
      """;
    await using var command = new MySqlCommand(ManagementColumns + filters, connection);
    command.Parameters.AddWithValue("@afterId", (object?)afterId ?? DBNull.Value);
    command.Parameters.AddWithValue("@active", (object?)isActive ?? DBNull.Value);
    command.Parameters.AddWithValue("@search", string.IsNullOrEmpty(search) ? DBNull.Value : (object)search);
    command.Parameters.AddWithValue("@limit", limit);

    var result = new List<UserManagementDto>();
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) result.Add(ReadManagementUser(reader));
    return result;
  }

  public async Task<UserManagementDto?> FindManagementUserAsync(
    ulong id, CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    return await ReadManagementUserAsync(connection, null, id, false, ct);
  }

  public async Task<UserManagementDto> CreateManagementUserAsync(
    ulong actorId, string firstName, string lastName, string email,
    string? passwordHash, CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(ct);
    const string sql = """
      INSERT INTO users (firstname, lastname, email, password_hash, is_active)
      VALUES (@firstName, @lastName, @email, @hash, TRUE);
      """;
    await using var command = new MySqlCommand(sql, connection, transaction);
    command.Parameters.AddWithValue("@firstName", firstName);
    command.Parameters.AddWithValue("@lastName", lastName);
    command.Parameters.AddWithValue("@email", email);
    command.Parameters.AddWithValue("@hash", (object?)passwordHash ?? DBNull.Value);
    await command.ExecuteNonQueryAsync(ct);
    var id = checked((ulong)command.LastInsertedId);

    await WriteManagementAuditAsync(connection, transaction, actorId, id, "Platform.users.create", ct);
    var result = await ReadManagementUserAsync(connection, transaction, id, false, ct)
      ?? throw ManagementUserNotFound();
    await transaction.CommitAsync(ct);
    return result;
  }

  public async Task<UserManagementDto> UpdateManagementUserAsync(
    ulong actorId, ulong id, string firstName, string lastName, string email,
    CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(ct);
    var current = await ReadManagementUserAsync(connection, transaction, id, true, ct)
      ?? throw ManagementUserNotFound();

    // Konservative Schutzregel: fremde Plattformkonten nicht verändern.
    if (current.HasPlatformRole && actorId != id)
      throw ProtectedPlatformAccount();

    if (current.FirstName == firstName && current.LastName == lastName && current.Email == email)
    {
      await transaction.CommitAsync(ct);
      return current;
    }

    const string sql = """
      UPDATE users
      SET email_verified_at = CASE WHEN @emailChanged THEN NULL ELSE email_verified_at END,
          firstname = @firstName, lastname = @lastName, email = @email
      WHERE id = @id;
      """;
    await using var command = new MySqlCommand(sql, connection, transaction);
    command.Parameters.AddWithValue("@id", id);
    command.Parameters.AddWithValue("@firstName", firstName);
    command.Parameters.AddWithValue("@lastName", lastName);
    command.Parameters.AddWithValue("@email", email);
    command.Parameters.AddWithValue("@emailChanged", !string.Equals(current.Email, email, StringComparison.Ordinal));
    await command.ExecuteNonQueryAsync(ct);

    await WriteManagementAuditAsync(connection, transaction, actorId, id, "Platform.users.edit", ct);
    var result = await ReadManagementUserAsync(connection, transaction, id, false, ct)
      ?? throw ManagementUserNotFound();
    await transaction.CommitAsync(ct);
    return result;
  }

  public async Task<UserManagementDto> SetManagementUserStatusAsync(
    ulong actorId, ulong id, bool active, CancellationToken ct = default
  )
  {
    await using var connection = await _databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(ct);
    var current = await ReadManagementUserAsync(connection, transaction, id, true, ct)
      ?? throw ManagementUserNotFound();

    if (current.HasPlatformRole && (!active || actorId != id))
      throw ProtectedPlatformAccount();
    if (!active && actorId == id)
      throw new AppException(409, "SELF_DEACTIVATION", "Du kannst dein eigenes Konto nicht deaktivieren.");

    if (current.IsActive == active)
    {
      await transaction.CommitAsync(ct);
      return current;
    }

    await using var command = new MySqlCommand(
      "UPDATE users SET is_active = @active WHERE id = @id;", connection, transaction
    );
    command.Parameters.AddWithValue("@id", id);
    command.Parameters.AddWithValue("@active", active);
    await command.ExecuteNonQueryAsync(ct);

    await WriteManagementAuditAsync(connection, transaction, actorId, id,
      active ? "Platform.users.unlock" : "Platform.users.lock", ct);
    var result = await ReadManagementUserAsync(connection, transaction, id, false, ct)
      ?? throw ManagementUserNotFound();
    await transaction.CommitAsync(ct);
    return result;
  }

  private static async Task<UserManagementDto?> ReadManagementUserAsync(
    MySqlConnection connection, MySqlTransaction? transaction,
    ulong id, bool forUpdate, CancellationToken ct
  )
  {
    var sql = ManagementColumns + " WHERE u.id = @id" + (forUpdate ? " FOR UPDATE;" : ";");
    await using var command = new MySqlCommand(sql, connection, transaction);
    command.Parameters.AddWithValue("@id", id);
    await using var reader = await command.ExecuteReaderAsync(ct);
    return await reader.ReadAsync(ct) ? ReadManagementUser(reader) : null;
  }

  private static UserManagementDto ReadManagementUser(MySqlDataReader reader) => new(
    reader.GetUInt64("id").ToString(CultureInfo.InvariantCulture),
    reader.GetString("firstname"),
    reader.GetString("lastname"),
    reader.GetString("email"),
    reader.IsDBNull(reader.GetOrdinal("avatar_key")) ? null : reader.GetString("avatar_key"),
    reader.GetBoolean("is_active"),
    reader.GetBoolean("has_password"),
    reader.GetBoolean("has_platform_role"),
    ReadNullableManagementDate(reader, "email_verified_at"),
    ReadNullableManagementDate(reader, "last_login_at"),
    DateTime.SpecifyKind(reader.GetDateTime("created_at"), DateTimeKind.Utc),
    DateTime.SpecifyKind(reader.GetDateTime("updated_at"), DateTimeKind.Utc)
  );

  private static DateTime? ReadNullableManagementDate(MySqlDataReader reader, string column) =>
    reader.IsDBNull(reader.GetOrdinal(column))
      ? null : DateTime.SpecifyKind(reader.GetDateTime(column), DateTimeKind.Utc);

  // Audit und Benutzeränderung werden gemeinsam committed oder zurückgerollt.
  private static async Task WriteManagementAuditAsync(
    MySqlConnection connection, MySqlTransaction transaction,
    ulong actorId, ulong targetId, string action, CancellationToken ct
  )
  {
    const string sql = """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (NULL, @actorId, @action, 'user', @targetId, NULL);
      """;
    await using var command = new MySqlCommand(sql, connection, transaction);
    command.Parameters.AddWithValue("@actorId", actorId);
    command.Parameters.AddWithValue("@action", action);
    command.Parameters.AddWithValue("@targetId", targetId.ToString(CultureInfo.InvariantCulture));
    await command.ExecuteNonQueryAsync(ct);
  }

  private static AppException ManagementUserNotFound() =>
    new(404, "USER_NOT_FOUND", "Der Benutzer wurde nicht gefunden.");

  private static AppException ProtectedPlatformAccount() =>
    new(409, "PROTECTED_PLATFORM_ACCOUNT", "Dieses Plattformkonto ist vor dieser Änderung geschützt.");
}
