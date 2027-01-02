using Backend.Data;
using Backend.Repositories;
using Backend.Services;
using Microsoft.Extensions.Configuration;
using MySqlConnector;

namespace OrganizationAccessSmoke;

internal static partial class Smoke
{
  private static async Task CheckSchemaAsync()
  {
    const string notice = "FROM platform_legal_documents WHERE document_key = 'admin-hinweis'";
    Equal("1", await ScalarAsync($"SELECT revision {notice}"), "Hinweistext vorhanden");
    Equal(true, (await ScalarAsync($"SELECT body {notice}")).StartsWith("> Vorläufiger Entwurf – vor dem", StringComparison.Ordinal),
      "Hinweistext in UTF-8");
    await RejectedAsync("INSERT INTO platform_legal_documents (document_key, body) VALUES ('sonstiges', 'x')",
      "unbekannter Rechtstext", "23000");

    // Erneutes Einspielen darf nicht scheitern und keinen gepflegten Text überschreiben.
    await ExecuteAsync("UPDATE platform_legal_documents SET body = 'gepflegt' WHERE document_key = 'admin-hinweis'");
    foreach (var file in new[] { "046_security_access.sql", "047_damage_log_entries.sql", "048_temporary_organization_access.sql" })
      await TestDatabase.ImportAsync(connectionString, Path.Combine(TestDatabase.FindSqlDirectory(), "migrations", file));
    Equal("gepflegt", await ScalarAsync($"SELECT body {notice}"), "Migration wiederholbar");

    var user = await InsertUserAsync("notice@example.org");
    var acknowledge = $"INSERT INTO admin_notice_acknowledgements (user_id, revision, acknowledged_at) VALUES ({user}, 1, UTC_TIMESTAMP(6))";
    await AllowedAsync(acknowledge, "Bestätigung anlegen");
    await RejectedAsync(acknowledge, "Bestätigung nur einmal je Fassung", "23000");
  }

  private static async Task CheckAuditProtectionAsync()
  {
    var fresh = await InsertAuditAsync("User.edit", "0 DAY");
    await RejectedAsync($"UPDATE audit_logs SET action = 'x' WHERE id = {fresh}", "Protokoll ändern");
    await RejectedAsync($"UPDATE audit_logs SET action = UPPER(action) WHERE id = {fresh}", "nur Groß-/Kleinschreibung ändern");
    await RejectedAsync($"DELETE FROM audit_logs WHERE id = {fresh}", "neuen Eintrag löschen");

    // IP-Löschung: nur details, nur fehlgeschlagene Logins ohne Organisation, erst nach 30 Tagen.
    var expired = await InsertAuditAsync("Auth.login.failed", "31 DAY");
    var recent = await InsertAuditAsync("Auth.login.failed", "1 DAY");
    await RejectedAsync($"UPDATE audit_logs SET details = NULL WHERE id = {recent}", "IP nach 1 Tag löschen");
    await RejectedAsync($"UPDATE audit_logs SET details = '{{}}' WHERE id = {expired}", "IP ersetzen statt löschen");
    foreach (var change in new[]
    {
      "id = id + 1000", "organization_id = 1", "actor_user_id = 1", "action = 'Auth.login.throttled'",
      "target_type = 'x'", "target_id = '2'", "target_id = CONCAT(target_id, ' ')", "created_at = CURRENT_TIMESTAMP(6)",
    })
      await RejectedAsync($"UPDATE audit_logs SET details = NULL, {change} WHERE id = {expired}", $"IP-Löschung mit {change}");
    await AllowedAsync($"UPDATE audit_logs SET details = NULL WHERE id = {expired}", "IP nach 31 Tagen löschen");

    var other = await InsertAuditAsync("User.edit", "31 DAY");
    await RejectedAsync($"UPDATE audit_logs SET details = NULL WHERE id = {other}", "Details anderer Einträge löschen");
    var organization = await InsertOrganizationAsync("protokoll");
    var scoped = await InsertAuditAsync("Auth.login.failed", "31 DAY", organization);
    await RejectedAsync($"UPDATE audit_logs SET details = NULL WHERE id = {scoped}", "Details mit Organisation löschen");

    // Der vorhandene Job läuft unverändert durch.
    await InsertAuditAsync("Auth.login.failed", "31 DAY");
    await InsertAuditAsync("Auth.login.throttled", "31 DAY");
    var configuration = new ConfigurationBuilder()
      .AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:MaterialTool"] = connectionString })
      .Build();
    var repository = new AuditLogRepository(new DatabaseService(new Database(configuration)));
    Equal(2, await repository.DeleteExpiredClientIpsAsync(30), "IP-Aufbewahrungsjob");

    var old = await InsertAuditAsync("OrganizationAccess.read", "13 MONTH");
    var younger = await InsertAuditAsync("OrganizationAccess.read", "11 MONTH");
    var edit = await InsertAuditAsync("User.edit", "13 MONTH");
    await AllowedAsync($"DELETE FROM audit_logs WHERE id = {old}", "Zugriff nach 13 Monaten löschen");
    await RejectedAsync($"DELETE FROM audit_logs WHERE id = {younger}", "Zugriff nach 11 Monaten löschen");
    await RejectedAsync($"DELETE FROM audit_logs WHERE id = {edit}", "anderen Eintrag nach 13 Monaten löschen");
  }

