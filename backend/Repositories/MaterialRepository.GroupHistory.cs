using System.Globalization;
using Backend.DTOs.Material;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class MaterialRepository
{
  public async Task<MaterialGroupHistoryPage> GetGroupHistoryAsync(
    ulong orgId,
    uint groupId,
    ulong? beforeId,
    CancellationToken ct)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    // Archived groups are retained for authorized history reads.
    await using (var exists = new MySqlCommand(
      "SELECT 1 FROM material_groups WHERE organization_id = @org AND id = @id;", c))
    {
      exists.Parameters.AddWithValue("@org", orgId);
      exists.Parameters.AddWithValue("@id", groupId);
      if (await exists.ExecuteScalarAsync(ct) is null)
        throw new AppException(404, "MATERIAL_GROUP_NOT_FOUND", "Die Materialgruppe wurde nicht gefunden.");
    }

    const int pageSize = 100;
    await using var cmd = new MySqlCommand("""
      SELECT a.id, a.action, CONCAT_WS(' ', u.firstname, u.lastname), a.created_at, a.details
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.organization_id = @org AND a.target_type = 'material_group' AND a.target_id = @target
        AND a.action IN ('MaterialGroup.create', 'MaterialGroup.edit', 'MaterialGroup.delete')
        AND (@before IS NULL OR a.id < @before)
      ORDER BY a.id DESC LIMIT 101;
      """, c);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@target", groupId.ToString(CultureInfo.InvariantCulture));
    cmd.Parameters.AddWithValue("@before", (object?)beforeId ?? DBNull.Value);

    var entries = new List<MaterialGroupHistoryEntry>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var action = reader.GetString(1);
      var actor = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
      var rawDetails = action == "MaterialGroup.delete" || reader.IsDBNull(4) ? null : reader.GetString(4);
      var (changes, summary) = MaterialGroupHistoryDetails.Read(action, rawDetails);
      entries.Add(new MaterialGroupHistoryEntry(
        reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
        action,
        actor.Length == 0 ? "Unbekannt" : actor,
        // DATETIME has no zone. Preserve the stored wall-clock time, not an invented UTC offset.
        reader.GetDateTime(3).ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture),
        changes,
        summary));
    }

    var hasMore = entries.Count > pageSize;
    if (hasMore) entries.RemoveAt(pageSize);
    return new MaterialGroupHistoryPage(
      orgId.ToString(CultureInfo.InvariantCulture),
      groupId,
      entries,
      hasMore ? entries[^1].Id : null);
  }
}
