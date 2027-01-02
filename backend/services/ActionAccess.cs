using System.Globalization;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Services;

// Zentrale Regel, wer in einer Aktion mitarbeitet: Ersteller, AK-Mitglieder und eingetragene
// Teilnehmende sowie Organisations- und Plattformadministratoren. Alle anderen lesen nur mit;
// Teilnehmendenliste, Anhänge, Notizen und Adresse bekommen sie nicht.
// Mitgliedschaft oder temporären Zugriff prüft immer der Aufrufer; eine Freigabe hat nur, wer Plattformadministrator ist.
internal static class ActionAccess
{
  // Gehört selbst zur Aktion, ohne den Zugang über Admin-Rollen.
  // Erwartet den Alias a für actions und den Parameter @actor.
  internal const string InvolvedPredicate = """
    COALESCE(
      a.created_by_user_id = @actor
      OR EXISTS (
        SELECT 1 FROM action_workgroup_members acc_wm
        JOIN action_workgroups acc_w ON acc_w.organization_id = acc_wm.organization_id
          AND acc_w.action_id = acc_wm.action_id AND acc_w.id = acc_wm.workgroup_id
          AND acc_w.archived_at IS NULL
        WHERE acc_wm.organization_id = a.organization_id
          AND acc_wm.action_id = a.id AND acc_wm.user_id = @actor
      )
      OR JSON_SEARCH(a.participants_json, 'one', CAST(@actor AS CHAR), NULL, '$[*].userId') IS NOT NULL
    , 0)
    """;

  // Erwartet den Alias a für actions und den Parameter @actor.
  internal const string Predicate = $"""
    COALESCE(
      {InvolvedPredicate}
      OR EXISTS (
        SELECT 1 FROM organization_member_roles acc_mr
        JOIN roles acc_r ON acc_r.id = acc_mr.role_id AND acc_r.organization_id = acc_mr.organization_id
        WHERE acc_mr.organization_id = a.organization_id AND acc_mr.user_id = @actor
          AND acc_r.role_key = 'OrganizationAdmin' AND acc_r.is_system = 1
      )
      OR EXISTS (
        SELECT 1 FROM user_platform_roles acc_pr
        JOIN platform_roles acc_p ON acc_p.id = acc_pr.role_id
        WHERE acc_pr.user_id = @actor AND acc_p.role_key = 'PlatformAdmin' AND acc_p.is_system = 1
      ), 0)
    """;

  // null: Die Aktion gibt es in dieser Organisation nicht.
  internal static async Task<bool?> CanAccessAsync(
    MySqlConnection c, MySqlTransaction? t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand($"""
      SELECT {Predicate} FROM actions a
      WHERE a.organization_id = @org AND a.id = @action;
      """, c, t);
    cmd.Parameters.AddWithValue("@actor", actorId);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@action", actionId);
    var value = await cmd.ExecuteScalarAsync(ct);
    return value is null or DBNull ? null : Convert.ToInt32(value, CultureInfo.InvariantCulture) == 1;
  }

  internal static async Task RequireAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var access = await CanAccessAsync(c, t, actorId, orgId, actionId, ct);
    if (access is null)
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
    if (access is false) throw AccessRequired();
  }

  // Lesen dürfen alle Mitglieder. false: nur lesen. Archivierte Aktionen bleiben für sie verborgen.
  internal static async Task<bool> RequireReadableAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var access = await CanAccessAsync(c, t, actorId, orgId, actionId, ct);
    if (access is true) return true;
    if (access is null || await IsArchivedAsync(c, t, orgId, actionId, ct))
      throw new AppException(404, "ACTION_NOT_FOUND", "Die Aktion wurde nicht gefunden.");
    return false;
  }

  private static async Task<bool> IsArchivedAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      SELECT archived_at IS NOT NULL FROM actions WHERE organization_id = @org AND id = @action;
      """, c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@action", actionId);
    return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) == 1;
  }

  // Einkaufslisten verweisen über einen Textschlüssel. Schlüssel ohne passende Aktion bleiben erlaubt.
  internal static async Task RequireForKeyAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, string actionKey, CancellationToken ct
  )
  {
    if (!ulong.TryParse(actionKey, NumberStyles.None, CultureInfo.InvariantCulture, out var actionId)) return;
    if (await CanAccessAsync(c, t, actorId, orgId, actionId, ct) is false) throw AccessRequired();
  }

  internal static async Task RequireReadableForKeyAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, string actionKey, CancellationToken ct
  )
  {
    if (!ulong.TryParse(actionKey, NumberStyles.None, CultureInfo.InvariantCulture, out var actionId)) return;
    if (await CanAccessAsync(c, t, actorId, orgId, actionId, ct) is false)
      await RequireReadableAsync(c, t, actorId, orgId, actionId, ct);
  }

  internal static async Task<HashSet<ulong>> LoadLockedIdsAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand($"""
      SELECT a.id FROM actions a
      WHERE a.organization_id = @org AND NOT {Predicate};
      """, c, t);
    cmd.Parameters.AddWithValue("@actor", actorId);
    cmd.Parameters.AddWithValue("@org", orgId);
    var ids = new HashSet<ulong>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) ids.Add(reader.GetUInt64(0));
    return ids;
  }

  private static AppException AccessRequired() =>
    new(403, "ACTION_ACCESS_REQUIRED", "Du bist noch nicht Teil dieser Aktion. Frag den Beitritt an oder nutze den Code der AK-Leitung.");
}
