namespace Backend.DTOs.Auth;

public sealed class UpdateProfileRequest
{
  public string? FirstName { get; init; }
  public string? LastName { get; init; }
}

public sealed class UpdateAvatarRequest
{
  public string? AvatarKey { get; init; }
}

public sealed class ChangePasswordRequest
{
  public string? CurrentPassword { get; init; }
  public string? NewPassword { get; init; }
}

public sealed class ConfirmPasswordRequest
{
  public string? Password { get; init; }
}

public static class AvatarCatalog
{
  private static readonly HashSet<string> Allowed = new(StringComparer.Ordinal)
  {
    "Default",
    "Biber",
    "Woelflinge",
    "Jungpfadfinder",
    "Pfadfinder",
    "Rover",
    "Leiter",
    "Woodbadge"
  };

  public static bool IsAllowed(string? avatarKey) =>
    !string.IsNullOrEmpty(avatarKey) && Allowed.Contains(avatarKey);
}
