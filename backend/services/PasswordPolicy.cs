namespace Backend.Services;

public static class PasswordPolicy
{
  public const int MinLength = 15;
  public const int MaxLength = 1024;

  public const string RequirementMessage =
    "Das Passwort muss 15 bis 1024 Zeichen lang sein.";

  public static bool IsValid(string? password) =>
    !string.IsNullOrWhiteSpace(password) &&
    password.Length is >= MinLength and <= MaxLength;
}
