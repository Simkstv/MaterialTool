using Backend.Models;
using Backend.Repositories;
using Backend.Exceptions;

namespace Backend.Services;

public sealed class MaterialService(
  MaterialRepository materials,
  UserRepository users
)
{
  public async Task<List<Materials>> GetAllAsync(
    ulong userId,
    ulong organizationId,
    CancellationToken ct = default
  )
  {
    var permissions = await users.GetOrganizationPermissionsAsync(
      userId,
      organizationId,
      ct
    );

    if (
      !permissions.Contains("Material.view") && !permissions.Contains("Material.all")
    )
    {
      thwor new AppException(
        StatusCodes.Status403Forbidden,
        "MATERIAL_ACCES_DENIED",
        "Du hast keine Berechtigung, Material anzusehen."
      );
    }
    return await materials.GetAllAsync(
      organizationId,
      ct
    );
  }
}