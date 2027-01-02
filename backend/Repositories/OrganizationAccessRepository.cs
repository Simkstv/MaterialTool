using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

// Freigaben für fremde Organisationen. Alle Zeitpunkte stehen in UTC.
public sealed class OrganizationAccessRepository(DatabaseService databaseService)
{
  internal const string IsPlatformAdmin = """
    EXISTS (
      SELECT 1 FROM users u
      JOIN user_platform_roles p ON p.user_id = u.id
      JOIN platform_roles r ON r.id = p.role_id AND r.role_key = 'PlatformAdmin' AND r.is_system = 1
      WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL)
    """;

  // Fremd ist jede Organisation ohne aktive Mitgliedschaft.
  private const string IsForeign = """
    NOT EXISTS (
      SELECT 1 FROM organization_members m
      WHERE m.organization_id = @org AND m.user_id = @actor AND m.status = 'active')
    """;

  private const string IsActiveGrant = "ended_at IS NULL AND expires_at > UTC_TIMESTAMP(6)";

  private const string IsActivity =
    "a.action IN ('OrganizationAccess.read', 'OrganizationAccess.change', 'OrganizationAccess.delete')";

  private const int PageSize = 50;

  private const string SelectGrants = """
    SELECT id, organization_id, reason, created_at, expires_at,
      CEILING(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6), expires_at) / 1000000)
    FROM organization_access_grants
    """;

  public async Task<AccessGrantDto> CreateAsync(ulong actor, ulong org, string reason, int minutes, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await LockAdminAsync(connection, transaction, actor, ct);

    await using (var check = Command(connection, transaction,
      $"SELECT {IsForeign} FROM organizations WHERE id = @org;", ("@actor", actor), ("@org", org)))
    {
      var foreign = await check.ExecuteScalarAsync(ct)
        ?? throw new AppException(404, "ORGANIZATION_NOT_FOUND", "Die Organisation wurde nicht gefunden.");
      if (!Convert.ToBoolean(foreign, CultureInfo.InvariantCulture))
        throw new AppException(409, "ORGANIZATION_ACCESS_NOT_NEEDED",
          "Du bist Mitglied dieser Organisation und brauchst keine Freigabe.");
    }

    // Höchstens eine aktive Freigabe je Person und Organisation.
    await EndActiveAsync(connection, transaction, actor, org, ct);

    ulong id;
    await using (var insert = Command(connection, transaction, """
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES (@org, @actor, @reason, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) + INTERVAL @minutes MINUTE);
      """, ("@org", org), ("@actor", actor), ("@reason", reason), ("@minutes", minutes)))
    {
      await insert.ExecuteNonQueryAsync(ct);
      id = (ulong)insert.LastInsertedId;
    }
    await AuditAsync(connection, transaction, actor, org, id, "OrganizationAccess.grant", ct);

    AccessGrantDto grant;
    await using (var select = Command(connection, transaction, SelectGrants + " WHERE id = @id;", ("@id", id)))
      grant = (await ReadGrantsAsync(select, ct))[0];
    await transaction.CommitAsync(ct);
    return grant;
  }

  public async Task<AccessGrantDto[]> ListActiveAsync(ulong actor, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await RequireAdminAsync(connection, actor, ct);
    await using var select = Command(connection, null,
      $"{SelectGrants} WHERE user_id = @actor AND {IsActiveGrant} ORDER BY id DESC;", ("@actor", actor));
    return await ReadGrantsAsync(select, ct);
  }

