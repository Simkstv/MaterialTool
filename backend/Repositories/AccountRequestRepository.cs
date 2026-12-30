using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Auth;
using Backend.Exceptions;
using Backend.Models;
using Backend.Services;
using Microsoft.AspNetCore.Identity;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class AccountRequestRepository(
  DatabaseService databaseService,
  IPasswordHasher<AuthUser> passwordHasher
)
{
  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);
  private static AppException Denied() => new(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");

  public async Task<RegistrationOrganizationDto[]> GetRegistrationOrganizationsAsync(
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var cmd = Command(c, null, """
      SELECT id, name
      FROM organizations
      WHERE status = 'active'
        AND EXISTS (SELECT 1 FROM platform_settings WHERE id = 1 AND signup_enabled = 1)
      ORDER BY name, id;
      """);

    var rows = new List<RegistrationOrganizationDto>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add(new RegistrationOrganizationDto(IdText(reader.GetUInt64(0)), reader.GetString(1)));

    return rows.ToArray();
  }

  public async Task CreateRequestAsync(
    ValidatedAccountRequest input,
    CancellationToken ct = default
  )
  {
    // Hash before checking duplicates to reduce timing differences between existing and new emails.
    var tempUser = new AuthUser { Email = input.Email, FirstName = input.FirstName, LastName = input.LastName };
    var passwordHash = passwordHasher.HashPassword(tempUser, input.Password);

    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    // Lock the same row as settings updates so no new request is committed after registration is disabled.
    var settings = await UserRepository.ReadPlatformSettingsRowAsync(c, t, true, ct);
    var requestsNewOrganization = input.NewOrganizationName is not null;
    if (!(requestsNewOrganization ? settings.OrganizationSignupEnabled : settings.SignupEnabled))
      throw new AppException(403, "SIGNUP_DISABLED", requestsNewOrganization
        ? "Anfragen für neue Organisationen sind derzeit deaktiviert."
        : "Öffentliche Account-Anfragen sind derzeit deaktiviert.");

    // Serialize registration with suspension/archive; a plain COUNT left a status race.
    if (input.OrganizationId is { } organizationId)
    {
      await using var orgGuard = Command(c, t,
        "SELECT id FROM organizations WHERE id = @org AND status = 'active' FOR UPDATE;",
        ("@org", organizationId));
      if (await orgGuard.ExecuteScalarAsync(ct) is null)
        throw new AppException(400, "INVALID_ORGANIZATION", "Die ausgewählte Organisation ist nicht verfügbar.");
    }

    var existingUser = await ScalarLongAsync(c, t,
      "SELECT COUNT(*) FROM users WHERE email = @email AND deleted_at IS NULL;",
      ct, ("@email", input.Email));
    var existingPending = await ScalarLongAsync(c, t,
      "SELECT COUNT(*) FROM account_requests WHERE email = @email AND status = 'pending';",
      ct, ("@email", input.Email));

    // Silently skip duplicates so callers cannot enumerate existing accounts or pending requests.
    if (existingUser > 0 || existingPending > 0)
    {
      await t.CommitAsync(ct);
      return;
    }

    await using var cmd = Command(c, t, """
      INSERT INTO account_requests
        (organization_id, requested_organization_name, firstname, lastname, email, password_hash, status, created_at)
      VALUES
        (@org, @orgName, @first, @last, @email, @hash, 'pending', UTC_TIMESTAMP(6));
      """,
      ("@org", input.OrganizationId),
      ("@orgName", input.NewOrganizationName),
      ("@first", input.FirstName),
      ("@last", input.LastName),
      ("@email", input.Email),
      ("@hash", passwordHash));
    await cmd.ExecuteNonQueryAsync(ct);
    var requestId = checked((ulong)cmd.LastInsertedId);

    await WriteAuditAsync(c, t, input.OrganizationId, null, "Auth.signup.request", requestId, null, ct);
    await t.CommitAsync(ct);
  }

  public async Task<AccountRequestDto[]> ListForOrganizationAsync(
    ulong actorId,
    ulong orgId,
    string? status,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await RequireOrgScopeAsync(c, null, actorId, orgId, ct);
    return await ReadListAsync(c, orgId, status, ct);
  }

  /// <summary>Requests of all active organizations and for new ones; platform administrators only.</summary>
  public async Task<AccountRequestDto[]> ListForPlatformAsync(
    ulong actorId,
    string? status,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    if (!await IsPlatformAdminAsync(c, null, actorId, ct))
      throw Denied();
    return await ReadListAsync(c, null, status, ct);
  }

  private static async Task<AccountRequestDto[]> ReadListAsync(
    MySqlConnection c,
    ulong? orgId,
    string? status,
    CancellationToken ct
  )
  {
    // Requests of suspended or archived organizations cannot be reviewed.
    await using var cmd = Command(c, null, """
      SELECT
        r.id,
        r.organization_id,
        COALESCE(o.name, r.requested_organization_name) AS organization_name,
        r.requested_organization_name IS NOT NULL AS is_new_organization,
        r.firstname,
        r.lastname,
        r.email,
        r.status,
        r.reviewed_by_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname) AS reviewed_by_name,
        r.reviewed_at,
        r.rejection_reason,
        r.created_at
      FROM account_requests r
      LEFT JOIN organizations o ON o.id = r.organization_id
      LEFT JOIN users u ON u.id = r.reviewed_by_user_id
      WHERE (r.organization_id IS NULL OR o.status = 'active')
        AND (@org IS NULL OR r.organization_id = @org)
        AND (@status IS NULL OR r.status = @status)
      ORDER BY r.created_at DESC, r.id DESC;
      """,
      ("@org", (object?)orgId ?? DBNull.Value),
      ("@status", (object?)status ?? DBNull.Value));

    var rows = new List<AccountRequestDto>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add(ReadRequest(reader));

    return rows.ToArray();
  }

  public async Task<AccountRequestApprovalDto> ApproveAsync(
    ulong actorId,
    ulong orgId,
    ulong requestId,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await LockAccountReviewAdminAsync(c, t, ct);
    await LockActiveOrganizationAsync(c, t, orgId, ct);
    await RequireOrgScopeAsync(c, t, actorId, orgId, ct);

    var request = await LockPendingRequestAsync(c, t, orgId, requestId, ct);
    return await CreateUserAndApproveAsync(c, t, actorId, orgId, request, false, ct);
  }

  /// <summary>Creates the requested organization; the requester becomes its first administrator.</summary>
  public async Task<AccountRequestApprovalDto> ApproveNewOrganizationAsync(
    ulong actorId,
    ulong requestId,
    string name,
    string slug,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await LockAccountReviewAdminAsync(c, t, ct);
    if (!await IsPlatformAdminAsync(c, t, actorId, ct))
      throw Denied();

    var request = await LockPendingRequestAsync(c, t, null, requestId, ct);
    var organization = await UserRepository.InsertOrganizationAsync(c, t, actorId, name, slug, null, null, ct);
    var orgId = ulong.Parse(organization.Id, CultureInfo.InvariantCulture);
    await ExecAsync(c, t, "UPDATE account_requests SET organization_id = @org WHERE id = @id;",
      ct, ("@org", orgId), ("@id", requestId));
    return await CreateUserAndApproveAsync(c, t, actorId, orgId, request, true, ct);
  }

  // Locks the request and rejects anything that can no longer become an account.
  private static async Task<LockedAccountRequest> LockPendingRequestAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong? orgId,
    ulong requestId,
    CancellationToken ct
  )
  {
    var request = await LockRequestAsync(c, t, orgId, requestId, ct);
    if (!string.Equals(request.Status, "pending", StringComparison.Ordinal))
      throw new AppException(409, "ACCOUNT_REQUEST_NOT_PENDING", "Diese Anfrage wurde bereits bearbeitet.");

    if (string.IsNullOrEmpty(request.PasswordHash))
      throw new AppException(409, "ACCOUNT_REQUEST_INVALID_STATE", "Diese Anfrage enthält keine gültigen Zugangsdaten mehr.");

    var existingUser = await ScalarLongAsync(c, t,
      "SELECT COUNT(*) FROM users WHERE email = @email FOR UPDATE;",
      ct, ("@email", request.Email));
    if (existingUser > 0)
      throw new AppException(409, "EMAIL_ALREADY_EXISTS", "Ein Konto mit dieser E-Mail-Adresse existiert bereits.");

    return request;
  }

  private static async Task<AccountRequestApprovalDto> CreateUserAndApproveAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    LockedAccountRequest request,
    bool organizationAdmin,
    CancellationToken ct
  )
  {
    var requestId = request.Id;
    var memberRoleId = await ScalarLongAsync(c, t,
      "SELECT COALESCE(MAX(id), 0) FROM roles WHERE organization_id = @org AND role_key = 'Mitglied';",
      ct, ("@org", orgId));
    if (memberRoleId == 0)
      throw new AppException(409, "ROLE_MISSING", "Die benötigte Rolle 'Mitglied' fehlt in dieser Organisation.");

    ulong userId;
    try
    {
      await using var insertUser = Command(c, t, """
        INSERT INTO users (firstname, lastname, email, password_hash, is_active)
        VALUES (@first, @last, @email, @hash, 1);
        """,
        ("@first", request.FirstName),
        ("@last", request.LastName),
        ("@email", request.Email),
        ("@hash", request.PasswordHash));
      await insertUser.ExecuteNonQueryAsync(ct);
      userId = checked((ulong)insertUser.LastInsertedId);
    }
    catch (MySqlException ex) when (ex.Number == 1062)
    {
      throw new AppException(409, "EMAIL_ALREADY_EXISTS", "Ein Konto mit dieser E-Mail-Adresse existiert bereits.");
    }

    await ExecAsync(c, t,
      "INSERT INTO organization_members (organization_id, user_id, status) VALUES (@org, @userId, 'active');",
      ct, ("@org", orgId), ("@userId", userId));

    await ExecAsync(c, t,
      "INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES (@org, @userId, @roleId);",
      ct, ("@org", orgId), ("@userId", userId), ("@roleId", (ulong)memberRoleId));

    if (organizationAdmin)
      await ExecAsync(c, t, """
        INSERT INTO organization_member_roles (organization_id, user_id, role_id)
        SELECT @org, @userId, id FROM roles
        WHERE organization_id = @org AND role_key = 'OrganizationAdmin' AND is_system = 1;
        """, ct, ("@org", orgId), ("@userId", userId));

    // Clear password_hash after creating the user row (column is NOT NULL).
    await ExecAsync(c, t, """
      UPDATE account_requests
      SET status = 'approved',
          password_hash = '',
          reviewed_by_user_id = @actor,
          reviewed_at = UTC_TIMESTAMP(6),
          rejection_reason = NULL
      WHERE id = @id AND organization_id = @org;
      """,
      ct, ("@actor", actorId), ("@id", requestId), ("@org", orgId));

    await WriteAuditAsync(c, t, orgId, actorId, "Auth.signup.approve", requestId,
      JsonSerializer.Serialize(new { userId = IdText(userId) }), ct);

    var updated = await ReadRequestByIdAsync(c, t, orgId, requestId, ct);
    await t.CommitAsync(ct);
    return new AccountRequestApprovalDto(updated, IdText(userId));
  }

  public async Task<AccountRequestDto> RejectAsync(
    ulong actorId,
    ulong? orgId,
    ulong requestId,
    string? reason,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await LockAccountReviewAdminAsync(c, t, ct);
    if (orgId is { } organizationId)
    {
      await LockActiveOrganizationAsync(c, t, organizationId, ct);
      await RequireOrgScopeAsync(c, t, actorId, organizationId, ct);
    }
    // Without an organization, the request is for a new one.
    else if (!await IsPlatformAdminAsync(c, t, actorId, ct))
      throw Denied();

    var request = await LockRequestAsync(c, t, orgId, requestId, ct);
    if (!string.Equals(request.Status, "pending", StringComparison.Ordinal))
      throw new AppException(409, "ACCOUNT_REQUEST_NOT_PENDING", "Diese Anfrage wurde bereits bearbeitet.");

    // Clear password_hash on rejection for hygiene (column is NOT NULL).
    await ExecAsync(c, t, """
      UPDATE account_requests
      SET status = 'rejected',
          password_hash = '',
          reviewed_by_user_id = @actor,
          reviewed_at = UTC_TIMESTAMP(6),
          rejection_reason = @reason
      WHERE id = @id AND organization_id <=> @org;
      """,
      ct,
      ("@actor", actorId),
      ("@reason", (object?)reason ?? DBNull.Value),
      ("@id", requestId),
      ("@org", orgId));

    await WriteAuditAsync(c, t, orgId, actorId, "Auth.signup.reject", requestId, null, ct);

    var updated = await ReadRequestByIdAsync(c, t, orgId, requestId, ct);
    await t.CommitAsync(ct);
    return updated;
  }

  /// <summary>
  /// Removes an open or rejected request for a new organization. Approved requests
  /// belong to the created organization and are therefore never matched.
  /// </summary>
  public async Task DeleteNewOrganizationRequestAsync(
    ulong actorId,
    ulong requestId,
    CancellationToken ct = default
  )
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    await LockAccountReviewAdminAsync(c, t, ct);
    if (!await IsPlatformAdminAsync(c, t, actorId, ct))
      throw Denied();

    await LockRequestAsync(c, t, null, requestId, ct);
    await ExecAsync(c, t, "DELETE FROM account_requests WHERE id = @id AND organization_id IS NULL;",
      ct, ("@id", requestId));
    await WriteAuditAsync(c, t, null, actorId, "Auth.signup.delete", requestId, null, ct);
    await t.CommitAsync(ct);
  }

  private sealed record LockedAccountRequest(
    ulong Id,
    string FirstName,
    string LastName,
    string Email,
    string PasswordHash,
    string Status
  );

  private static async Task<LockedAccountRequest> LockRequestAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong? orgId,
    ulong requestId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT id, firstname, lastname, email, password_hash, status
      FROM account_requests
      WHERE id = @id AND organization_id <=> @org
      FOR UPDATE;
      """, ("@id", requestId), ("@org", orgId));

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ACCOUNT_REQUEST_NOT_FOUND", "Die Account-Anfrage wurde nicht gefunden.");

    return new LockedAccountRequest(
      reader.GetUInt64(0),
      reader.GetString(1),
      reader.GetString(2),
      reader.GetString(3),
      reader.GetString(4),
      reader.GetString(5));
  }

  private static async Task<AccountRequestDto> ReadRequestByIdAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong? orgId,
    ulong requestId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT
        r.id,
        r.organization_id,
        COALESCE(o.name, r.requested_organization_name) AS organization_name,
        r.requested_organization_name IS NOT NULL AS is_new_organization,
        r.firstname,
        r.lastname,
        r.email,
        r.status,
        r.reviewed_by_user_id,
        CONCAT_WS(' ', u.firstname, u.lastname) AS reviewed_by_name,
        r.reviewed_at,
        r.rejection_reason,
        r.created_at
      FROM account_requests r
      LEFT JOIN organizations o ON o.id = r.organization_id
      LEFT JOIN users u ON u.id = r.reviewed_by_user_id
      WHERE r.id = @id AND r.organization_id <=> @org;
      """, ("@id", requestId), ("@org", orgId));

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ACCOUNT_REQUEST_NOT_FOUND", "Die Account-Anfrage wurde nicht gefunden.");

    return ReadRequest(reader);
  }

  private static AccountRequestDto ReadRequest(MySqlDataReader reader)
  {
    var reviewedByName = reader.IsDBNull(reader.GetOrdinal("reviewed_by_name"))
      ? null
      : reader.GetString("reviewed_by_name").Trim();

    return new AccountRequestDto(
      Id: IdText(reader.GetUInt64("id")),
      OrganizationId: reader.IsDBNull(reader.GetOrdinal("organization_id"))
        ? null
        : IdText(reader.GetUInt64("organization_id")),
      OrganizationName: reader.GetString("organization_name"),
      IsNewOrganization: reader.GetInt32("is_new_organization") == 1,
      FirstName: reader.GetString("firstname"),
      LastName: reader.GetString("lastname"),
      Email: reader.GetString("email"),
      Status: reader.GetString("status"),
      ReviewedByUserId: reader.IsDBNull(reader.GetOrdinal("reviewed_by_user_id"))
        ? null
        : IdText(reader.GetUInt64("reviewed_by_user_id")),
      ReviewedByName: string.IsNullOrEmpty(reviewedByName) ? null : reviewedByName,
      ReviewedAt: ReadUtcDate(reader, "reviewed_at"),
      RejectionReason: reader.IsDBNull(reader.GetOrdinal("rejection_reason"))
        ? null
        : reader.GetString("rejection_reason"),
      CreatedAt: ReadUtcDate(reader, "created_at")!.Value);
  }

  private static DateTime? ReadUtcDate(MySqlDataReader reader, string column) =>
    reader.IsDBNull(reader.GetOrdinal(column))
      ? null
      : DateTime.SpecifyKind(reader.GetDateTime(column), DateTimeKind.Utc);

  private static async Task LockAccountReviewAdminAsync(MySqlConnection c, MySqlTransaction t, CancellationToken ct)
  {
    await using var guard = Command(c, t,
      "SELECT id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 FOR UPDATE;");
    if (await guard.ExecuteScalarAsync(ct) is null)
      throw new AppException(503, "ADMIN_ROLE_MISSING", "Die Administratorrolle fehlt.");
  }

  private static async Task LockActiveOrganizationAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    CancellationToken ct
  )
  {
    await using var cmd = Command(c, t,
      "SELECT id FROM organizations WHERE id = @org AND status = 'active' FOR UPDATE;",
      ("@org", orgId));
    if (await cmd.ExecuteScalarAsync(ct) is null)
      throw Denied();
  }

  private static async Task<bool> IsPlatformAdminAsync(
    MySqlConnection c,
    MySqlTransaction? t,
    ulong actorId,
    CancellationToken ct
  ) =>
    await ScalarLongAsync(c, t, """
      SELECT COUNT(*)
      FROM users u
      WHERE u.id = @actor
        AND u.is_active = 1
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM user_platform_roles p
          JOIN platform_roles r ON r.id = p.role_id
          WHERE p.user_id = u.id
            AND r.role_key = 'PlatformAdmin'
            AND r.is_system = 1
        );
      """, ct, ("@actor", actorId)) > 0;

  private static async Task RequireOrgScopeAsync(
    MySqlConnection c,
    MySqlTransaction? t,
    ulong actorId,
    ulong orgId,
    CancellationToken ct
  )
  {
    var isPlatformAdmin = await IsPlatformAdminAsync(c, t, actorId, ct);

    var isOrgAdmin = isPlatformAdmin || await ScalarLongAsync(c, t, """
      SELECT COUNT(*)
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
      JOIN organization_member_roles mr ON mr.organization_id = m.organization_id AND mr.user_id = m.user_id
      JOIN roles r ON r.id = mr.role_id AND r.organization_id = m.organization_id
        AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
      WHERE m.user_id = @actor
        AND m.organization_id = @org
        AND m.status = 'active';
      """, ct, ("@actor", actorId), ("@org", orgId)) > 0;

    if (!isOrgAdmin)
      throw Denied();

    if (await ScalarLongAsync(c, t,
      "SELECT COUNT(*) FROM organizations WHERE id = @org AND status = 'active';",
      ct, ("@org", orgId)) != 1)
    {
      throw Denied();
    }
  }

  private static Task WriteAuditAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong? orgId,
    ulong? actorId,
    string action,
    ulong requestId,
    string? details,
    CancellationToken ct
  ) =>
    ExecAsync(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'account_request', @target, @details);
      """,
      ct,
      ("@org", orgId),
      ("@actor", (object?)actorId ?? DBNull.Value),
      ("@action", action),
      ("@target", IdText(requestId)),
      ("@details", (object?)details ?? DBNull.Value));

  private static MySqlCommand Command(
    MySqlConnection c,
    MySqlTransaction? t,
    string sql,
    params (string Name, object? Value)[] parameters
  )
  {
    var cmd = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters)
      cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
    return cmd;
  }

  private static async Task<long> ScalarLongAsync(
    MySqlConnection c,
    MySqlTransaction? t,
    string sql,
    CancellationToken ct,
    params (string Name, object? Value)[] parameters
  )
  {
    await using var cmd = Command(c, t, sql, parameters);
    return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }

  private static async Task ExecAsync(
    MySqlConnection c,
    MySqlTransaction? t,
    string sql,
    CancellationToken ct,
    params (string Name, object? Value)[] parameters
  )
  {
    await using var cmd = Command(c, t, sql, parameters);
    await cmd.ExecuteNonQueryAsync(ct);
  }
}
