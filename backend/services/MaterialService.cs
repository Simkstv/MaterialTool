using Backend.DTOs.Organization;
using Backend.DTOs.Material;
using Backend.Models;
using Backend.Repositories;
using Backend.Exceptions;

namespace Backend.Services;

public sealed class MaterialService(
  MaterialRepository materials,
  PermissionService permissions,
  UserRepository users
)
{
  // --------------------------------------------------
  // Alle Materialien einer Organisation abrufen
  // --------------------------------------------------

  public async Task<List<Material>> GetAllAsync(
    ulong userId,
    ulong organizationId,
    CancellationToken ct = default
  )
  {
    await permissions.RequireOrganizationPermissionAsync(
      userId,
      organizationId,
      "Material.view",
      ct
    );

    await users.RequireOrganizationModuleEnabledAsync(organizationId, OrganizationModulePolicy.Material, ct);

    var result = await materials.GetAllAsync(
      organizationId,
      ct
    );

    return BuildMaterialTree(result);
  }

  public async Task<MaterialHistoryPage> GetHistoryAsync(ulong userId, ulong organizationId,
    uint materialId, ulong? beforeId, CancellationToken ct)
  {
    await permissions.RequireOrganizationPermissionAsync(userId, organizationId, "Material.view", ct);
    await permissions.RequireOrganizationPermissionAsync(userId, organizationId, "Material.history", ct);
    await users.RequireOrganizationModuleEnabledAsync(organizationId, OrganizationModulePolicy.Material, ct);
    if (materialId == 0 || beforeId == 0)
      throw new AppException(400, "INVALID_MATERIAL_HISTORY", "Ungültige Logbuch-Anfrage.");
    return await materials.GetHistoryAsync(organizationId, materialId, beforeId, ct);
  }

  public Task<uint> CreateAsync(ulong userId, ulong organizationId, MaterialWriteRequest request, CancellationToken ct) =>
    materials.CreateAsync(userId, organizationId, request.Validate(), ct);

  public Task<List<uint>> CreateFromPresetAsync(ulong userId, ulong organizationId, MaterialPresetRequest request, CancellationToken ct) =>
    materials.CreateFromPresetAsync(userId, organizationId, request.Validate(), ct);

  public Task UpdateAsync(ulong userId, ulong organizationId, uint materialId, uint revision, MaterialWriteRequest request, CancellationToken ct) =>
    materials.UpdateAsync(userId, organizationId, materialId, revision, request.Validate(), ct);

  public Task DeleteAsync(ulong userId, ulong organizationId, uint materialId, uint revision, CancellationToken ct) =>
    materials.DeleteAsync(userId, organizationId, materialId, revision, ct);

  public Task<MaterialGroupsDto> GetGroupsAsync(ulong userId, ulong organizationId, CancellationToken ct) =>
    materials.GetGroupsAsync(userId, organizationId, ct);

  public Task<MaterialGroupBookingsDto> GetGroupBookingsAsync(ulong userId, ulong organizationId,
    uint groupId, DateOnly? from, DateOnly? to, CancellationToken ct) =>
    materials.GetGroupBookingsAsync(userId, organizationId, groupId, from, to, ct);

  public Task<uint> CreateGroupAsync(ulong userId, ulong organizationId, MaterialGroupWriteRequest request, CancellationToken ct) =>
    materials.CreateGroupAsync(userId, organizationId, request.Validate(false), ct);

  public Task<MaterialGroupDto> UpdateGroupAsync(ulong userId, ulong organizationId, uint groupId, MaterialGroupWriteRequest request, CancellationToken ct) =>
    materials.UpdateGroupAsync(userId, organizationId, groupId, request.Validate(true), ct);

  public Task ArchiveGroupAsync(ulong userId, ulong organizationId, uint groupId, uint revision, CancellationToken ct) =>
    materials.ArchiveGroupAsync(userId, organizationId, groupId, revision, ct);

  // --------------------------------------------------
  // Verschachtelte Materialstruktur erstellen
  // --------------------------------------------------

  private static List<Material> BuildMaterialTree(
    List<Material> materials
  )
  {
    var lookup = materials.ToDictionary(
      material => material.Id
    );

    var rootMaterials = new List<Material>();

    // Ungültige zyklische Zuordnungen erkennen
    foreach (var material in materials)
    {
      var visited = new HashSet<uint>
      {
        material.Id
      };

      var current = material;

      while (
        current.ParentId is uint parentId &&
        lookup.TryGetValue(parentId, out var parent)
      )
      {
        if (!visited.Add(parent.Id))
        {
          throw new AppException(
            StatusCodes.Status500InternalServerError,
            "INVALID_MATERIAL_HIERARCHY",
            "Die Materialstruktur ist ungültig."
          );
        }

        current = parent;
      }
    }

    // Materialien ihren Containern zuordnen
    foreach (var material in materials)
    {
      if (
        material.ParentId.HasValue &&
        lookup.TryGetValue(
          material.ParentId.Value,
          out var parent
        )
      )
      {
        parent.Children.Add(material);
      }
      else
      {
        rootMaterials.Add(material);
      }
    }

    return rootMaterials;
  }
}