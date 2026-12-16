using Backend.Models;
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