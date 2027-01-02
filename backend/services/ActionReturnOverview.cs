using System.Globalization;
using Backend.DTOs.Scanner;
using MySqlConnector;

namespace Backend.Services;

// Ein gebuchtes Material einer laufenden oder beendeten Aktion. Returned gilt nur für diese Aktion.
internal sealed record ActionReturnRow(
  ulong ActionId,
  string Title,
  string Icon,
  string Color,
  bool CanAccess,
  uint MaterialId,
  string Name,
  string Category,
  string Location,
  bool Returned,
  bool ReturnedRecently
);

// Zentrale Regel, welches Material bei einer Aktion noch fehlt. „Unterwegs“ wird immer aus Aktion,
// Buchungen und Rückgaben berechnet und nirgends gespeichert.
internal static class ActionReturnOverview
{
  // Gebucht ist Material über die Materialliste, eine Gruppe oder einen Planerblock, jedes zählt einmal.
  // Eine Aktion läuft ab dem ersten Tag und bis jemand „Material zurückbringen“ abhakt.
  // Bei Korrekturen bleibt die Aktion erhalten, deshalb genügt irgendeine Rückgabe.
  private const string Sql = $"""
    SELECT a.id, a.title, a.icon, a.color, {ActionAccess.Predicate},
           m.id, m.name, m.category, m.location,
           MAX(r.id) IS NOT NULL,
           COALESCE(MAX(r.returned_at) >= CURRENT_TIMESTAMP(6) - INTERVAL 12 HOUR, 0)
    FROM actions a
    JOIN (
      SELECT i.action_id, i.material_id
      FROM action_material_items i
      WHERE i.organization_id = @org AND i.material_id IS NOT NULL AND i.archived_at IS NULL
      UNION
      SELECT i.action_id, gi.material_id
      FROM action_material_items i
      JOIN material_groups g ON g.organization_id = i.organization_id AND g.id = i.group_id AND g.archived_at IS NULL
      JOIN material_group_items gi ON gi.organization_id = g.organization_id AND gi.group_id = g.id
      WHERE i.organization_id = @org AND i.archived_at IS NULL
      UNION
      SELECT b.action_id, bm.material_id
      FROM action_planner_block_materials bm
      JOIN action_planner_blocks b ON b.organization_id = bm.organization_id AND b.id = bm.block_id AND b.archived_at IS NULL
      JOIN actions pa ON pa.organization_id = b.organization_id AND pa.id = b.action_id AND pa.module_planner = 1
      WHERE bm.organization_id = @org
    ) booked ON booked.action_id = a.id
    JOIN materials m ON m.organization_id = a.organization_id AND m.id = booked.material_id AND m.archived_at IS NULL
    LEFT JOIN material_returns r ON r.organization_id = a.organization_id
      AND r.material_id = m.id AND r.action_id = a.id AND r.archived_at IS NULL
      AND r.returned_at >= a.start_date - INTERVAL 1 DAY
    WHERE a.organization_id = @org
      AND a.archived_at IS NULL
      AND a.module_material = 1
      AND a.start_date <= @today
      AND (@action IS NULL OR a.id = @action)
      AND (@material IS NULL OR m.id = @material)
      AND NOT EXISTS (
        SELECT 1 FROM action_task_states s
        WHERE s.organization_id = a.organization_id AND s.action_id = a.id AND s.task_key = 'return'
      )
    GROUP BY a.id, m.id
    ORDER BY a.end_date, a.id, m.name, m.id;
    """;

  internal static async Task<List<ActionReturnRow>> LoadAsync(
    MySqlConnection c, MySqlTransaction t, ulong actorId, ulong orgId, CancellationToken ct,
    ulong? actionId = null, uint? materialId = null
  )
  {
    await using var cmd = new MySqlCommand(Sql, c, t);
    cmd.Parameters.AddWithValue("@actor", actorId);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@today", ActionTaskRules.Today(DateTimeOffset.UtcNow).ToDateTime(TimeOnly.MinValue));
    cmd.Parameters.AddWithValue("@action", (object?)actionId ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@material", (object?)materialId ?? DBNull.Value);
    var rows = new List<ActionReturnRow>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      rows.Add(new ActionReturnRow(
        reader.GetUInt64(0), reader.GetString(1), reader.GetString(2), reader.GetString(3),
        ReadFlag(reader, 4),
        reader.GetUInt32(5), reader.GetString(6), reader.GetString(7), reader.GetString(8),
        ReadFlag(reader, 9), ReadFlag(reader, 10)));
    return rows;
  }

  // Ohne Zugang zur Aktion bleiben die Zahlen leer, Name und Aussehen stehen auch auf der Karte.
  internal static List<ScannerActionDto> Summarize(IEnumerable<ActionReturnRow> rows) =>
    rows.GroupBy(row => row.ActionId).Select(group =>
    {
      var first = group.First();
      return new ScannerActionDto(
        group.Key.ToString(CultureInfo.InvariantCulture), first.Title, first.Icon, first.Color,
        first.CanAccess ? group.Count() : null,
        first.CanAccess ? group.Count(row => row.Returned) : null);
    }).ToList();

  // Eine vollständige Aktion bleibt noch kurz stehen, damit der Abschluss zu sehen ist.
  internal static List<ScannerActionDto> SummarizeVisible(IEnumerable<ActionReturnRow> rows) =>
    Summarize(rows.Where(row => row.CanAccess)
      .GroupBy(row => row.ActionId)
      .Where(group => group.Any(row => !row.Returned || row.ReturnedRecently))
      .SelectMany(group => group));

  private static bool ReadFlag(MySqlDataReader reader, int index) =>
    Convert.ToInt32(reader.GetValue(index), CultureInfo.InvariantCulture) == 1;
}
