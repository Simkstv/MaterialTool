using System.Data;
using Backend.DTOs.Settings;
using MySqlConnector;

namespace Backend.Repositories;

// Datenschutz- und Sicherheitshinweis, den Admins je Textfassung einmal bestätigen.
public sealed partial class UserRepository
{
  private const string AdminNoticeKey = "admin-hinweis";

  // Jede Plattformrolle oder Organisations-Admin einer aktiven Organisation.
  private const string NeedsAdminNotice = """
    (EXISTS (SELECT 1 FROM user_platform_roles WHERE user_id = @actor)
     OR EXISTS (
       SELECT 1 FROM organization_member_roles mr
       JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
         AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
       JOIN organization_members m ON m.organization_id = mr.organization_id
         AND m.user_id = mr.user_id AND m.status = 'active'
       JOIN organizations o ON o.id = mr.organization_id AND o.status = 'active'
       WHERE mr.user_id = @actor))
    """;

  // Fehlt der Text, gilt der Hinweis als nicht bestätigt.
  private const string HasAcknowledgedAdminNotice = $"""
    EXISTS (
      SELECT 1 FROM platform_legal_documents d
      JOIN admin_notice_acknowledgements a ON a.revision = d.revision AND a.user_id = @actor
      WHERE d.document_key = '{AdminNoticeKey}')
    """;

  public async Task<bool> AdminNoticeRequiredAsync(ulong actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    return await AdminNoticeRequiredAsync(c, null, actor, ct);
  }

  public async Task<AdminNoticeDto> GetAdminNoticeAsync(ulong actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    // Ein Stand für beide Abfragen, damit Text und Bestätigung zusammenpassen.
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    if (!await NeedsAdminNoticeAsync(c, t, actor, ct)) return new(false, "", 0);
    var required = await AdminNoticeRequiredAsync(c, t, actor, ct);
    var document = await ReadLegalDocumentAsync(c, t, AdminNoticeKey, false, ct);
    await t.CommitAsync(ct);
    return new(required, document.Body, document.Revision);
  }

  public async Task AcknowledgeAdminNoticeAsync(ulong actor, uint? revision, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    if (!await NeedsAdminNoticeAsync(c, t, actor, ct)) throw Denied();
    if (revision is null or 0)
      throw AdminError(400, "INVALID_ADMIN_NOTICE", "Die Fassung des Hinweises fehlt.");

    // Die Zeilensperre hält den Text fest, bis die Bestätigung gespeichert ist.
    var document = await ReadLegalDocumentAsync(c, t, AdminNoticeKey, true, ct);
    if (document.Revision != revision)
      throw AdminError(409, "ADMIN_NOTICE_CHANGED", "Der Hinweis wurde inzwischen geändert. Bitte lies die neue Fassung.");
    await Exec(c, t, """
      INSERT INTO admin_notice_acknowledgements (user_id, revision, acknowledged_at)
      VALUES (@actor, @revision, UTC_TIMESTAMP(6))
      ON DUPLICATE KEY UPDATE user_id = user_id;
      """, ct, ("@actor", actor), ("@revision", document.Revision));
    await t.CommitAsync(ct);
  }

  private static async Task<bool> NeedsAdminNoticeAsync(
    MySqlConnection c, MySqlTransaction? t, ulong actor, CancellationToken ct) =>
    await Number(c, t, $"SELECT {NeedsAdminNotice};", ct, ("@actor", actor)) > 0;

  private static async Task<bool> AdminNoticeRequiredAsync(
    MySqlConnection c, MySqlTransaction? t, ulong actor, CancellationToken ct) =>
    await Number(c, t, $"SELECT {NeedsAdminNotice} AND NOT {HasAcknowledgedAdminNotice};", ct, ("@actor", actor)) > 0;
}
