using System.Security.Cryptography;
using Backend.DTOs.Scanner;
using MySqlConnector;

namespace Backend.Services;

// Hält Mängel aus dem Scanner und ihren Logbucheintrag zusammen: Beide werden gemeinsam angelegt, behoben und entfernt.
internal static class DamageLogbook
{
  private const int MaxBodyLength = 2000;

  // Ohne Migration 046 fehlen die Spalten. Der Scanner arbeitet dann wie bisher ohne Logbucheintrag.
  internal static Task<bool> IsAvailableAsync(MySqlConnection c, MySqlTransaction t, CancellationToken ct) =>
    MaterialBookingLog.HasColumnAsync(c, t, "material_log_entries", "damage_report_id", ct);

  internal static async Task CreateAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, uint materialId, ulong actorId,
    ulong? actionId, ulong? returnId, ulong? damageId, string status, string description,
    ValidatedDamagePhoto? photo, CancellationToken ct
  )
  {
    if (!await IsAvailableAsync(c, t, ct)) return;

    // Das Logbuch kennt nur zwei Schweregrade. Andere Zustände stehen deshalb im Text.
    var hasSeverity = status is "Beschädigt" or "Defekt";
    var body = hasSeverity && description.Length > 0
      ? description
      : string.Join(" · ", new[] { status, description }.Where(part => part.Length > 0));
    if (body.Length > MaxBodyLength) body = body[..(MaxBodyLength - 1)].TrimEnd() + "…";

    ulong entryId;
    await using (var cmd = Command(c, t, """
      INSERT INTO material_log_entries
        (organization_id, material_id, author_user_id, action_id, damage_report_id, material_return_id,
         entry_type, material_status, body, is_pinned)
      VALUES
        (@org, @material, @actor, @action, @damage, @return, 'issue', @status, @body, TRUE);
      """,
      ("@org", orgId), ("@material", materialId), ("@actor", actorId),
      ("@action", actionId), ("@damage", damageId), ("@return", returnId),
      ("@status", hasSeverity ? status : null), ("@body", body)))
    {
      await cmd.ExecuteNonQueryAsync(ct);
      entryId = checked((ulong)cmd.LastInsertedId);
    }

    if (photo is null) return;
    await using var photoCmd = Command(c, t, """
      INSERT INTO material_log_photos
        (organization_id, log_entry_id, uploaded_by_user_id, file_name, content_type, byte_size, sha256_hex, content)
      VALUES (@org, @entry, @actor, @name, @type, @size, @hash, @content);
      """,
      ("@org", orgId), ("@entry", entryId), ("@actor", actorId),
      ("@name", photo.FileName), ("@type", photo.ContentType), ("@size", photo.Content.Length),
      ("@hash", Convert.ToHexString(SHA256.HashData(photo.Content)).ToLowerInvariant()), ("@content", photo.Content));
    await photoCmd.ExecuteNonQueryAsync(ct);
  }

  // Schadensübersicht -> Logbuch
  internal static async Task SetEntryResolvedAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong damageId, bool resolved, CancellationToken ct
  )
  {
    if (!await IsAvailableAsync(c, t, ct)) return;
    await using var cmd = Command(c, t, """
      UPDATE material_log_entries
      SET is_resolved = @resolved,
          resolved_at = IF(@resolved, CURRENT_TIMESTAMP(6), NULL),
          is_pinned = NOT @resolved,
          revision = revision + 1
      WHERE organization_id = @org AND damage_report_id = @damage
        AND is_resolved <> @resolved AND archived_at IS NULL;
      """, ("@org", orgId), ("@damage", damageId), ("@resolved", resolved));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  internal static async Task ArchiveEntriesAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong? damageId, ulong? returnId, CancellationToken ct
  )
  {
    if (!await IsAvailableAsync(c, t, ct)) return;
    await using var cmd = Command(c, t, """
      UPDATE material_log_entries
      SET archived_at = CURRENT_TIMESTAMP(6), is_pinned = FALSE, revision = revision + 1
      WHERE organization_id = @org AND archived_at IS NULL
        AND (damage_report_id = @damage OR material_return_id = @return);
      """, ("@org", orgId), ("@damage", damageId), ("@return", returnId));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  // Logbuch -> Schadensübersicht
  internal static async Task SetReportResolvedAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong damageId, ulong actorId, bool resolved, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      UPDATE damage_reports
      SET repair_status = IF(@resolved, 'resolved', 'open'),
          resolution_note = NULL,
          resolved_by_user_id = IF(@resolved, @actor, NULL),
          resolved_at = IF(@resolved, CURRENT_TIMESTAMP(6), NULL),
          revision = revision + 1
      WHERE organization_id = @org AND id = @damage AND archived_at IS NULL
        AND (repair_status = 'resolved') <> @resolved;
      """, ("@org", orgId), ("@damage", damageId), ("@actor", actorId), ("@resolved", resolved));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  internal static async Task ArchiveReportAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong damageId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      UPDATE damage_reports
      SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
      WHERE organization_id = @org AND id = @damage AND archived_at IS NULL;
      """, ("@org", orgId), ("@damage", damageId));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  internal static async Task<(bool FromScanner, ulong? DamageId)> ReadLinkAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong entryId, CancellationToken ct
  )
  {
    if (!await IsAvailableAsync(c, t, ct)) return (false, null);
    await using var cmd = Command(c, t, """
      SELECT damage_report_id, material_return_id FROM material_log_entries
      WHERE organization_id = @org AND id = @entry;
      """, ("@org", orgId), ("@entry", entryId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct)) return (false, null);
    ulong? damageId = reader.IsDBNull(0) ? null : reader.GetUInt64(0);
    return (damageId.HasValue || !reader.IsDBNull(1), damageId);
  }

  // Zustand des neuesten offenen Mangels ohne Schweregrad, z. B. „Leer“ oder „Überprüfen“.
  internal static async Task<string?> ReadOpenStatusWithoutSeverityAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, uint materialId, CancellationToken ct
  )
  {
    if (!await IsAvailableAsync(c, t, ct)) return null;
    await using var cmd = Command(c, t, """
      SELECT COALESCE(d.material_status, r.status)
      FROM material_log_entries l
      LEFT JOIN damage_reports d ON d.organization_id = l.organization_id AND d.id = l.damage_report_id
      LEFT JOIN material_returns r ON r.organization_id = l.organization_id AND r.id = l.material_return_id
      WHERE l.organization_id = @org AND l.material_id = @material
        AND l.entry_type = 'issue' AND l.material_status IS NULL
        AND l.is_resolved = FALSE AND l.archived_at IS NULL
      ORDER BY l.id DESC;
      """, ("@org", orgId), ("@material", materialId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      if (!reader.IsDBNull(0) && ScannerDamageValidation.IssueMaterialStatuses.Contains(reader.GetString(0)))
        return reader.GetString(0);
    }
    return null;
  }

  private static MySqlCommand Command(
    MySqlConnection c, MySqlTransaction t, string sql, params (string Name, object? Value)[] parameters
  )
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
    return command;
  }
}
