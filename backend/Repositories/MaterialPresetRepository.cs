using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed class MaterialPresetRepository(DatabaseService databaseService)
{
  // All preset reads and writes for an organization take the same organization lock.
  // The module check, permission check, mutation, and audit log run in one transaction.
  private async Task<T> ExecuteAsync<T>(
    ulong actorId,
    ulong orgId,
    string permission,
    Func<MySqlConnection, MySqlTransaction, Task<T>> action,
    CancellationToken ct)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await using (var cmd = Command(c, t, """
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active' FOR UPDATE;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & OrganizationModulePolicy.Material) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
    }

    var granted = new HashSet<string>(StringComparer.Ordinal);
    await using (var cmd = Command(c, t, """
      SELECT p.permission_key FROM effective_organization_permissions p
      JOIN users u ON u.id = p.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE p.organization_id = @org AND p.user_id = @actor;
      """, ("@org", orgId), ("@actor", actorId)))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct)) granted.Add(reader.GetString(0));
    }

    RequireMaterialPermission(granted, "Material.view");
    RequireMaterialPermission(granted, permission);
    var result = await action(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  private static void RequireMaterialPermission(HashSet<string> granted, string permission)
  {
    if (!granted.Contains(permission) && !granted.Contains("Material.all"))
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");
  }

  private static MySqlCommand Command(
    MySqlConnection c,
    MySqlTransaction t,
    string sql,
    params (string Name, object Value)[] parameters)
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }

  private static async Task LockPresetAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint presetId,
    uint revision,
    CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT revision FROM material_presets
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", presetId));
    var current = await cmd.ExecuteScalarAsync(ct);
    if (current is null || current is DBNull)
      throw new AppException(404, "MATERIAL_PRESET_NOT_FOUND", "Die Materialvorlage wurde nicht gefunden.");
    if (Convert.ToUInt32(current) != revision)
      throw new AppException(409, "MATERIAL_PRESET_CONFLICT", "Die Vorlage wurde zwischenzeitlich geändert. Lade sie erneut.");
  }

  private static async Task ReplaceItemsAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong orgId,
    uint presetId,
    IReadOnlyList<MaterialPresetCatalogItemValues> items,
    CancellationToken ct)
  {
    await using (var cmd = Command(c, t, """
      DELETE FROM material_preset_items WHERE organization_id = @org AND preset_id = @preset;
      """, ("@org", orgId), ("@preset", presetId)))
    {
      await cmd.ExecuteNonQueryAsync(ct);
    }

    for (var index = 0; index < items.Count; index++)
    {
      var item = items[index];
      await using var cmd = Command(c, t, """
        INSERT INTO material_preset_items (organization_id, preset_id, name, amount, is_pool, position)
        VALUES (@org, @preset, @name, @amount, @isPool, @position);
        """, ("@org", orgId), ("@preset", presetId), ("@name", item.Name),
        ("@amount", item.Amount), ("@isPool", item.IsPool), ("@position", (uint)index));
      await cmd.ExecuteNonQueryAsync(ct);
    }
  }

  private static async Task AuditAsync(
    MySqlConnection c,
    MySqlTransaction t,
    ulong actorId,
    ulong orgId,
    uint presetId,
    string action,
    CancellationToken ct,
    MaterialPresetCatalogWriteValues? values = null)
  {
    var details = values is null ? null : JsonSerializer.Serialize(new
    {
      name = values.Name,
      category = values.Category,
      itemCount = values.Items.Count
    });
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'material_preset', @id, @details);
      """, ("@org", orgId), ("@actor", actorId), ("@action", action),
      ("@id", presetId.ToString(CultureInfo.InvariantCulture)),
      ("@details", (object?)details ?? DBNull.Value));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  public Task<MaterialPresetCatalogResponseDto> GetAllAsync(ulong actorId, ulong orgId, CancellationToken ct) =>
    ExecuteAsync(actorId, orgId, "Material.view", async (c, t) =>
    {
      var org = orgId.ToString(CultureInfo.InvariantCulture);
      var presets = new List<MaterialPresetCatalogDto>();
      await using (var cmd = Command(c, t, """
        SELECT id, name, category, revision
        FROM material_presets
        WHERE organization_id = @org AND archived_at IS NULL
        ORDER BY name, id;
        """, ("@org", orgId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          presets.Add(new MaterialPresetCatalogDto(
            reader.GetUInt32(0), org, reader.GetString(1), reader.GetString(2), reader.GetUInt32(3), []));
      }

      if (presets.Count == 0)
        return new MaterialPresetCatalogResponseDto(org, presets);

      var lookup = presets.ToDictionary(preset => preset.Id);
      await using (var cmd = Command(c, t, """
        SELECT i.preset_id, i.id, i.name, i.amount, i.is_pool
        FROM material_preset_items i
        JOIN material_presets p ON p.organization_id = i.organization_id AND p.id = i.preset_id
        WHERE i.organization_id = @org AND p.archived_at IS NULL
        ORDER BY i.preset_id, i.position, i.id;
        """, ("@org", orgId)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        while (await reader.ReadAsync(ct))
          lookup[reader.GetUInt32(0)].Items.Add(new MaterialPresetCatalogItemDto(
            reader.GetUInt32(1), reader.GetString(2), reader.GetUInt32(3), reader.GetBoolean(4)));
      }

      return new MaterialPresetCatalogResponseDto(org, presets);
    }, ct);

  public Task<uint> CreateAsync(
    ulong actorId,
    ulong orgId,
    MaterialPresetCatalogWriteValues values,
    CancellationToken ct) =>
    ExecuteAsync(actorId, orgId, "Material.create", async (c, t) =>
    {
      await using var cmd = Command(c, t, """
        INSERT INTO material_presets (organization_id, name, category)
        VALUES (@org, @name, @category);
        """, ("@org", orgId), ("@name", values.Name), ("@category", values.Category));
      await cmd.ExecuteNonQueryAsync(ct);
      var id = checked((uint)cmd.LastInsertedId);
      await ReplaceItemsAsync(c, t, orgId, id, values.Items, ct);
      await AuditAsync(c, t, actorId, orgId, id, "MaterialPreset.create", ct, values);
      return id;
    }, ct);

  public Task UpdateAsync(
    ulong actorId,
    ulong orgId,
    uint presetId,
    MaterialPresetCatalogWriteValues values,
    CancellationToken ct) =>
    ExecuteAsync(actorId, orgId, "Material.edit", async (c, t) =>
    {
      await LockPresetAsync(c, t, orgId, presetId, values.Revision!.Value, ct);
      await using var cmd = Command(c, t, """
        UPDATE material_presets
        SET name = @name, category = @category, revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", presetId), ("@name", values.Name), ("@category", values.Category));
      await cmd.ExecuteNonQueryAsync(ct);
      await ReplaceItemsAsync(c, t, orgId, presetId, values.Items, ct);
      await AuditAsync(c, t, actorId, orgId, presetId, "MaterialPreset.edit", ct, values);
      return true;
    }, ct);

  public Task ArchiveAsync(ulong actorId, ulong orgId, uint presetId, uint revision, CancellationToken ct) =>
    ExecuteAsync(actorId, orgId, "Material.delete", async (c, t) =>
    {
      await LockPresetAsync(c, t, orgId, presetId, revision, ct);
      await using var cmd = Command(c, t, """
        UPDATE material_presets
        SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", presetId));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditAsync(c, t, actorId, orgId, presetId, "MaterialPreset.delete", ct);
      return true;
    }, ct);
}
