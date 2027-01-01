using System.Globalization;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Services;

// Lesende Endpunkte ohne festes Modul: aktive Organisation und aktive Mitgliedschaft.
internal static class OrganizationAccess
{
  // Liefert die abgeschalteten Module der Organisation.
  internal static async Task<int> RequireMemberAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      SELECT o.disabled_modules, EXISTS (
        SELECT 1 FROM organization_members m
        JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
        WHERE m.organization_id = o.id AND m.user_id = @actor AND m.status = 'active'
      )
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
}
