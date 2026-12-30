using System.Globalization;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class MaterialRepository
{
  private const int MaxGroupBookingWindowDays = 366;

  public Task<MaterialGroupBookingsDto> GetGroupBookingsAsync(
    ulong actorId,
    ulong orgId,
    uint groupId,
    DateOnly? requestedFrom,
    DateOnly? requestedTo,
    CancellationToken ct = default
  ) =>
    WriteMaterial<MaterialGroupBookingsDto>(actorId, orgId, "Material.view", async (c, t, _) =>
    {
      var today = DateOnly.FromDateTime(DateTime.UtcNow);
      var filterByDate = requestedFrom.HasValue || requestedTo.HasValue;
      var startDate = requestedFrom ?? today;
      var endDate = requestedTo ?? (filterByDate ? startDate.AddDays(MaxGroupBookingWindowDays) : today.AddDays(MaxGroupBookingWindowDays));

      if (filterByDate)
      {
        if (endDate < startDate)
          throw new AppException(400, "INVALID_BOOKING_RANGE", "Das Enddatum darf nicht vor dem Startdatum liegen.");
        if (endDate.DayNumber - startDate.DayNumber > MaxGroupBookingWindowDays)
          throw new AppException(400, "INVALID_BOOKING_RANGE", "Der abgefragte Zeitraum darf höchstens 366 Tage umfassen.");
      }

      // Verify the group belongs to this organization and is active.
      await using (var existsCmd = Command(c, t, """
        SELECT 1 FROM material_groups
        WHERE organization_id = @org AND id = @groupId AND archived_at IS NULL;
        """, ("@org", orgId), ("@groupId", groupId)))
      {
        if (await existsCmd.ExecuteScalarAsync(ct) is null)
          throw new AppException(404, "MATERIAL_GROUP_NOT_FOUND", "Die Materialgruppe wurde nicht gefunden.");
      }

      var orgText = orgId.ToString(CultureInfo.InvariantCulture);
      var startText = startDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
      var endText = endDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

      // Check whether the Actions module is enabled for this organization.
      var actionsModuleEnabled = false;
      await using (var modCmd = Command(c, t, """
        SELECT disabled_modules FROM organizations
        WHERE id = @org AND status = 'active';
        """, ("@org", orgId)))
      {
        var mask = await modCmd.ExecuteScalarAsync(ct);
        if (mask is not null && mask is not DBNull)
          actionsModuleEnabled = (Convert.ToInt32(mask, CultureInfo.InvariantCulture) & OrganizationModulePolicy.Actions) == 0;
      }

      var hasActionsTables = actionsModuleEnabled
        && await TableExistsAsync(c, t, "actions", ct)
        && await TableExistsAsync(c, t, "action_material_items", ct);

      if (!hasActionsTables)
        return new MaterialGroupBookingsDto(orgText, groupId, startText, endText, false, []);

      // Direct group bookings from action_material_items.
      var lockedActionIds = await ActionAccess.LoadLockedIdsAsync(c, t, actorId, orgId, ct);
      var groupBookings = new List<MaterialGroupDirectBookingDto>();
      var actionDateFilter = filterByDate ? "AND a.start_date <= @end AND a.end_date >= @start" : "";
      await using (var directCmd = Command(c, t, $"""
        SELECT a.id, a.title, a.scope, a.start_date, a.end_date, ami.quantity, ami.note
        FROM action_material_items ami
        JOIN actions a
          ON a.organization_id = ami.organization_id AND a.id = ami.action_id
        WHERE ami.organization_id = @org
          AND ami.group_id = @groupId
          AND ami.archived_at IS NULL
          AND a.archived_at IS NULL
          {actionDateFilter}
        ORDER BY a.start_date ASC, a.end_date ASC, a.id ASC;
        """,
        ("@org", orgId),
        ("@groupId", groupId),
        ("@start", startDate.ToDateTime(TimeOnly.MinValue)),
        ("@end", endDate.ToDateTime(TimeOnly.MinValue))))
      await using (var reader = await directCmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
        {
          groupBookings.Add(new MaterialGroupDirectBookingDto(
            reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
            reader.GetString(1),
            reader.GetString(2),
            DateOnly.FromDateTime(reader.GetDateTime(3)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            DateOnly.FromDateTime(reader.GetDateTime(4)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            reader.GetUInt32(5),
            reader.IsDBNull(6) || lockedActionIds.Contains(reader.GetUInt64(0)) ? "" : reader.GetString(6)));
        }
      }

      return new MaterialGroupBookingsDto(orgText, groupId, startText, endText, true, groupBookings);
    }, ct, OrganizationModulePolicy.MaterialGroups);

  private static async Task<bool> TableExistsAsync(MySqlConnection c, MySqlTransaction t, string tableName, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = @table
      LIMIT 1;
      """, ("@table", tableName));
    return await cmd.ExecuteScalarAsync(ct) is not null;
  }
}
