using System.Globalization;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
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

      // Load current group items and their warehouse stock.
      var items = new List<(uint MaterialId, uint RequiredAmount, uint Stock)>();
      await using (var itemsCmd = Command(c, t, """
        SELECT i.material_id, i.amount, m.quantity
        FROM material_group_items i
        JOIN materials m
          ON m.organization_id = i.organization_id AND m.id = i.material_id
        WHERE i.organization_id = @org AND i.group_id = @groupId
        ORDER BY i.position, i.material_id;
        """, ("@org", orgId), ("@groupId", groupId)))
      await using (var reader = await itemsCmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          items.Add((reader.GetUInt32(0), reader.GetUInt32(1), reader.GetUInt32(2)));
      }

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
      {
        var fallbackAvailability = items
          .Select(item => new MaterialGroupItemAvailabilityDto(
            item.MaterialId,
            item.Stock,
            item.RequiredAmount,
            0,
            item.Stock,
            item.Stock < item.RequiredAmount,
            []))
          .ToList();
        return new MaterialGroupBookingsDto(orgText, groupId, startText, endText, false, [], fallbackAvailability);
      }

      // 1. Direct group bookings from action_material_items.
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
            reader.IsDBNull(6) ? "" : reader.GetString(6)));
        }
      }

      if (items.Count == 0)
        return new MaterialGroupBookingsDto(orgText, groupId, startText, endText, true, groupBookings, []);

      var materialIds = items.Select(i => i.MaterialId).ToList();
      var bookingsByMaterial = materialIds.ToDictionary(id => id, _ => new List<MaterialGroupItemBookingDto>());
      var idParams = materialIds.Select((id, idx) => ($"@m{idx}", (object)id)).ToList();
      var inClause = string.Join(",", idParams.Select(p => p.Item1));

      // 2a. Action material list entries referencing these materials directly.
      var directItemParams = new List<(string Name, object Value)>(idParams)
      {
        ("@org", orgId),
        ("@start", startDate.ToDateTime(TimeOnly.MinValue)),
        ("@end", endDate.ToDateTime(TimeOnly.MinValue)),
      };
      await using (var cmd = Command(c, t, $"""
        SELECT ami.material_id, a.id, a.title, a.start_date, a.end_date, ami.quantity
        FROM action_material_items ami
        JOIN actions a
          ON a.organization_id = ami.organization_id AND a.id = ami.action_id
        WHERE ami.organization_id = @org
          AND ami.material_id IN ({inClause})
          AND ami.archived_at IS NULL
          AND a.archived_at IS NULL
          {actionDateFilter}
        ORDER BY a.start_date ASC, a.id ASC;
        """, directItemParams.ToArray()))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
        {
          var matId = reader.GetUInt32(0);
          bookingsByMaterial[matId].Add(new MaterialGroupItemBookingDto(
            "action",
            reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
            reader.GetString(2),
            null,
            null,
            null,
            DateOnly.FromDateTime(reader.GetDateTime(3)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            DateOnly.FromDateTime(reader.GetDateTime(4)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            null,
            null,
            reader.GetUInt32(5)));
        }
      }

      // 2b. Action material list entries referencing any active group containing these materials.
      await using (var cmd = Command(c, t, $"""
        SELECT gi.material_id, a.id, a.title, g.name, a.start_date, a.end_date, ami.quantity, gi.amount
        FROM action_material_items ami
        JOIN actions a
          ON a.organization_id = ami.organization_id AND a.id = ami.action_id
        JOIN material_groups g
          ON g.organization_id = ami.organization_id AND g.id = ami.group_id
        JOIN material_group_items gi
          ON gi.organization_id = g.organization_id AND gi.group_id = g.id
        WHERE ami.organization_id = @org
          AND gi.material_id IN ({inClause})
          AND ami.group_id IS NOT NULL
          AND ami.archived_at IS NULL
          AND a.archived_at IS NULL
          AND g.archived_at IS NULL
          {actionDateFilter}
        ORDER BY a.start_date ASC, a.id ASC, g.name ASC;
        """, directItemParams.ToArray()))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
        {
          var matId = reader.GetUInt32(0);
          var rawQty = (ulong)reader.GetUInt32(6) * reader.GetUInt32(7);
          var qty = rawQty > uint.MaxValue ? uint.MaxValue : (uint)rawQty;
          bookingsByMaterial[matId].Add(new MaterialGroupItemBookingDto(
            "action_group",
            reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
            reader.GetString(2),
            null,
            null,
            reader.GetString(3),
            DateOnly.FromDateTime(reader.GetDateTime(4)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            DateOnly.FromDateTime(reader.GetDateTime(5)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            null,
            null,
            qty));
        }
      }

      // 2c. Action planner block bookings for these materials.
      var hasPlannerTables = await TableExistsAsync(c, t, "action_planner_blocks", ct)
        && await TableExistsAsync(c, t, "action_planner_block_materials", ct);
      if (hasPlannerTables)
      {
        var plannerDateFilter = filterByDate ? "AND b.block_date BETWEEN @start AND @end" : "";
        await using var cmd = Command(c, t, $"""
          SELECT bm.material_id, a.id, a.title, b.id, b.title, b.block_date, b.start_minutes, b.end_minutes, bm.quantity
          FROM action_planner_block_materials bm
          JOIN action_planner_blocks b
            ON b.organization_id = bm.organization_id AND b.id = bm.block_id
          JOIN actions a
            ON a.organization_id = b.organization_id AND a.id = b.action_id
          WHERE bm.organization_id = @org
            AND bm.material_id IN ({inClause})
            AND b.archived_at IS NULL
            AND a.archived_at IS NULL
            {plannerDateFilter}
          ORDER BY b.block_date ASC, b.start_minutes ASC, b.id ASC;
          """, directItemParams.ToArray());
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
          var matId = reader.GetUInt32(0);
          var blockDateText = DateOnly.FromDateTime(reader.GetDateTime(5)).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
          bookingsByMaterial[matId].Add(new MaterialGroupItemBookingDto(
            "planner",
            reader.GetUInt64(1).ToString(CultureInfo.InvariantCulture),
            reader.GetString(2),
            reader.GetUInt64(3).ToString(CultureInfo.InvariantCulture),
            reader.GetString(4),
            null,
            blockDateText,
            blockDateText,
            reader.GetUInt16(6),
            reader.GetUInt16(7),
            reader.GetUInt32(8)));
        }
      }

      var availability = items.Select(item =>
      {
        var bookings = bookingsByMaterial[item.MaterialId];
        var booked = ComputeGroupItemPeakBooked(bookings);
        var bookedClamped = booked > uint.MaxValue ? uint.MaxValue : (uint)booked;
        var available = item.Stock > bookedClamped ? item.Stock - bookedClamped : 0u;
        return new MaterialGroupItemAvailabilityDto(
          item.MaterialId,
          item.Stock,
          item.RequiredAmount,
          bookedClamped,
          available,
          available < item.RequiredAmount,
          bookings);
      }).ToList();

      return new MaterialGroupBookingsDto(orgText, groupId, startText, endText, true, groupBookings, availability);
    }, ct, OrganizationModulePolicy.MaterialGroups);

  // Per action, take max(sum of action material list entries, peak concurrent planner blocks)
  // so scheduling an item from an action's material list does not double-count it.
  // Across actions, sweep date intervals so non-overlapping actions do not stack.
  private static ulong ComputeGroupItemPeakBooked(IReadOnlyList<MaterialGroupItemBookingDto> bookings)
  {
    if (bookings.Count == 0) return 0;

    var events = new List<(DateOnly Date, int Kind, ulong Qty)>();
    foreach (var actionGroup in bookings.GroupBy(b => b.ActionId, StringComparer.Ordinal))
    {
      ulong listDemand = 0;
      var plannerEntries = new List<MaterialGroupItemBookingDto>();
      DateOnly? minDate = null;
      DateOnly? maxDate = null;

      foreach (var entry in actionGroup)
      {
        var s = DateOnly.ParseExact(entry.StartDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var e = DateOnly.ParseExact(entry.EndDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        minDate = minDate is null || s < minDate ? s : minDate;
        maxDate = maxDate is null || e > maxDate ? e : maxDate;
        if (entry.Source == "planner")
          plannerEntries.Add(entry);
        else
          listDemand += entry.Quantity;
      }

      var plannerPeak = PeakPlannerDemand(plannerEntries);
      var actionPeak = Math.Max(listDemand, plannerPeak);
      if (actionPeak == 0 || minDate is null || maxDate is null) continue;

      events.Add((minDate.Value, 1, actionPeak));
      // Inclusive end date: release the reservation the day after the action ends.
      events.Add((maxDate.Value.AddDays(1), -1, actionPeak));
    }

    // Process releases (-1) before reservations (+1) on the same date.
    events.Sort((a, b) => a.Date != b.Date ? a.Date.CompareTo(b.Date) : a.Kind.CompareTo(b.Kind));
    ulong running = 0;
    ulong peak = 0;
    foreach (var ev in events)
    {
      if (ev.Kind == 1)
      {
        running += ev.Qty;
        if (running > peak) peak = running;
      }
      else
      {
        running = running >= ev.Qty ? running - ev.Qty : 0;
      }
    }

    return peak;
  }

  private static ulong PeakPlannerDemand(IReadOnlyList<MaterialGroupItemBookingDto> plannerEntries)
  {
    ulong maxPeak = 0;
    foreach (var dayGroup in plannerEntries.GroupBy(b => b.StartDate, StringComparer.Ordinal))
    {
      var minuteEvents = new List<(int Minute, int Kind, ulong Qty)>();
      foreach (var b in dayGroup)
      {
        minuteEvents.Add((b.StartMinutes ?? 0, 1, b.Quantity));
        minuteEvents.Add((b.EndMinutes ?? 1440, -1, b.Quantity));
      }
      minuteEvents.Sort((a, b) => a.Minute != b.Minute ? a.Minute.CompareTo(b.Minute) : a.Kind.CompareTo(b.Kind));
      ulong running = 0;
      foreach (var ev in minuteEvents)
      {
        if (ev.Kind == 1)
        {
          running += ev.Qty;
          if (running > maxPeak) maxPeak = running;
        }
        else
        {
          running = running >= ev.Qty ? running - ev.Qty : 0;
        }
      }
    }
    return maxPeak;
  }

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
