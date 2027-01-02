using System.Data;
using Backend.DTOs.Settings;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // Muss zu app/services/platformContentApi.ts passen.
  private const int LegalBodyMaxLength = 60000;
  private static readonly string[] LegalDocumentKeys = ["datenschutz", "nutzungsbedingungen", "impressum"];
  // Der Hinweis für Admins wird hier mitgepflegt, ist aber nicht öffentlich.
  private static readonly string[] EditableLegalDocumentKeys = [.. LegalDocumentKeys, AdminNoticeKey];

  private static DateTime? UtcOrNull(MySqlDataReader r, int ordinal) =>
    r.IsDBNull(ordinal) ? null : DateTime.SpecifyKind(r.GetDateTime(ordinal), DateTimeKind.Utc);

  private static void RequireLegalKey(string key, string[] allowed)
  {
    if (!allowed.Contains(key, StringComparer.Ordinal))
      throw AdminError(404, "LEGAL_DOCUMENT_NOT_FOUND", "Der Rechtstext wurde nicht gefunden.");
  }

  private static async Task<ProgramDataDto> ReadProgramDataAsync(
    MySqlConnection c, MySqlTransaction? t, bool lockRow, CancellationToken ct)
  {
    const string sql = """
      SELECT program_name, program_description, program_version, program_developer, revision, updated_at
      FROM platform_program_data WHERE id = 1
      """;
    await using var cmd = Cmd(c, t, sql + (lockRow ? " FOR UPDATE;" : ";"));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct))
      throw AdminError(503, "PROGRAM_DATA_MISSING", "Die Programmdaten sind derzeit nicht verfügbar.");
    return new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetUInt32(4), UtcOrNull(r, 5));
  }

  private static async Task<LegalDocumentDto> ReadLegalDocumentAsync(
    MySqlConnection c, MySqlTransaction? t, string key, bool lockRow, CancellationToken ct)
  {
    const string sql = "SELECT document_key, body, revision, updated_at FROM platform_legal_documents WHERE document_key = @key";
    await using var cmd = Cmd(c, t, sql + (lockRow ? " FOR UPDATE;" : ";"), ("@key", key));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct))
      throw AdminError(503, "LEGAL_DOCUMENT_MISSING", "Der Rechtstext ist derzeit nicht verfügbar.");
    return new(r.GetString(0), r.GetString(1), r.GetUInt32(2), UtcOrNull(r, 3));
  }

  public async Task<PublicProgramDataDto> GetPublicProgramDataAsync(CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    var data = await ReadProgramDataAsync(c, null, false, ct);
    return new(data.Name, data.Description, data.Version, data.Developer);
  }

  public async Task<PublicLegalDocumentDto> GetPublicLegalDocumentAsync(string key, CancellationToken ct)
  {
    RequireLegalKey(key, LegalDocumentKeys);
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    var document = await ReadLegalDocumentAsync(c, null, key, false, ct);
    return new(document.Key, document.Body, document.UpdatedAt);
  }

  public async Task<PlatformContentDto> GetPlatformContentAsync(ulong actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    await RequirePlatformSettingsPermission(c, t, actor, false, ct);
    var programData = await ReadProgramDataAsync(c, t, false, ct);
    var documents = new List<LegalDocumentDto>();
    foreach (var key in EditableLegalDocumentKeys)
      documents.Add(await ReadLegalDocumentAsync(c, t, key, false, ct));
    await t.CommitAsync(ct);
    return new(programData, documents);
  }

  public async Task<ProgramDataDto> UpdateProgramDataAsync(
    ulong actor, UpdateProgramDataRequest request, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await RequirePlatformContentWriteAsync(c, t, actor, ct);

    static bool Valid(string? value, int max) =>
      value is not null && value.Length <= max && !value.Any(char.IsControl);
    if (!Valid(request.Name, 60) || string.IsNullOrWhiteSpace(request.Name)
        || !Valid(request.Description, 200) || !Valid(request.Version, 40) || !Valid(request.Developer, 120)
        || request.ExpectedRevision is null or 0)
      throw AdminError(400, "INVALID_PROGRAM_DATA", "Bitte überprüfe die Programmdaten.");
    var name = request.Name!.Trim();
    var description = request.Description!.Trim();
    var version = request.Version!.Trim();
    var developer = request.Developer!.Trim();

    var current = await ReadProgramDataAsync(c, t, true, ct);
    RequireContentRevision(current.Revision, request.ExpectedRevision.Value);
    if (current.Name == name && current.Description == description
        && current.Version == version && current.Developer == developer)
    {
      await t.CommitAsync(ct);
      return current;
    }
    await Exec(c, t, """
      UPDATE platform_program_data SET program_name = @name, program_description = @description,
        program_version = @version, program_developer = @developer,
        revision = revision + 1, updated_at = UTC_TIMESTAMP(6)
      WHERE id = 1 AND revision = @expected;
      """, ct, ("@name", name), ("@description", description), ("@version", version),
      ("@developer", developer), ("@expected", current.Revision));
    await AuditPlatformContentAsync(c, t, actor, "program-data", ct);
    var result = await ReadProgramDataAsync(c, t, false, ct);
    await t.CommitAsync(ct);
    return result;
  }

  public async Task<LegalDocumentDto> UpdateLegalDocumentAsync(
    ulong actor, string key, UpdateLegalDocumentRequest request, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await RequirePlatformContentWriteAsync(c, t, actor, ct);
    RequireLegalKey(key, EditableLegalDocumentKeys);

    // Reiner Text: Das Frontend rendert die Auszeichnung ohne HTML.
    var body = request.Body?.Replace("\r\n", "\n").Replace('\r', '\n').Trim();
    if (string.IsNullOrEmpty(body) || body.Length > LegalBodyMaxLength
        || body.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\t'))
        || request.ExpectedRevision is null or 0)
      throw AdminError(400, "INVALID_LEGAL_DOCUMENT",
        "Bitte überprüfe den Text. Er darf nicht leer sein und höchstens 60.000 Zeichen enthalten.");

    var current = await ReadLegalDocumentAsync(c, t, key, true, ct);
    RequireContentRevision(current.Revision, request.ExpectedRevision.Value);
    if (current.Body == body)
    {
      await t.CommitAsync(ct);
      return current;
    }
    await Exec(c, t, """
      UPDATE platform_legal_documents SET body = @body,
        revision = revision + 1, updated_at = UTC_TIMESTAMP(6)
      WHERE document_key = @key AND revision = @expected;
      """, ct, ("@body", body), ("@key", key), ("@expected", current.Revision));
    await AuditPlatformContentAsync(c, t, actor, key, ct);
    var result = await ReadLegalDocumentAsync(c, t, key, false, ct);
    await t.CommitAsync(ct);
    return result;
  }

  private static async Task RequirePlatformContentWriteAsync(
    MySqlConnection c, MySqlTransaction t, ulong actor, CancellationToken ct)
  {
    // Serialize with the existing admin role/membership mutation protocol.
    await using (var guard = Cmd(c, t,
      "SELECT id FROM platform_roles WHERE role_key='PlatformAdmin' AND is_system=1 FOR UPDATE;"))
    {
      if (await guard.ExecuteScalarAsync(ct) is null)
        throw AdminError(503, "ADMIN_ROLE_MISSING", "Die Administratorrolle fehlt.");
    }
    await RequirePlatformSettingsPermission(c, t, actor, true, ct);
  }

  private static void RequireContentRevision(uint current, uint expected)
  {
    if (current != expected || current == uint.MaxValue)
      throw AdminError(409, "PLATFORM_CONTENT_CONFLICT",
        "Der Inhalt wurde zwischenzeitlich geändert. Kopiere deine Änderungen und lade ihn neu.");
  }

  // Only records which content changed, never the text itself.
  private static Task AuditPlatformContentAsync(
    MySqlConnection c, MySqlTransaction t, ulong actor, string key, CancellationToken ct) =>
    Exec(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (NULL, @actor, 'Platform.content.update', 'platform_content', @key);
      """, ct, ("@actor", actor), ("@key", key));
}