  // Organisationen, für die dieser Tool-Admin keine Freigabe braucht, auch gesperrte und archivierte.
  // Zugriff gibt die Liste nicht: Den regelt active_organization_access.
  public async Task<string[]> ListActiveMembershipsAsync(ulong actor, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await RequireAdminAsync(connection, actor, ct);
    await using var select = Command(connection, null, """
      SELECT organization_id FROM organization_members
      WHERE user_id = @actor AND status = 'active' ORDER BY organization_id;
      """, ("@actor", actor));
    var organizations = new List<string>();
    await using var reader = await select.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) organizations.Add(IdText(reader.GetUInt64(0)));
    return [.. organizations];
  }

  private static async Task RequireAdminAsync(MySqlConnection connection, ulong actor, CancellationToken ct)
  {
    await using var check = Command(connection, null, $"SELECT {IsPlatformAdmin};", ("@actor", actor));
    if (!Convert.ToBoolean(await check.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture)) throw Denied();
  }

  public async Task EndAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await LockAdminAsync(connection, transaction, actor, ct);
    await EndActiveAsync(connection, transaction, actor, org, ct);
    await transaction.CommitAsync(ct);
  }

  // Plattformrolle ohne aktive Mitgliedschaft: nur mit Freigabe an die Organisation. Das gilt für jede
  // Plattformrolle; eine Freigabe bekommt nur der Tool-Admin. Unbekannte Organisationen sind nicht fremd,
  // damit dort die bisherige Antwort der Endpunkte bleibt.
  public async Task<bool> IsForeignPlatformAccessAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var command = Command(connection, null,
      $"""
      SELECT EXISTS (SELECT 1 FROM user_platform_roles WHERE user_id = @actor)
        AND EXISTS (SELECT 1 FROM organizations WHERE id = @org)
        AND {IsForeign};
      """, ("@actor", actor), ("@org", org));
    return Convert.ToBoolean(await command.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }

  public async Task<ulong?> FindActiveGrantAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var command = Command(connection, null, $"""
      SELECT id FROM organization_access_grants
      WHERE user_id = @actor AND organization_id = @org AND {IsActiveGrant} AND {IsPlatformAdmin}
      ORDER BY id DESC LIMIT 1;
      """, ("@actor", actor), ("@org", org));
    var id = await command.ExecuteScalarAsync(ct);
    return id is null ? null : Convert.ToUInt64(id, CultureInfo.InvariantCulture);
  }

  // Grant: die Freigabe, mit der die Person gerade in der Organisation arbeitet. NeedsGrant: Tool-Admin ohne
  // aktive Mitgliedschaft. Beides aus einer Abfrage und damit aus demselben Stand; für alle anderen
  // endet sie nach wenigen Indexzugriffen.
  public async Task<(ulong? Grant, bool NeedsGrant)> FindTemporaryAccessAsync(ulong actor, ulong org, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var command = Command(connection, null, $"""
      SELECT (SELECT MAX(grant_id) FROM active_organization_access WHERE user_id = @actor AND organization_id = @org),
        {IsPlatformAdmin} AND {IsForeign};
      """, ("@actor", actor), ("@org", org));
    await using var reader = await command.ExecuteReaderAsync(ct);
    await reader.ReadAsync(ct);
    return (reader.IsDBNull(0) ? null : reader.GetUInt64(0), Convert.ToBoolean(reader.GetValue(1), CultureInfo.InvariantCulture));
  }

  // Läuft vor der eigentlichen Aktion. Fehler gehen bewusst an den Aufrufer, damit nichts ohne Eintrag geschieht.
  // Lesen steht je Freigabe, Route und Ziel nur einmal im Protokoll, alles andere jedes Mal.
  public async Task RecordAccessAsync(
    ulong actor, ulong org, ulong grantId, string method, string route, string? targetId, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    var action = OrganizationAccessPolicy.AuditAction(method, route);
    if (action != OrganizationAccessPolicy.ReadAction)
    {
      await InsertAccessAsync(connection, actor, org, grantId, action, method, route, targetId, ct);
      return;
    }

    if (await HasReadAsync(connection, actor, org, grantId, route, targetId, ct)) return;
    // Gleichzeitige Anfragen derselben Freigabe warten hier kurz aufeinander. Läuft die Wartezeit ab,
    // entsteht lieber ein doppelter Eintrag als keiner.
    var name = ("@name", (object)$"organization-access-{IdText(grantId)}");
    try
    {
      await using (var take = Command(connection, null, "SELECT GET_LOCK(@name, 2);", name))
        await take.ExecuteScalarAsync(ct);
      if (!await HasReadAsync(connection, actor, org, grantId, route, targetId, ct))
        await InsertAccessAsync(connection, actor, org, grantId, action, method, route, targetId, ct);
    }
    finally
    {
      // Die Verbindung geht in den Pool zurück und darf die Sperre nicht behalten.
      await using var release = Command(connection, null, "SELECT RELEASE_LOCK(@name);", name);
      await release.ExecuteScalarAsync(CancellationToken.None);
    }
  }

  // Eine Freigabe läuft höchstens 4 Stunden; das Zeitfenster hält die Suche klein und verträgt die Zeitumstellung.
  private static async Task<bool> HasReadAsync(
    MySqlConnection c, ulong actor, ulong org, ulong grantId, string route, string? targetId, CancellationToken ct)
  {
    await using var command = Command(c, null, """
      SELECT EXISTS (
        SELECT 1 FROM audit_logs
        WHERE organization_id = @org AND created_at > CURRENT_TIMESTAMP(6) - INTERVAL 6 HOUR
          AND actor_user_id = @actor AND action = @action AND target_id <=> @target
          AND JSON_VALUE(details, '$.grantId') = @grant AND JSON_VALUE(details, '$.route') = @route);
      """, ("@org", org), ("@actor", actor), ("@action", OrganizationAccessPolicy.ReadAction),
      ("@target", (object?)targetId ?? DBNull.Value), ("@grant", IdText(grantId)), ("@route", route));
    return Convert.ToBoolean(await command.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }

  private static async Task InsertAccessAsync(MySqlConnection c, ulong actor, ulong org, ulong grantId,
    string action, string method, string route, string? targetId, CancellationToken ct)
  {
    await using var command = Command(c, null, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_id, details)
      VALUES (@org, @actor, @action, @target, @details);
      """, ("@org", org), ("@actor", actor), ("@action", action),
      ("@target", (object?)targetId ?? DBNull.Value),
      ("@details", JsonSerializer.Serialize(new
      {
        grantId = grantId.ToString(CultureInfo.InvariantCulture), method, route,
      })));
    await command.ExecuteNonQueryAsync(ct);
  }

  // null: unbekannte Anfrage oder Anfrage für eine neue Organisation.
  public Task<ulong?> FindAccountRequestOrganizationAsync(ulong requestId, CancellationToken ct) =>
    FindOrganizationAsync("SELECT organization_id FROM account_requests WHERE id = @id;", requestId, ct);

  // null: unbekannter oder globaler Protokolleintrag.
  public Task<ulong?> FindAuditOrganizationAsync(ulong auditId, CancellationToken ct) =>
    FindOrganizationAsync("SELECT organization_id FROM audit_logs WHERE id = @id;", auditId, ct);

  // Jede Mitgliedschaft zählt, unabhängig von ihrem Status und dem der Organisation.
  public async Task<IReadOnlyList<ulong>> FindMembershipOrganizationsAsync(ulong userId, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var command = Command(connection, null,
      "SELECT organization_id FROM organization_members WHERE user_id = @id;", ("@id", userId));
    var organizations = new List<ulong>();
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) organizations.Add(reader.GetUInt64(0));
    return organizations;
  }

  // Alle Freigaben der Organisation, neueste zuerst.
  public Task<AccessPageDto<AccessHistoryItemDto>> ListHistoryAsync(
    ulong actor, ulong org, ulong? beforeId, CancellationToken ct) =>
    ReadAsAdministratorAsync(actor, org, beforeId, async (c, t) =>
    {
      var grants = new List<AccessHistoryItemDto>();
      await using (var select = Command(c, t, $"""
        SELECT g.id, CONCAT(u.firstname, ' ', u.lastname), g.reason, g.created_at, g.expires_at, g.ended_at
        FROM organization_access_grants g
        JOIN users u ON u.id = g.user_id
        WHERE g.organization_id = @org AND (@before IS NULL OR g.id < @before)
        ORDER BY g.id DESC LIMIT {PageSize + 1};
        """, ("@org", org), ("@before", (object?)beforeId ?? DBNull.Value)))
      await using (var reader = await select.ExecuteReaderAsync(ct))
        while (await reader.ReadAsync(ct))
          grants.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1), reader.GetString(2),
            Utc(reader.GetDateTime(3)), Utc(reader.GetDateTime(4)), reader.IsDBNull(5) ? null : Utc(reader.GetDateTime(5)), 0));

      var page = Page(grants, item => item.Id);
      var counts = await CountActivitiesAsync(c, t, org, page.Items, ct);
      return page with
      {
        Items = page.Items.Select(item => item with { ActivityCount = counts.GetValueOrDefault(item.Id) }).ToArray(),
      };
    }, ct);

  // Einträge entstehen vor der Ausführung; auch abgelehnte Versuche stehen hier.
  public Task<AccessPageDto<AccessActivityDto>> ListActivitiesAsync(
    ulong actor, ulong org, ulong grantId, ulong? beforeId, CancellationToken ct) =>
    ReadAsAdministratorAsync(actor, org, beforeId, async (c, t) =>
    {
      await using (var check = Command(c, t,
        "SELECT 1 FROM organization_access_grants WHERE id = @id AND organization_id = @org;", ("@id", grantId), ("@org", org)))
      {
        if (await check.ExecuteScalarAsync(ct) is null)
          throw new AppException(404, "ACCESS_GRANT_NOT_FOUND", "Der Zugriff wurde nicht gefunden.");
      }

      // audit_logs.created_at steht in der Zeitzone der Datenbanksitzung.
      var activities = new List<AccessActivityDto>();
      await using var select = Command(c, t, $"""
        SELECT a.id, a.action, COALESCE(JSON_VALUE(a.details, '$.route'), ''), a.target_id,
          CONVERT_TZ(a.created_at, @@session.time_zone, '+00:00')
        FROM audit_logs a
        WHERE a.organization_id = @org AND {IsActivity}
          AND JSON_VALUE(a.details, '$.grantId') = @grant
          AND (@before IS NULL OR a.id < @before)
        ORDER BY a.id DESC LIMIT {PageSize + 1};
        """, ("@org", org), ("@grant", IdText(grantId)), ("@before", (object?)beforeId ?? DBNull.Value));
      await using var reader = await select.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
        activities.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1)["OrganizationAccess.".Length..],
          OrganizationAccessPolicy.Area(reader.GetString(2)), reader.IsDBNull(3) ? null : reader.GetString(3),
          Utc(reader.GetDateTime(4))));
      return Page(activities, item => item.Id);
    }, ct);

  // Löscht Zugriffsdaten nach 12 Monaten. Die Fristen rechnen wie die Trigger aus Migration 047 mit SYSDATE;
  // die Uhr läuft bis zum Trigger nur weiter, deshalb lehnt er hier nichts ab. Eine Freigabe bleibt,
  // solange noch ein jüngerer Eintrag auf sie verweist.
  public async Task DeleteExpiredAccessDataAsync(CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await using (var entries = Command(connection, transaction, """
      DELETE FROM audit_logs
      WHERE action LIKE 'OrganizationAccess.%' AND created_at < SYSDATE(6) - INTERVAL 12 MONTH;
      """))
      await entries.ExecuteNonQueryAsync(ct);
    await using (var grants = Command(connection, transaction, """
      DELETE FROM organization_access_grants
      WHERE created_at < SYSDATE(6)
          + INTERVAL TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP(6), UTC_TIMESTAMP(6)) MICROSECOND
          - INTERVAL 12 MONTH
        AND NOT EXISTS (
          SELECT 1 FROM audit_logs a
          WHERE a.organization_id = organization_access_grants.organization_id
            AND a.action LIKE 'OrganizationAccess.%'
            AND JSON_VALUE(a.details, '$.grantId') = CAST(organization_access_grants.id AS CHAR));
      """))
      await grants.ExecuteNonQueryAsync(ct);
    await transaction.CommitAsync(ct);
  }

  // Recht und Daten aus demselben Stand der Datenbank.
  private async Task<T> ReadAsAdministratorAsync<T>(ulong actor, ulong org, ulong? beforeId,
    Func<MySqlConnection, MySqlTransaction, Task<T>> read, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    if (!await OrganizationAccess.IsAdministratorAsync(connection, transaction, actor, org, ct)) throw Denied();
    if (beforeId == 0) throw new AppException(400, "INVALID_CURSOR", "Die angeforderte Seite ist ungültig.");
    var result = await read(connection, transaction);
    await transaction.CommitAsync(ct);
    return result;
  }

  // Eine Abfrage für die ganze Seite.
  private static async Task<Dictionary<string, int>> CountActivitiesAsync(
    MySqlConnection c, MySqlTransaction t, ulong org, AccessHistoryItemDto[] grants, CancellationToken ct)
  {
    var counts = new Dictionary<string, int>(StringComparer.Ordinal);
    if (grants.Length == 0) return counts;
    await using var command = Command(c, t, $"""
      SELECT JSON_VALUE(a.details, '$.grantId') AS grant_id, COUNT(*)
      FROM audit_logs a
      WHERE a.organization_id = @org AND {IsActivity}
        AND JSON_VALUE(a.details, '$.grantId') IN ({string.Join(", ", grants.Select((_, i) => $"@g{i}"))})
      GROUP BY grant_id;
      """, [("@org", org), .. grants.Select((grant, i) => ($"@g{i}", (object)grant.Id))]);
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) counts[reader.GetString(0)] = reader.GetInt32(1);
    return counts;
  }

  private static AccessPageDto<T> Page<T>(List<T> rows, Func<T, string> id)
  {
    var items = rows.Take(PageSize).ToArray();
    return new(items, rows.Count > PageSize ? id(items[^1]) : null);
  }

  private static string IdText(ulong id) => id.ToString(CultureInfo.InvariantCulture);

  private async Task<ulong?> FindOrganizationAsync(string sql, ulong id, CancellationToken ct)
  {
    await using var connection = await databaseService.OpenConnectionAsync(ct);
    await using var command = Command(connection, null, sql, ("@id", id));
    var value = await command.ExecuteScalarAsync(ct);
    return value is null or DBNull ? null : Convert.ToUInt64(value, CultureInfo.InvariantCulture);
  }

  // Die Sperre auf der eigenen users-Zeile reiht gleichzeitige Anfragen (zwei Tabs) hintereinander ein.
  private static async Task LockAdminAsync(MySqlConnection c, MySqlTransaction t, ulong actor, CancellationToken ct)
  {
    await using (var guard = Command(c, t, "SELECT id FROM users WHERE id = @actor FOR UPDATE;", ("@actor", actor)))
      await guard.ExecuteScalarAsync(ct);
    await using var check = Command(c, t, $"SELECT {IsPlatformAdmin};", ("@actor", actor));
    if (!Convert.ToBoolean(await check.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture)) throw Denied();
  }

  private static async Task EndActiveAsync(
    MySqlConnection c, MySqlTransaction t, ulong actor, ulong org, CancellationToken ct)
  {
    var ids = new List<ulong>();
    await using (var select = Command(c, t, $"""
      SELECT id FROM organization_access_grants
      WHERE user_id = @actor AND organization_id = @org AND {IsActiveGrant};
      """, ("@actor", actor), ("@org", org)))
    await using (var reader = await select.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) ids.Add(reader.GetUInt64(0));
    }

    foreach (var id in ids)
    {
      await using (var end = Command(c, t,
        "UPDATE organization_access_grants SET ended_at = UTC_TIMESTAMP(6) WHERE id = @id;", ("@id", id)))
        await end.ExecuteNonQueryAsync(ct);
      await AuditAsync(c, t, actor, org, id, "OrganizationAccess.end", ct);
    }
  }

  // Der Grund bleibt in der Freigabe und wird nicht ins Protokoll kopiert.
  private static async Task AuditAsync(
    MySqlConnection c, MySqlTransaction t, ulong actor, ulong org, ulong grantId, string action, CancellationToken ct)
  {
    var id = grantId.ToString(CultureInfo.InvariantCulture);
    await using var command = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'organization_access_grant', @target, @details);
      """, ("@org", org), ("@actor", actor), ("@action", action), ("@target", id),
      ("@details", JsonSerializer.Serialize(new { grantId = id })));
    await command.ExecuteNonQueryAsync(ct);
  }

  private static async Task<AccessGrantDto[]> ReadGrantsAsync(MySqlCommand command, CancellationToken ct)
  {
    var grants = new List<AccessGrantDto>();
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      grants.Add(new(
        reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
        reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
        reader.GetString(2),
        Utc(reader.GetDateTime(3)),
        Utc(reader.GetDateTime(4)),
        Convert.ToInt32(reader.GetValue(5), CultureInfo.InvariantCulture)));
    return grants.ToArray();
  }

  private static string Utc(DateTime value) =>
    DateTime.SpecifyKind(value, DateTimeKind.Utc).ToString("O", CultureInfo.InvariantCulture);

  private static AppException Denied() => new(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");

  private static MySqlCommand Command(
    MySqlConnection c, MySqlTransaction? t, string sql, params (string Name, object Value)[] parameters)
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }
}
