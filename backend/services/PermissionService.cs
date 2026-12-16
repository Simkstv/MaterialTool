using Backend.Exceptions;
using Backend.Repositories;

namespace Backend.Services;

public sealed class PermissionService(UserRepository users)
{
  public async Task RequireOrganizationPermissionAsync(
    ulong userId,
    ulong organizationId,
    string permission,
    CancellationToken ct = default
  )
  {
    var permissions = await users.GetOrganizationPermissionsAsync(
      userId,
      organizationId,
      ct
    );

    EnsureGranted(permissions, permission);
  }

  public async Task RequirePlatformPermissionAsync(
    ulong userId,
    string permission,
    CancellationToken ct = default
  )
  {
    var permissions =
      await users.GetPlatformPermissionsAsync(userId, ct);

    EnsureGranted(permissions, permission);
  }

  private static void EnsureGranted(
    IEnumerable<string> permissions,
    string permission
  )
  {
    // Die vorhandenen *.all-Rechte sind nach dem ersten
    // Segment des Berechtigungsschlüssels gruppiert.
    var separator = permission.IndexOf('.');
    var wildcard = separator > 0
      ? permission[..separator] + ".all"
      : permission;

    if (
      !permissions.Contains(permission, StringComparer.Ordinal) &&
      !permissions.Contains(wildcard, StringComparer.Ordinal)
    )
    {
      throw new AppException(
        StatusCodes.Status403Forbidden,
        "ACCESS_DENIED",
        "Du hast keine Berechtigung für diese Aktion."
      );
    }
  }
}
