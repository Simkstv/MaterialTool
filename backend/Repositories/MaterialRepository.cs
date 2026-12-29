using Backend.Models;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using System.Data;
using System.Globalization;
using Backend.Services;

using MySqlConnector;

namespace Backend.Repositories;

public sealed class MaterialRepository(
  DatabaseService databaseService
)
{
  // --------------------------------------------------
  // Alle Materialien einer Organisation abrufen
  // --------------------------------------------------

  public async Task<List<Material>> GetAllAsync(
    ulong organizationId,
    CancellationToken ct = default
  )
  {
    await using var connection =
      await databaseService.OpenConnectionAsync(ct);

    const string sql = """
      SELECT
        id,
        organization_id,
        parent_id,
        name,
        description,
        quantity,
        target_quantity,
        category,
        subcategory,
        location,
        status,
        material_condition,
        inventory_number,
        is_container,
        created_at,
        updated_at,
        archived_at
      FROM materials
      WHERE organization_id = @organizationId
        AND archived_at IS NULL
      ORDER BY name, id;
      """;

    await using var command =
      new MySqlCommand(sql, connection);

    command.Parameters.AddWithValue(
      "@organizationId",
      organizationId
    );

    await using var reader =
      await command.ExecuteReaderAsync(ct);

    var materials = new List<Material>();

    while (await reader.ReadAsync(ct))
    {
      materials.Add(MapMaterial(reader));
    }

    return materials;
  }

  // All material writes for an organization take the same organization lock.
  // The permission check, mutation and audit record are in one transaction.
  private async Task<T> WriteMaterial<T>(ulong actorId, ulong orgId, string permission,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> write, CancellationToken ct)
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
    var result = await write(c, t, granted);
    await t.CommitAsync(ct);
    return result;
  }

  private static void RequireMaterialPermission(HashSet<string> granted, string permission)
  {
    if (!granted.Contains(permission) && !granted.Contains("Material.all"))
      throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für diese Aktion.");
  }

  private static MySqlCommand Command(MySqlConnection c, MySqlTransaction t, string sql,
    params (string Name, object Value)[] parameters)
  {
    var command = new MySqlCommand(sql, c, t);
    foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
    return command;
  }

  private static async Task<uint> LockMaterial(MySqlConnection c, MySqlTransaction t,
    ulong orgId, uint id, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT quantity FROM materials
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", id));
    var quantity = await cmd.ExecuteScalarAsync(ct);
    if (quantity is null || quantity is DBNull)
      throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
    return Convert.ToUInt32(quantity);
  }

  private static async Task AuditMaterial(MySqlConnection c, MySqlTransaction t,
    ulong actorId, ulong orgId, uint id, string action, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id)
      VALUES (@org, @actor, @action, 'material', @id);
      """, ("@org", orgId), ("@actor", actorId), ("@action", action),
      ("@id", id.ToString(CultureInfo.InvariantCulture)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  // Called only inside WriteMaterial after acquiring the organization's row lock.
  private static async Task ValidateHierarchyAsync(MySqlConnection c, MySqlTransaction t,
    ulong orgId, uint? targetId, uint? parentId, bool isContainer, CancellationToken ct)
  {
    var nodes = new Dictionary<uint, MaterialHierarchyNode>();
    await using var cmd = Command(c, t, """
      SELECT id, parent_id, is_container FROM materials
      WHERE organization_id = @org AND archived_at IS NULL;
      """, ("@org", orgId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
      nodes.Add(reader.GetUInt32(0), new MaterialHierarchyNode(
        reader.IsDBNull(1) ? null : reader.GetUInt32(1), reader.GetBoolean(2)));
    MaterialHierarchyPolicy.Validate(nodes, targetId, parentId, isContainer);
  }

  public Task<uint> CreateAsync(ulong actorId, ulong orgId, MaterialWriteValues values, CancellationToken ct) =>
    WriteMaterial<uint>(actorId, orgId, "Material.create", async (c, t, granted) =>
    {
      if (values.ParentId.HasValue)
        await ValidateHierarchyAsync(c, t, orgId, null, values.ParentId, values.IsContainer ?? false, ct);
      return await InsertMaterialAsync(c, t, actorId, orgId, values, ct);
    }, ct);

  private static async Task<uint> InsertMaterialAsync(MySqlConnection c, MySqlTransaction t,
    ulong actorId, ulong orgId, MaterialWriteValues values, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      INSERT INTO materials (organization_id, name, category, location, quantity, status, parent_id, is_container)
      VALUES (@org, @name, @category, @location, @quantity, @status, @parent, @container);
      """, ("@org", orgId), ("@name", values.Name), ("@category", values.Category),
      ("@location", values.Location), ("@quantity", values.Quantity), ("@status", values.Status),
      ("@parent", (object?)values.ParentId ?? DBNull.Value), ("@container", values.IsContainer ?? false));
    await cmd.ExecuteNonQueryAsync(ct);
    var id = checked((uint)cmd.LastInsertedId);
    // The public inventory number is stable across renames and moves. It is
    // assigned before commit, using the same format as migration 006.
    await using (var number = Command(c, t, """
      UPDATE materials SET inventory_number = CONCAT('VP-', organization_id, '-', id)
      WHERE organization_id = @org AND id = @id;
      """, ("@org", orgId), ("@id", id)))
    {
      await number.ExecuteNonQueryAsync(ct);
    }
    await AuditMaterial(c, t, actorId, orgId, id, "Material.create", ct);
    return id;
  }

  // One transaction and the existing organization lock cover the entire batch.
  // Every parent ID is created here; the client cannot reference existing or foreign IDs.
  public Task<List<uint>> CreateFromPresetAsync(ulong actorId, ulong orgId, MaterialPresetValues preset, CancellationToken ct) =>
    WriteMaterial<List<uint>>(actorId, orgId, "Material.create", async (c, t, granted) =>
    {
      var ids = new List<uint>();
      var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      if (preset.CreateGroups)
      {
        await using var cmd = Command(c, t, """
          SELECT name FROM materials WHERE organization_id = @org AND is_container = TRUE;
          """, ("@org", orgId));
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) names.Add(reader.GetString(0));
      }
      long sequence = 1;
      for (var set = 0; set < preset.Count; set++)
      {
        uint? parentId = null;
        if (preset.CreateGroups)
        {
          string name;
          do { name = $"{preset.Group.Name} {(sequence++).ToString(CultureInfo.InvariantCulture)}"; }
          while (!names.Add(name));
          parentId = await InsertMaterialAsync(c, t, actorId, orgId, preset.Group with { Name = name }, ct);
          ids.Add(parentId.Value);
        }
        foreach (var line in preset.Items.Where(line => !line.IsPool))
          ids.Add(await InsertMaterialAsync(c, t, actorId, orgId,
            line.Material with { ParentId = parentId }, ct));
      }
      foreach (var line in preset.Items.Where(line => line.IsPool))
      {
        var quantity = checked(line.Material.Quantity * (uint)preset.Count);
        ids.Add(await InsertMaterialAsync(c, t, actorId, orgId,
          line.Material with { Quantity = quantity }, ct));
      }
      return ids;
    }, ct);

  public Task UpdateAsync(ulong actorId, ulong orgId, uint id, MaterialWriteValues values, CancellationToken ct) =>
    WriteMaterial<bool>(actorId, orgId, "Material.edit", async (c, t, granted) =>
    {
      var quantity = await LockMaterial(c, t, orgId, id, ct);
      if (quantity != values.Quantity) RequireMaterialPermission(granted, "Material.stock");
      if (values.IsContainer.HasValue)
        await ValidateHierarchyAsync(c, t, orgId, id, values.ParentId, values.IsContainer.Value, ct);
      await using var cmd = Command(c, t, """
        UPDATE materials SET name = @name, category = @category, location = @location,
          quantity = @quantity, status = @status,
          parent_id = CASE WHEN @hierarchy THEN @parent ELSE parent_id END,
          is_container = CASE WHEN @hierarchy THEN @container ELSE is_container END,
          inventory_number = COALESCE(inventory_number, CONCAT('VP-', organization_id, '-', id))
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", id), ("@name", values.Name), ("@category", values.Category),
        ("@location", values.Location), ("@quantity", values.Quantity), ("@status", values.Status),
        ("@hierarchy", values.IsContainer.HasValue), ("@parent", (object?)values.ParentId ?? DBNull.Value),
        ("@container", values.IsContainer ?? false));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditMaterial(c, t, actorId, orgId, id, "Material.edit", ct);
      return true;
    }, ct);

  public Task DeleteAsync(ulong actorId, ulong orgId, uint id, CancellationToken ct) =>
    WriteMaterial<bool>(actorId, orgId, "Material.delete", async (c, t, granted) =>
    {
      await LockMaterial(c, t, orgId, id, ct);
      await using (var children = Command(c, t, """
        SELECT id FROM materials WHERE organization_id = @org AND parent_id = @id
          AND archived_at IS NULL LIMIT 1 FOR UPDATE;
        """, ("@org", orgId), ("@id", id)))
      {
        if (await children.ExecuteScalarAsync(ct) is not null)
          throw new AppException(409, "MATERIAL_HAS_CHILDREN", "Der Container enthält noch aktive Materialien.");
      }
      await using var cmd = Command(c, t, """
        UPDATE materials SET archived_at = UTC_TIMESTAMP(6)
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", id));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditMaterial(c, t, actorId, orgId, id, "Material.delete", ct);
      return true;
    }, ct);

  // --------------------------------------------------
  // Datenbankeintrag in ein Material-Model umwandeln
  // --------------------------------------------------

  private static Material MapMaterial(
    MySqlDataReader reader
  )
  {
    return new Material
    {
      Id = reader.GetUInt32(
        reader.GetOrdinal("id")
      ),

      OrganizationId = reader.GetUInt64(
        reader.GetOrdinal("organization_id")
      ),

      ParentId = reader.IsDBNull(
        reader.GetOrdinal("parent_id")
      )
        ? null
        : reader.GetUInt32(
            reader.GetOrdinal("parent_id")
          ),

      Name = reader.GetString("name"),

      Description = reader.IsDBNull(
        reader.GetOrdinal("description")
      )
        ? null
        : reader.GetString("description"),

      Quantity = reader.GetUInt32(
        reader.GetOrdinal("quantity")
      ),

      TargetQuantity = reader.IsDBNull(
        reader.GetOrdinal("target_quantity")
      )
        ? null
        : reader.GetUInt32(
            reader.GetOrdinal("target_quantity")
          ),

      Category = reader.GetString("category"),

      SubCategory = reader.IsDBNull(
        reader.GetOrdinal("subcategory")
      )
        ? null
        : reader.GetString("subcategory"),

      Location = reader.GetString("location"),

      Status = reader.GetString("status"),

      Condition = reader.GetString(
        "material_condition"
      ),

      InventoryNumber = reader.IsDBNull(reader.GetOrdinal("inventory_number"))
        ? null
        : reader.GetString("inventory_number"),

      IsContainer = reader.GetBoolean(
        "is_container"
      ),

      CreatedAt = reader.GetDateTime(
        "created_at"
      ),

      UpdatedAt = reader.GetDateTime(
        "updated_at"
      ),

      ArchivedAt = reader.IsDBNull(
        reader.GetOrdinal("archived_at")
      )
        ? null
        : reader.GetDateTime("archived_at")
    };
  }
}