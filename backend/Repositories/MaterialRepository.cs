using Backend.Models;
using Backend.DTOs.Material;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using System.Data;
using System.Globalization;
using System.Text.Json;
using Backend.Services;

using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class MaterialRepository(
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
        revision,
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

    var materials = new List<Material>();

    await using (var reader = await command.ExecuteReaderAsync(ct))
    {
      while (await reader.ReadAsync(ct))
      {
        materials.Add(MapMaterial(reader));
      }
    }

    if (materials.Count > 0)
    {
      await PopulateLastCheckedAsync(connection, organizationId, materials, ct);
      await PopulateNextBookingsAsync(connection, organizationId, materials, ct);
    }

    return materials;
  }

  private static async Task PopulateLastCheckedAsync(
    MySqlConnection connection,
    ulong organizationId,
    List<Material> materials,
    CancellationToken ct
  )
  {
    var latest = new Dictionary<uint, (DateTime Timestamp, string? By, string Source)>();
    var materialIds = new HashSet<uint>(materials.Select(m => m.Id));

    async Task MergeSourceAsync(string tableName, string sql, string source)
    {
      await using (var checkCmd = new MySqlCommand("""
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = @table
        LIMIT 1;
        """, connection))
      {
        checkCmd.Parameters.AddWithValue("@table", tableName);
        if (await checkCmd.ExecuteScalarAsync(ct) is null) return;
      }

      await using var cmd = new MySqlCommand(sql, connection);
      cmd.Parameters.AddWithValue("@organizationId", organizationId);
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        var materialId = reader.GetUInt32(0);
        if (!materialIds.Contains(materialId)) continue;
        var timestamp = reader.GetDateTime(1);
        if (latest.TryGetValue(materialId, out var existing) && existing.Timestamp >= timestamp) continue;
        var firstname = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
        var lastname = reader.IsDBNull(3) ? "" : reader.GetString(3).Trim();
        var fullName = string.Join(' ', new[] { firstname, lastname }.Where(part => part.Length > 0));
        latest[materialId] = (timestamp, fullName.Length > 0 ? fullName : null, source);
      }
    }

    await MergeSourceAsync("material_log_entries", """
      SELECT ranked.material_id, ranked.created_at, ranked.firstname, ranked.lastname
      FROM (
        SELECT
          e.material_id,
          e.created_at,
          u.firstname,
          u.lastname,
          ROW_NUMBER() OVER (PARTITION BY e.material_id ORDER BY e.created_at DESC, e.id DESC) AS rn
        FROM material_log_entries e
        LEFT JOIN users u ON u.id = e.author_user_id
        WHERE e.organization_id = @organizationId
          AND e.entry_type = 'check'
          AND e.archived_at IS NULL
      ) ranked
      WHERE ranked.rn = 1;
      """, "log");

    await MergeSourceAsync("material_returns", """
      SELECT ranked.material_id, ranked.returned_at, ranked.firstname, ranked.lastname
      FROM (
        SELECT
          r.material_id,
          r.returned_at,
          u.firstname,
          u.lastname,
          ROW_NUMBER() OVER (PARTITION BY r.material_id ORDER BY r.returned_at DESC, r.id DESC) AS rn
        FROM material_returns r
        LEFT JOIN users u ON u.id = r.returned_by_user_id
        WHERE r.organization_id = @organizationId
          AND r.archived_at IS NULL
          AND r.corrected_by_return_id IS NULL
      ) ranked
      WHERE ranked.rn = 1;
      """, "return");

    foreach (var material in materials)
    {
      if (latest.TryGetValue(material.Id, out var entry))
      {
        material.LastChecked = new MaterialLastChecked(
          entry.Timestamp.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture),
          entry.By,
          entry.Source);
      }
    }
  }

  private static async Task PopulateNextBookingsAsync(
    MySqlConnection connection,
    ulong organizationId,
    List<Material> materials,
    CancellationToken ct
  )
  {
    var actionsModuleEnabled = false;
    await using (var modCmd = new MySqlCommand("""
      SELECT disabled_modules FROM organizations
      WHERE id = @organizationId AND status = 'active';
      """, connection))
    {
      modCmd.Parameters.AddWithValue("@organizationId", organizationId);
      var mask = await modCmd.ExecuteScalarAsync(ct);
      if (mask is not null && mask is not DBNull)
        actionsModuleEnabled = (Convert.ToInt32(mask, CultureInfo.InvariantCulture) & OrganizationModulePolicy.Actions) == 0;
    }

    if (!actionsModuleEnabled) return;

    async Task<bool> ExistsAsync(string tableName)
    {
      await using var checkCmd = new MySqlCommand("""
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = @table
        LIMIT 1;
        """, connection);
      checkCmd.Parameters.AddWithValue("@table", tableName);
      return await checkCmd.ExecuteScalarAsync(ct) is not null;
    }

    if (!await ExistsAsync("actions")) return;

    var materialIds = new HashSet<uint>(materials.Select(m => m.Id));
    var today = DateOnly.FromDateTime(DateTime.UtcNow).ToDateTime(TimeOnly.MinValue);
    var earliest = new Dictionary<uint, (DateOnly Start, DateOnly End, ulong ActionId, string ActionName)>();

    void Consider(uint materialId, ulong actionId, string actionName, DateOnly startDate, DateOnly endDate)
    {
      if (!materialIds.Contains(materialId)) return;
      if (earliest.TryGetValue(materialId, out var current))
      {
        if (startDate > current.Start) return;
        if (startDate == current.Start && endDate > current.End) return;
        if (startDate == current.Start && endDate == current.End && actionId >= current.ActionId) return;
      }
      earliest[materialId] = (startDate, endDate, actionId, actionName);
    }

    // 1. Direct planner block material bookings.
    if (await ExistsAsync("action_planner_blocks") && await ExistsAsync("action_planner_block_materials"))
    {
      await using var cmd = new MySqlCommand("""
        SELECT bm.material_id, a.id, a.title, b.block_date
        FROM action_planner_block_materials bm
        JOIN action_planner_blocks b
          ON b.organization_id = bm.organization_id AND b.id = bm.block_id
        JOIN actions a
          ON a.organization_id = b.organization_id AND a.id = b.action_id
        WHERE bm.organization_id = @organizationId
          AND b.archived_at IS NULL
          AND a.archived_at IS NULL
          AND b.block_date >= @today
        ORDER BY b.block_date ASC, a.id ASC;
        """, connection);
      cmd.Parameters.AddWithValue("@organizationId", organizationId);
      cmd.Parameters.AddWithValue("@today", today);
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct))
      {
        var blockDate = DateOnly.FromDateTime(reader.GetDateTime(3));
        Consider(reader.GetUInt32(0), reader.GetUInt64(1), reader.GetString(2), blockDate, blockDate);
      }
    }

    // 2. Action material list bookings (direct and via material groups).
    if (await ExistsAsync("action_material_items"))
    {
      await using (var cmd = new MySqlCommand("""
        SELECT ami.material_id, a.id, a.title, a.start_date, a.end_date
        FROM action_material_items ami
        JOIN actions a
          ON a.organization_id = ami.organization_id AND a.id = ami.action_id
        WHERE ami.organization_id = @organizationId
          AND ami.material_id IS NOT NULL
          AND ami.archived_at IS NULL
          AND a.archived_at IS NULL
          AND a.end_date >= @today
        ORDER BY a.start_date ASC, a.end_date ASC, a.id ASC;
        """, connection))
      {
        cmd.Parameters.AddWithValue("@organizationId", organizationId);
        cmd.Parameters.AddWithValue("@today", today);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
          Consider(
            reader.GetUInt32(0),
            reader.GetUInt64(1),
            reader.GetString(2),
            DateOnly.FromDateTime(reader.GetDateTime(3)),
            DateOnly.FromDateTime(reader.GetDateTime(4)));
        }
      }

      if (await ExistsAsync("material_groups") && await ExistsAsync("material_group_items"))
      {
        await using var cmd = new MySqlCommand("""
          SELECT gi.material_id, a.id, a.title, a.start_date, a.end_date
          FROM action_material_items ami
          JOIN actions a
            ON a.organization_id = ami.organization_id AND a.id = ami.action_id
          JOIN material_groups g
            ON g.organization_id = ami.organization_id AND g.id = ami.group_id
          JOIN material_group_items gi
            ON gi.organization_id = g.organization_id AND gi.group_id = g.id
          WHERE ami.organization_id = @organizationId
            AND ami.group_id IS NOT NULL
            AND ami.archived_at IS NULL
            AND a.archived_at IS NULL
            AND g.archived_at IS NULL
            AND a.end_date >= @today
          ORDER BY a.start_date ASC, a.end_date ASC, a.id ASC;
          """, connection);
        cmd.Parameters.AddWithValue("@organizationId", organizationId);
        cmd.Parameters.AddWithValue("@today", today);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
          Consider(
            reader.GetUInt32(0),
            reader.GetUInt64(1),
            reader.GetString(2),
            DateOnly.FromDateTime(reader.GetDateTime(3)),
            DateOnly.FromDateTime(reader.GetDateTime(4)));
        }
      }
    }

    foreach (var material in materials)
    {
      if (earliest.TryGetValue(material.Id, out var booking))
      {
        material.NextBooking = new MaterialNextBooking(
          booking.ActionId.ToString(CultureInfo.InvariantCulture),
          booking.ActionName,
          FormatBookingDateRange(booking.Start, booking.End));
      }
    }
  }

  private static string FormatBookingDateRange(DateOnly start, DateOnly end)
  {
    if (start == end)
      return start.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
    if (start.Year == end.Year)
      return $"{start.ToString("dd.MM.", CultureInfo.InvariantCulture)}–{end.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}";
    return $"{start.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}–{end.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)}";
  }

  // All material writes for an organization take the same organization lock.
  // The permission check, mutation and audit record are in one transaction.
  private async Task<T> WriteMaterial<T>(ulong actorId, ulong orgId, string permission,
    Func<MySqlConnection, MySqlTransaction, HashSet<string>, Task<T>> write, CancellationToken ct,
    int module = OrganizationModulePolicy.Material)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await using (var cmd = Command(c, t, """
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active' FOR UPDATE;
      """, ("@org", orgId)))
    {
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull || (Convert.ToInt32(mask) & module) != 0)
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

  private static async Task<MaterialWriteValues> LockMaterial(MySqlConnection c, MySqlTransaction t,
    ulong orgId, uint id, uint revision, CancellationToken ct)
  {
    await using var cmd = Command(c, t, """
      SELECT name, category, location, quantity, status, is_container, parent_id, revision FROM materials
      WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE;
      """, ("@org", orgId), ("@id", id));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
      throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
    if (reader.GetUInt32(7) != revision)
      throw new AppException(409, "MATERIAL_REVISION_CONFLICT", "Das Material wurde zwischenzeitlich geändert. Öffne es erneut.");
    return new MaterialWriteValues(reader.GetString(0), reader.GetString(1), reader.GetString(2),
      reader.GetUInt32(3), reader.GetString(4), reader.GetBoolean(5),
      reader.IsDBNull(6) ? null : reader.GetUInt32(6));
  }

  private static async Task AuditMaterial(MySqlConnection c, MySqlTransaction t,
    ulong actorId, ulong orgId, uint id, string action, CancellationToken ct,
    IReadOnlyList<MaterialHistoryChange>? changes = null)
  {
    await using var cmd = Command(c, t, """
      INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
      VALUES (@org, @actor, @action, 'material', @id, @details);
      """, ("@org", orgId), ("@actor", actorId), ("@action", action),
      ("@id", id.ToString(CultureInfo.InvariantCulture)),
      ("@details", changes is null ? (object)DBNull.Value : JsonSerializer.Serialize(changes)));
    await cmd.ExecuteNonQueryAsync(ct);
  }

  public async Task<MaterialHistoryPage> GetHistoryAsync(ulong orgId, uint materialId, ulong? beforeId,
    CancellationToken ct)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);
    // Archived materials are deliberately retained for authorized history reads.
    await using (var exists = new MySqlCommand("SELECT 1 FROM materials WHERE organization_id = @org AND id = @id;", c))
    {
      exists.Parameters.AddWithValue("@org", orgId);
      exists.Parameters.AddWithValue("@id", materialId);
      if (await exists.ExecuteScalarAsync(ct) is null)
        throw new AppException(404, "MATERIAL_NOT_FOUND", "Das Material wurde nicht gefunden.");
    }
    const int pageSize = 100;
    await using var cmd = new MySqlCommand("""
      SELECT a.id, a.action, CONCAT_WS(' ', u.firstname, u.lastname), a.created_at, a.details
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.organization_id = @org AND a.target_type = 'material' AND a.target_id = @target
        AND a.action IN ('Material.create', 'Material.edit', 'Material.delete')
        AND (@before IS NULL OR a.id < @before)
      ORDER BY a.id DESC LIMIT 101;
      """, c);
    cmd.Parameters.AddWithValue("@org", orgId);
    cmd.Parameters.AddWithValue("@target", materialId.ToString(CultureInfo.InvariantCulture));
    cmd.Parameters.AddWithValue("@before", (object?)beforeId ?? DBNull.Value);
    var entries = new List<MaterialHistoryEntry>();
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
      var action = reader.GetString(1);
      var actor = reader.IsDBNull(2) ? "" : reader.GetString(2).Trim();
      var details = action == "Material.edit" && !reader.IsDBNull(4) ? reader.GetString(4) : null;
      entries.Add(new MaterialHistoryEntry(reader.GetUInt64(0).ToString(CultureInfo.InvariantCulture),
        action, actor.Length == 0 ? "Unbekannt" : actor,
        // DATETIME has no zone. Preserve the stored wall-clock time, not an invented UTC offset.
        reader.GetDateTime(3).ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture),
        MaterialHistoryChanges.Read(details)));
    }
    var hasMore = entries.Count > pageSize;
    if (hasMore) entries.RemoveAt(pageSize);
    return new MaterialHistoryPage(orgId.ToString(CultureInfo.InvariantCulture), materialId, entries,
      hasMore ? entries[^1].Id : null);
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
    // The organization row is already locked by WriteMaterial, including preset batches.
    string code;
    ulong sequence;
    await using (var state = Command(c, t, """
      SELECT inventory_code, inventory_sequence FROM organizations WHERE id = @org;
      """, ("@org", orgId)))
    await using (var reader = await state.ExecuteReaderAsync(ct))
    {
      if (!await reader.ReadAsync(ct) || reader.IsDBNull(0))
        throw new AppException(409, "INVENTORY_CODE_REQUIRED", "Bitte lege zuerst ein Inventarkürzel in den Organisationseinstellungen fest.");
      code = reader.GetString(0);
      sequence = reader.GetUInt64(1);
    }
    if (sequence >= 999999)
      throw new AppException(409, "INVENTORY_SEQUENCE_EXHAUSTED", "Der Inventarnummernkreis ist ausgeschöpft.");
    sequence++;
    await using (var counter = Command(c, t, """
      UPDATE organizations SET inventory_sequence = @sequence WHERE id = @org;
      """, ("@sequence", sequence), ("@org", orgId)))
      await counter.ExecuteNonQueryAsync(ct);
    var inventoryNumber = code + "-" + sequence.ToString("D6", CultureInfo.InvariantCulture);
    await using (var number = Command(c, t, """
      UPDATE materials SET inventory_number = @number
      WHERE organization_id = @org AND id = @id;
      """, ("@org", orgId), ("@id", id), ("@number", inventoryNumber)))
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

  public Task UpdateAsync(ulong actorId, ulong orgId, uint id, uint revision, MaterialWriteValues values, CancellationToken ct) =>
    WriteMaterial<bool>(actorId, orgId, "Material.edit", async (c, t, granted) =>
    {
      var before = await LockMaterial(c, t, orgId, id, revision, ct);
      if (before.Quantity != values.Quantity) RequireMaterialPermission(granted, "Material.stock");
      if (values.IsContainer.HasValue)
        await ValidateHierarchyAsync(c, t, orgId, id, values.ParentId, values.IsContainer.Value, ct);
      await using var cmd = Command(c, t, """
        UPDATE materials SET name = @name, category = @category, location = @location,
          quantity = @quantity, status = @status,
          parent_id = CASE WHEN @hierarchy THEN @parent ELSE parent_id END,
          is_container = CASE WHEN @hierarchy THEN @container ELSE is_container END,
          inventory_number = COALESCE(inventory_number, CONCAT('VP-', organization_id, '-', id)),
          revision = revision + 1
        WHERE organization_id = @org AND id = @id AND archived_at IS NULL;
        """, ("@org", orgId), ("@id", id), ("@name", values.Name), ("@category", values.Category),
        ("@location", values.Location), ("@quantity", values.Quantity), ("@status", values.Status),
        ("@hierarchy", values.IsContainer.HasValue), ("@parent", (object?)values.ParentId ?? DBNull.Value),
        ("@container", values.IsContainer ?? false));
      await cmd.ExecuteNonQueryAsync(ct);
      await AuditMaterial(c, t, actorId, orgId, id, "Material.edit", ct, MaterialHistoryChanges.Between(before, values));
      return true;
    }, ct);

  public Task DeleteAsync(ulong actorId, ulong orgId, uint id, uint revision, CancellationToken ct) =>
    WriteMaterial<bool>(actorId, orgId, "Material.delete", async (c, t, granted) =>
    {
      await LockMaterial(c, t, orgId, id, revision, ct);
      await using (var children = Command(c, t, """
        SELECT id FROM materials WHERE organization_id = @org AND parent_id = @id
          AND archived_at IS NULL LIMIT 1 FOR UPDATE;
        """, ("@org", orgId), ("@id", id)))
      {
        if (await children.ExecuteScalarAsync(ct) is not null)
          throw new AppException(409, "MATERIAL_HAS_CHILDREN", "Der Container enthält noch aktive Materialien.");
      }
      await using var cmd = Command(c, t, """
        UPDATE materials SET archived_at = UTC_TIMESTAMP(6), revision = revision + 1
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

      Revision = reader.GetUInt32(reader.GetOrdinal("revision")),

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