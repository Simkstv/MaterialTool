
using Backend.Models;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private readonly DatabaseService _databaseService;

  public UserRepository(DatabaseService databaseService)
  {
    _databaseService = databaseService;
  }

  private const string UserColumns = """
    SELECT
      id,
      firstname,
      lastname,
      email,
      password_hash,
      session_version,
      avatar_key,
      is_active,
      email_verified_at,
      last_login_at,
      created_at,
      updated_at
    FROM users
    """;

  // --------------------------------------------------
  // Anzahl der Benutzer
  // --------------------------------------------------

  public async Task<long> CountAsync(
    CancellationToken ct = default
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT COUNT(*) FROM users;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    var result = await command.ExecuteScalarAsync(ct);

    return Convert.ToInt64(result);
  }

  // --------------------------------------------------
  // Benutzer anhand der E-Mail-Adresse suchen
  // --------------------------------------------------

  public Task<AuthUser?> FindByEmailAsync(
    string email,
    CancellationToken ct = default
  )
  {
    return FindAsync(
      UserColumns + " WHERE email = @value LIMIT 1;",
      email.Trim(),
      ct
    );
  }

  // --------------------------------------------------
  // Benutzer anhand der ID suchen
  // --------------------------------------------------

  public Task<AuthUser?> FindByIdAsync(
    ulong id,
    CancellationToken ct = default
  )
  {
    return FindAsync(
      UserColumns + " WHERE id = @value LIMIT 1;",
      id,
      ct
    );
  }

  // --------------------------------------------------
  // Benutzer aus der Datenbank laden
  // --------------------------------------------------

  private async Task<AuthUser?> FindAsync(
    string sql,
    object value,
    CancellationToken ct
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue("@value", value);

    await using var reader =
      await command.ExecuteReaderAsync(ct);

    if (!await reader.ReadAsync(ct))
    {
      return null;
    }

    return new AuthUser
    {
      Id = reader.GetUInt64("id"),

      FirstName = reader.GetString("firstname"),

      LastName = reader.GetString("lastname"),

      Email = reader.GetString("email"),

      PasswordHash = reader.IsDBNull(
        reader.GetOrdinal("password_hash")
      )
        ? null
        : reader.GetString("password_hash"),

      SessionVersion = reader.GetUInt64("session_version"),

      AvatarKey = reader.IsDBNull(
        reader.GetOrdinal("avatar_key")
      )
        ? null
        : reader.GetString("avatar_key"),

      IsActive = reader.GetBoolean("is_active"),

      EmailVerifiedAt = reader.IsDBNull(
        reader.GetOrdinal("email_verified_at")
      )
        ? null
        : reader.GetDateTime("email_verified_at"),

      LastLoginAt = reader.IsDBNull(
        reader.GetOrdinal("last_login_at")
      )
        ? null
        : reader.GetDateTime("last_login_at"),

      CreatedAt = reader.GetDateTime("created_at"),

      UpdatedAt = reader.GetDateTime("updated_at")
    };
  }

  // --------------------------------------------------
  // Plattformrollen abrufen
  // --------------------------------------------------

  public Task<string[]> GetPlatformRolesAsync(
    ulong id,
    CancellationToken ct = default
  )
  {
    const string sql = """
      SELECT r.role_key
      FROM platform_roles r
      JOIN user_platform_roles ur
        ON ur.role_id = r.id
      JOIN users u
        ON u.id = ur.user_id
      WHERE ur.user_id = @id
        AND u.is_active = TRUE
      ORDER BY r.role_key;
      """;

    return GetStringsAsync(sql, id, ct);
  }

  // --------------------------------------------------
  // Plattformberechtigungen abrufen
  // --------------------------------------------------

  public Task<string[]> GetPlatformPermissionsAsync(
    ulong id,
    CancellationToken ct = default
  )
  {
    const string sql = """
      SELECT permission_key
      FROM effective_platform_permissions
      WHERE user_id = @id
      ORDER BY permission_key;
      """;

    return GetStringsAsync(sql, id, ct);
  }

  // --------------------------------------------------
  // Organisationsberechtigungen abrufen
  // --------------------------------------------------

  public async Task<string[]> GetOrganizationPermissionsAsync(
    ulong userId,
    ulong organizationId,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT permission_key
      FROM effective_organization_permissions
      WHERE user_id = @userId
        AND organization_id = @organizationId
      ORDER BY permission_key;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue("@userId", userId);

    command.Parameters.AddWithValue(
      "@organizationId",
      organizationId
    );

    await using var reader =
      await command.ExecuteReaderAsync(ct);

    var result = new List<string>();

    while (await reader.ReadAsync(ct))
    {
      result.Add(reader.GetString(0));
    }

    return result.ToArray();
  }

  // --------------------------------------------------
  // Hilfsmethode für String-Listen
  // --------------------------------------------------

  private async Task<string[]> GetStringsAsync(
    string sql,
    ulong id,
    CancellationToken ct
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue("@id", id);

    await using var reader =
      await command.ExecuteReaderAsync(ct);

    var result = new List<string>();

    while (await reader.ReadAsync(ct))
    {
      result.Add(reader.GetString(0));
    }

    return result.ToArray();
  }

  // --------------------------------------------------
  // Initiales Passwort speichern
  // --------------------------------------------------

  public async Task<bool> SetInitialPasswordAsync(
    ulong id,
    string hash,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    const string sql = """
      UPDATE users
      SET password_hash = @hash
      WHERE id = @id
        AND is_active = TRUE
        AND password_hash IS NULL;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue("@id", id);
    command.Parameters.AddWithValue("@hash", hash);

    return await command.ExecuteNonQueryAsync(ct) == 1;
  }

  // --------------------------------------------------
  // Letzte erfolgreiche Anmeldung speichern
  // --------------------------------------------------

  public async Task RecordLoginAsync(
    ulong id,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await _databaseService.OpenConnectionAsync(ct);

    const string sql = """
      UPDATE users
      SET last_login_at = UTC_TIMESTAMP(6)
      WHERE id = @id;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue("@id", id);

    await command.ExecuteNonQueryAsync(ct);
  }
}