  private static async Task CheckGrantProtectionAsync()
  {
    var user = await InsertUserAsync("grant@example.org");
    var otherUser = await InsertUserAsync("other@example.org");
    var organization = await InsertOrganizationAsync("freigabe");
    var otherOrganization = await InsertOrganizationAsync("andere");

    Task<ulong> Grant(string age) => InsertAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES ({organization}, {user}, 'Rückfrage zum Lager',
        UTC_TIMESTAMP(6) - INTERVAL {age}, UTC_TIMESTAMP(6) - INTERVAL {age} + INTERVAL 30 MINUTE)
      """);

    var open = await Grant("0 DAY");
    foreach (var change in new[]
    {
      "id = id + 1000", $"organization_id = {otherOrganization}", $"user_id = {otherUser}",
      "reason = 'Anderer Grund hier'", "reason = UPPER(reason)", "reason = CONCAT(reason, ' ')",
      "created_at = created_at - INTERVAL 13 MONTH", "expires_at = expires_at + INTERVAL 1 HOUR",
    })
    {
      await RejectedAsync($"UPDATE organization_access_grants SET {change} WHERE id = {open}", $"Freigabe: {change}");
      await RejectedAsync($"UPDATE organization_access_grants SET ended_at = UTC_TIMESTAMP(6), {change} WHERE id = {open}",
        $"Freigabe beenden mit {change}");
    }

    await AllowedAsync($"UPDATE organization_access_grants SET ended_at = UTC_TIMESTAMP(6) WHERE id = {open}", "Freigabe beenden");
    await RejectedAsync($"UPDATE organization_access_grants SET ended_at = ended_at + INTERVAL 1 HOUR WHERE id = {open}", "Ende verschieben");
    await RejectedAsync($"UPDATE organization_access_grants SET ended_at = NULL WHERE id = {open}", "Ende entfernen");

    await RejectedAsync($"DELETE FROM organization_access_grants WHERE id = {open}", "neue Freigabe löschen");
    var younger = await Grant("11 MONTH");
    await RejectedAsync($"DELETE FROM organization_access_grants WHERE id = {younger}", "Freigabe nach 11 Monaten löschen");
    var old = await Grant("13 MONTH");
    await AllowedAsync($"DELETE FROM organization_access_grants WHERE id = {old}", "Freigabe nach 13 Monaten löschen");

    await CheckSessionClockAsync(user, organization);
  }

  // Die Sitzung darf ihre eigene Uhr verstellen, die Fristen dürfen dem nicht folgen.
  private static async Task CheckSessionClockAsync(ulong user, ulong organization)
  {
    // Ohne Pooling, damit weder Uhr noch Zeitzone an andere Prüfungen weitergereicht werden.
    var builder = new MySqlConnectionStringBuilder(connectionString) { Pooling = false };
    await using var session = new MySqlConnection(builder.ConnectionString);
    await session.OpenAsync();

    async Task<string> RunAsync(string sql)
    {
      try
      {
        await using var command = new MySqlCommand(sql, session);
        return $"{await command.ExecuteNonQueryAsync()} Zeile(n)";
      }
      catch (MySqlException exception)
      {
        return $"SQLSTATE {exception.SqlState}";
      }
    }

    Task<ulong> Grant(string age) => InsertAsync($"""
      INSERT INTO organization_access_grants (organization_id, user_id, reason, created_at, expires_at)
      VALUES ({organization}, {user}, 'Rückfrage zum Lager',
        UTC_TIMESTAMP(6) - {age}, UTC_TIMESTAMP(6) - {age} + INTERVAL 30 MINUTE)
      """);

    var freshLogin = await InsertAuditAsync("Auth.login.failed", "0 DAY");
    var freshAccess = await InsertAuditAsync("OrganizationAccess.read", "0 DAY");
    var freshGrant = await Grant("INTERVAL 0 DAY");
    var oldLogin = await InsertAuditAsync("Auth.login.failed", "31 DAY");
    var oldAccess = await InsertAuditAsync("OrganizationAccess.read", "13 MONTH");
    var oldGrant = await Grant("INTERVAL 13 MONTH");

    await RunAsync("SET timestamp = UNIX_TIMESTAMP('2040-01-01')");
    Equal("SQLSTATE 45000", await RunAsync($"UPDATE audit_logs SET details = NULL WHERE id = {freshLogin}"),
      "verstellte Uhr: frische IP löschen");
    Equal("SQLSTATE 45000", await RunAsync($"DELETE FROM audit_logs WHERE id = {freshAccess}"),
      "verstellte Uhr: neuen Zugriff löschen");
    Equal("SQLSTATE 45000", await RunAsync($"DELETE FROM organization_access_grants WHERE id = {freshGrant}"),
      "verstellte Uhr: neue Freigabe löschen");
    Equal("1 Zeile(n)", await RunAsync($"UPDATE audit_logs SET details = NULL WHERE id = {oldLogin}"),
      "verstellte Uhr: alte IP löschen");
    Equal("1 Zeile(n)", await RunAsync($"DELETE FROM audit_logs WHERE id = {oldAccess}"),
      "verstellte Uhr: alten Zugriff löschen");
    Equal("1 Zeile(n)", await RunAsync($"DELETE FROM organization_access_grants WHERE id = {oldGrant}"),
      "verstellte Uhr: alte Freigabe löschen");
    await RunAsync("SET timestamp = DEFAULT");

    // Freigaben stehen in UTC: Die Zeitzone der Sitzung verschiebt ihre Frist nicht.
    foreach (var zone in new[] { "+13:00", "-12:00" })
    {
      var younger = await Grant("INTERVAL 12 MONTH + INTERVAL 1 HOUR");
      var older = await Grant("INTERVAL 12 MONTH - INTERVAL 1 HOUR");
      await RunAsync($"SET time_zone = '{zone}'");
      Equal("SQLSTATE 45000", await RunAsync($"DELETE FROM organization_access_grants WHERE id = {younger}"),
        $"Zeitzone {zone}: kurz vor 12 Monaten");
      Equal("1 Zeile(n)", await RunAsync($"DELETE FROM organization_access_grants WHERE id = {older}"),
        $"Zeitzone {zone}: kurz nach 12 Monaten");
    }
  }

  private static Task<ulong> InsertUserAsync(string email) => InsertAsync(
    $"INSERT INTO users (firstname, lastname, email, password_hash) VALUES ('Test', 'Person', '{email}', 'x')");

  private static Task<ulong> InsertOrganizationAsync(string name) => InsertAsync(
    $"INSERT INTO organizations (name, slug) VALUES ('{name}', '{name}')");

  private static Task<ulong> InsertAuditAsync(string action, string age, ulong? organization = null) => InsertAsync($$"""
    INSERT INTO audit_logs (organization_id, action, target_type, target_id, details, created_at)
    VALUES ({{organization?.ToString() ?? "NULL"}}, '{{action}}', 'user', '1', '{"clientIp":"192.0.2.1"}',
      CURRENT_TIMESTAMP(6) - INTERVAL {{age}})
    """);
}
