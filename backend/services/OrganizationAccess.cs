using System.Globalization;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Services;

// Zutritt der handelnden Person zu einer Organisation.
internal static class OrganizationAccess
{
  // Aktive Mitgliedschaft eines aktiven Kontos. Erwartet @org und @actor.
  private const string IsMember = """
    EXISTS (
      SELECT 1 FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org AND m.user_id = @actor AND m.status = 'active')
    """;

  // Mitgliedschaft oder laufende Freigabe (Sicht aus Migration 048). Nur für die handelnde Person:
  // Wer andere auflistet, zählt oder zuweist, fragt weiter organization_members. Erwartet @org und @actor.
  internal const string MayEnter = $"""
    ({IsMember} OR EXISTS (
      SELECT 1 FROM active_organization_access ta WHERE ta.organization_id = @org AND ta.user_id = @actor))
    """;

  // Nur echte Mitglieder; eine Freigabe genügt nicht.
  internal static async Task<bool> IsMemberAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand($"SELECT {IsMember};", c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@actor", actorId);
    return Convert.ToBoolean(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }

  // Lesende Endpunkte ohne festes Modul: aktive Organisation und Zutritt.
  // Liefert die abgeschalteten Module der Organisation.
  internal static async Task<int> RequireMemberAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand($"""
      SELECT o.disabled_modules, {MayEnter}
      FROM organizations o
      WHERE o.id = @org AND o.status = 'active';
      """, c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@actor", actorId);
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "ORGANIZATION_NOT_FOUND", "Die Organisation wurde nicht gefunden.");
    if (!Convert.ToBoolean(reader.GetValue(1), CultureInfo.InvariantCulture))
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine aktive Mitgliedschaft in dieser Organisation.");
    return Convert.ToInt32(reader.GetValue(0), CultureInfo.InvariantCulture);
  }

  // Allein die Systemrolle in genau dieser Organisation zählt, kein Einzelrecht, keine Plattformrolle
  // und keine Freigabe: Historie und Meldungen über Zugriffe sehen nur echte Organisations-Admins.
  internal static async Task<bool> IsAdministratorAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      SELECT EXISTS (
        SELECT 1 FROM organization_members m
        JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
        JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
        JOIN organization_member_roles mr ON mr.organization_id = m.organization_id AND mr.user_id = m.user_id
        JOIN roles r ON r.id = mr.role_id AND r.organization_id = m.organization_id
          AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
        WHERE m.organization_id = @org AND m.user_id = @actor AND m.status = 'active'
      );
      """, c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@actor", actorId);
    return Convert.ToBoolean(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
  }
}
