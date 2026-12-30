using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using MySqlConnector;
using System.Globalization;
using System.Text.Json;

namespace Backend.Repositories;

public sealed partial class MaterialRepository
{
  // Use the same organization lock as the inventory writes. The group module
  // has its own flag and can be enabled independently of the material list.
  public Task<MaterialGroupsDto> GetGroupsAsync(ulong actorId, ulong orgId, CancellationToken ct) =>
    WriteMaterial<MaterialGroupsDto>(actorId, orgId, "Material.view", async (c, t, _) =>
    {
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      var groups = new List<MaterialGroupDto>();
      await using (var cmd = Command(c, t, """
        SELECT id, name, category, notes, is_locked, lock_reason, revision
        FROM material_groups WHERE organization_id = @org AND archived_at IS NULL
        ORDER BY name, id;
        """, ("@org", orgId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          groups.Add(new MaterialGroupDto(reader.GetUInt32(0), org, reader.GetString(1),
            reader.GetString(2), reader.GetString(3), reader.GetBoolean(4),
            reader.IsDBNull(5) ? null : reader.GetString(5), reader.GetUInt32(6), []));
      }
      var lookup = groups.ToDictionary(group => group.Id);
      await using (var cmd = Command(c, t, """
        SELECT i.group_id, i.material_id, i.amount FROM material_group_items i
        JOIN material_groups g ON g.organization_id = i.organization_id AND g.id = i.group_id
        WHERE i.organization_id = @org AND g.archived_at IS NULL ORDER BY i.group_id, i.position;
        """, ("@org", orgId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          lookup[reader.GetUInt32(0)].Items.Add(new MaterialGroupItemDto(reader.GetUInt32(1), reader.GetUInt32(2)));
      }
      var catalog = new List<MaterialGroupCatalogDto>();
      // Keep archived materials visible only if still referenced by an active
      // group, so shortages are not silently hidden when a material is archived.
      await using (var cmd = Command(c, t, """
        SELECT m.id, m.name, m.category, m.location, m.quantity, m.status,
               m.inventory_number, m.is_container, m.archived_at IS NOT NULL
        FROM materials m WHERE m.organization_id = @org AND (m.archived_at IS NULL OR EXISTS (
          SELECT 1 FROM material_group_items i JOIN material_groups g
            ON g.organization_id = i.organization_id AND g.id = i.group_id
          WHERE i.organization_id = m.organization_id AND i.material_id = m.id AND g.archived_at IS NULL
        )) ORDER BY m.name, m.id;
        """, ("@org", orgId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          catalog.Add(new MaterialGroupCatalogDto(reader.GetUInt32(0), org, reader.GetString(1),
            reader.GetString(2), reader.GetString(3), reader.GetUInt32(4), reader.GetString(5),
            reader.IsDBNull(6) ? null : reader.GetString(6), reader.GetBoolean(7), reader.GetBoolean(8)));
      }
      return new MaterialGroupsDto(org, groups, catalog);
    }, ct, OrganizationModulePolicy.MaterialGroups);

  private static async Task LockGroupAsync(MySqlConnection c, MySqlTransaction t, ulong orgId,
    uint groupId, uint revision, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT revision FROM material_groups
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", groupId));
    var current = await cmd.ExecuteScalarAsync(ct);
    if (current is null || current is DBNull)
      throw new AppException(404, "MATERIAL_GROUP_NOT_FOUND", "Die Materialgruppe wurde nicht gefunden.");
    if (Convert.ToUInt32(current) != revision)
      throw new AppException(409, "MATERIAL_GROUP_CONFLICT", "Die Gruppe wurde zwischenzeitlich geändert. Lade sie erneut.");
  }

  private static async Task ValidateGroupMaterialsAsync(MySqlConnection c, MySqlTransaction t,
    ulong orgId, uint? groupId, IReadOnlyList<MaterialGroupItemDto> items, CancellationToken ct)
  {
    if (items.Count == 0) return;
    var previous = new Dictionary<uint, uint>();
    if (groupId.HasValue)
    {
      await using var cmd = Command(c, t, """
        SELECT material_id, amount FROM material_group_items WHERE organization_id = @org AND group_id = @group;
        """, ("@org", orgId), ("@group", groupId.Value));
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct)) previous.Add(reader.GetUInt32(0), reader.GetUInt32(1));
    }
    var parameters = items.Select((item, index) => ($"@m{index}", (object)item.MaterialId)).ToList();
    var placeholders = string.Join(",", parameters.Select(p => p.Item1));
    parameters.Add(("@org", orgId));
    var found = new Dictionary<uint, bool>();
    await using (var cmd = Command(c, t,
      $"SELECT id, archived_at IS NOT NULL FROM materials WHERE organization_id = @org AND id IN ({placeholders});",
      parameters.ToArray()))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) found.Add(reader.GetUInt32(0), reader.GetBoolean(1));
    }
    foreach (var item in items)
    {
      // An existing archived reference can be retained unchanged or removed;
      // it cannot be newly added or have its required quantity changed.
      if (!found.TryGetValue(item.MaterialId, out var archived) || (archived &&
        (!previous.TryGetValue(item.MaterialId, out var amount) || amount != item.Amount)))
        throw new AppException(400, "INVALID_GROUP_MATERIAL", "Mindestens eine Materialzuordnung ist nicht mehr verfügbar.");
    }
  }

  private static async Task ReplaceGroupItemsAsync(MySqlConnection c, MySqlTransaction t, ulong orgId,
    uint groupId, IReadOnlyList<MaterialGroupItemDto> items, CancellationToken ct)
  {
    await using (var cmd = Command(c, t, """
      DELETE FROM material_group_items WHERE organization_id = @org AND group_id = @group;
      """, ("@org", orgId), ("@group", groupId)))
      await cmd.ExecuteNonQueryAsync(ct);
    for (var index = 0; index < items.Count; index++)
    {
      var item = items[index];
      await using var cmd = Command(c, t, """
        INSERT INTO material_group_items (organization_id, group_id, material_id, amount, position)
        VALUES (@org, @group, @material, @amount, @position);
        """, ("@org", orgId), ("@group", groupId), ("@material", item.MaterialId),
        ("@amount", item.Amount), ("@position", index));
      await cmd.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task<MaterialGroupWriteValues> LockGroupSnapshotAsync(MySqlConnection c, MySqlTransaction t,
    ulong orgId, uint groupId, uint revision, CancellationToken ct)
  {
    string name, category, notes;
    bool isLocked;
    string? lockReason;
    await using (var cmd = Command(c, t, """
      SELECT name, category, notes, is_locked, lock_reason, revision FROM material_groups
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", groupId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct))
        throw new AppException(404, "MATERIAL_GROUP_NOT_FOUND", "Die Materialgruppe wurde nicht gefunden.");
      if (reader.GetUInt32(5) != revision)
        throw new AppException(409, "MATERIAL_GROUP_CONFLICT", "Die Gruppe wurde zwischenzeitlich geändert. Lade sie erneut.");
      name = reader.GetString(0);
      category = reader.GetString(1);
      notes = reader.GetString(2);
      isLocked = reader.GetBoolean(3);
      lockReason = reader.IsDBNull(4) ? null : reader.GetString(4);
    }
    var items = new List<MaterialGroupItemDto>();
    await using (var cmd = Command(c, t, """
      SELECT material_id, amount FROM material_group_items
      WHERE organization_id = @org AND group_id = @group ORDER BY position;
      """, ("@org", orgId), ("@group", groupId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
        items.Add(new MaterialGroupItemDto(reader.GetUInt32(0), reader.GetUInt32(1)));
    }
    return new MaterialGroupWriteValues(name, category, notes, isLocked, lockReason, revision, items);
  }

  private static async Task AuditGroupAsync(MySqlConnection c, MySqlTransaction t, ulong actorId,
    ulong orgId, uint groupId, string action, CancellationToken ct,
    MaterialGroupWriteValues? values = null, MaterialGroupWriteValues? before = null)
  {
    object? payload = values is null ? null : before is null
      ? new { name = values.Name, isLocked = values.IsLocked, itemCount = values.Items.Count }
      : new {
        name = values.Name,
        isLocked = values.IsLocked,
        itemCount = values.Items.Count,
        changes = MaterialGroupHistoryDetails.Between(before, values)
      };
    var details = payload is null ? null : JsonSerializer.Serialize(payload);
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'material_group', @id, @details);
      """, ("@org", orgId), ("@actor", actorId), ("@action", action),
      ("@id", groupId.ToString(CultureInfo.InvariantCulture)), ("@details", (object?)details ?? DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  public Task<uint> CreateGroupAsync(ulong actorId, ulong orgId, MaterialGroupWriteValues values, CancellationToken ct) =>
    WriteMaterial<uint>(actorId, orgId, "Material.create", async (c, t, _) =>
    {
      await ValidateGroupMaterialsAsync(c, t, orgId, null, values.Items, ct);
      await using var cmd = Command(c, t, """
        INSERT INTO material_groups (organization_id, name, category, notes, is_locked, lock_reason)
        VALUES (@org, @name, @category, @notes, @locked, @reason);
        """, ("@org", orgId), ("@name", values.Name), ("@category", values.Category),
        ("@notes", values.Notes), ("@locked", values.IsLocked), ("@reason", (object?)values.LockReason ?? DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);
      var id = checked((uint)cmd.LastInsertedId);
      await ReplaceGroupItemsAsync(c, t, orgId, id, values.Items, ct);
      await AuditGroupAsync(c, t, actorId, orgId, id, "MaterialGroup.create", ct, values);
      return id;
    }, ct, OrganizationModulePolicy.MaterialGroups);

  public Task<MaterialGroupDto> UpdateGroupAsync(ulong actorId, ulong orgId, uint groupId, MaterialGroupWriteValues values, CancellationToken ct) =>
    WriteMaterial<MaterialGroupDto>(actorId, orgId, "Material.edit", async (c, t, _) =>
    {
      var before = await LockGroupSnapshotAsync(c, t, orgId, groupId, values.Revision!.Value, ct);
      await ValidateGroupMaterialsAsync(c, t, orgId, groupId, values.Items, ct);
      await using var cmd = Command(c, t, """
        UPDATE material_groups SET name = @name, category = @category, notes = @notes,
          is_locked = @locked, lock_reason = @reason, revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", groupId), ("@name", values.Name), ("@category", values.Category),
        ("@notes", values.Notes), ("@locked", values.IsLocked), ("@reason", (object?)values.LockReason ?? DBNull.Value));
      await cmd.ExecuteNonQueryAsync(ct);
      await ReplaceGroupItemsAsync(c, t, orgId, groupId, values.Items, ct);
      await AuditGroupAsync(c, t, actorId, orgId, groupId, "MaterialGroup.edit", ct, values, before);
      return new MaterialGroupDto(
        groupId,
        orgId.ToString(CultureInfo.InvariantCulture),
        values.Name,
        values.Category,
        values.Notes,
        values.IsLocked,
        values.LockReason,
        checked(before.Revision!.Value + 1),
        values.Items.ToList());
    }, ct, OrganizationModulePolicy.MaterialGroups);

  public Task ArchiveGroupAsync(ulong actorId, ulong orgId, uint groupId, uint revision, CancellationToken ct) =>
    WriteMaterial<bool>(actorId, orgId, "Material.delete", async (c, t, _) =>
    {
      await LockGroupAsync(c, t, orgId, groupId, revision, ct);
      await using var cmd = Command(c, t, """
        UPDATE material_groups SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", groupId));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditGroupAsync(c, t, actorId, orgId, groupId, "MaterialGroup.delete", ct);
      return true;
    }, ct, OrganizationModulePolicy.MaterialGroups);
}
