using System.Globalization;
using System.Text.RegularExpressions;
using MySqlConnector;

namespace Backend.Services;

internal static partial class MaterialBookingLog
{
  [GeneratedRegex("Planer-Block „.*“ in Aktion „", RegexOptions.CultureInvariant)]
  private static partial Regex BlockTitleRegex();

  // Wer keinen Zugang zur Aktion hat, sieht Aktion, Zeitraum und Menge, aber nicht den Planerblock.
  internal static string HideBlockTitle(string body, string? actionId, IReadOnlySet<ulong> lockedActionIds) =>
    ulong.TryParse(actionId, NumberStyles.None, CultureInfo.InvariantCulture, out var id) && lockedActionIds.Contains(id)
      ? BlockTitleRegex().Replace(body, "Aktion „")
      : body;

  internal static async Task<(string Title, string DateRange)> ReadActionSummaryAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    ulong actionId,
    CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      SELECT title, start_date, end_date
      FROM actions
      WHERE organization_id = @org AND id = @action
      LIMIT 1;
      """, c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@action", actionId);
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      return ("Aktion", "");

    var title = reader.IsDBNull(0) ? "Aktion" : reader.GetString(0).Trim();
    if (string.IsNullOrEmpty(title)) title = "Aktion";
    if (reader.IsDBNull(1) || reader.IsDBNull(2))
      return (title, "");

    var start = DateOnly.FromDateTime(reader.GetDateTime(1));
    var end = DateOnly.FromDateTime(reader.GetDateTime(2));
    return (title, FormatDateRange(start, end));
  }

  internal static string FormatDateRange(DateOnly start, DateOnly end)
  {
    if (start == end)
      return start.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
    if (start.Year == end.Year)
      return $"{start.ToString("dd.MM.", CultureInfo.InvariantCulture)}–{end.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}";
    return $"{start.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}–{end.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}";
  }

  internal static string FormatDate(DateOnly date) =>
    date.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);

  internal static Task WriteMaterialInfoAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint materialId,
    ulong actorId,
    string body,
    CancellationToken ct,
    ulong? actionId = null
  ) =>
    WriteEntryAsync(c, t, "material_log_entries", "material_id", orgId, materialId, actorId, body, actionId, ct);

  internal static Task WriteGroupInfoAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint groupId,
    ulong actorId,
    string body,
    CancellationToken ct,
    ulong? actionId = null
  ) =>
    WriteEntryAsync(c, t, "material_group_log_entries", "group_id", orgId, groupId, actorId, body, actionId, ct);

  internal static Task WriteActionItemInfoAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint? materialId,
    uint? groupId,
    ulong actorId,
    ulong actionId,
    string actionTitle,
    string dateRange,
    uint quantity,
    bool added,
    CancellationToken ct
  )
  {
    var when = string.IsNullOrEmpty(dateRange) ? "" : $" ({dateRange})";
    var body = added
      ? $"Für Aktion „{actionTitle}“{when} eingeplant ({quantity}×)."
      : $"Aus Aktion „{actionTitle}“{when} entfernt ({quantity}×).";

    if (materialId.HasValue)
      return WriteMaterialInfoAsync(c, t, orgId, materialId.Value, actorId, body, ct, actionId);
    if (groupId.HasValue)
      return WriteGroupInfoAsync(c, t, orgId, groupId.Value, actorId, body, ct, actionId);
    return Task.CompletedTask;
  }

  internal static Task<bool> HasActionIdColumnAsync(
    MySqlConnection c,
    MySqlTransaction t,
    string tableName,
    CancellationToken ct
  ) => HasColumnAsync(c, t, tableName, "action_id", ct);

  internal static async Task<bool> HasColumnAsync(
    MySqlConnection c,
    MySqlTransaction t,
    string tableName,
    string columnName,
    CancellationToken ct
  )
  {
    await using var cmd = new MySqlCommand("""
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = @table
        AND column_name = @column
      LIMIT 1;
      """, c, t);
    cmd.Parameters.AddWithValue("@table", tableName);
    cmd.Parameters.AddWithValue("@column", columnName);
    return await cmd.ExecuteScalarAsync(ct) is not null;
  }

  private static async Task WriteEntryAsync(
    MySqlConnection c,
    MySqlTransaction t,
    string tableName,
    string targetColumn,
    ulong orgId,
    uint targetId,
    ulong actorId,
    string body,
    ulong? actionId,
    CancellationToken ct
  )
  {
    await using var existsCmd = new MySqlCommand("""
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = @table
      LIMIT 1;
      """, c, t);
    existsCmd.Parameters.AddWithValue("@table", tableName);
    if (await existsCmd.ExecuteScalarAsync(ct) is null)
      return;

    var hasActionId = actionId.HasValue && await HasActionIdColumnAsync(c, t, tableName, ct);
    var sql = hasActionId
      ? $"""
        INSERT INTO {tableName} (organization_id, {targetColumn}, author_user_id, action_id, entry_type, body, is_pinned)
        VALUES (@org, @target, @actor, @actionId, 'info', @body, FALSE);
        """
      : $"""
        INSERT INTO {tableName} (organization_id, {targetColumn}, author_user_id, entry_type, body, is_pinned)
        VALUES (@org, @target, @actor, 'info', @body, FALSE);
        """;

    await using var cmd = new MySqlCommand(sql, c, t);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@target", targetId);
    cmd.Parameters.AddWithValue("@actor", actorId == 0 ? DBNull.Value : actorId);
    if (hasActionId)
      cmd.Parameters.AddWithValue("@actionId", actionId!.Value);
    cmd.Parameters.AddWithValue("@body", body);
    await cmd.ExecuteNonQueryAsync(ct);
  }
}
