using System.Globalization;
using System.Net.Mail;
using System.Text.RegularExpressions;
using Backend.Exceptions;
using Backend.Services;

namespace Backend.DTOs.Auth;

public sealed record RegistrationOrganizationDto(string Id, string Name);

public sealed class CreateAccountRequestDto
{
  public string? OrganizationId { get; init; }
  /// <summary>Set instead of OrganizationId to request a new organization.</summary>
  public string? NewOrganizationName { get; init; }
  public string? FirstName { get; init; }
  public string? LastName { get; init; }
  public string? Email { get; init; }
  public string? Password { get; init; }
}

public sealed class ApproveOrganizationRequestDto
{
  public string? Name { get; init; }
  public string? Slug { get; init; }
}

public sealed class RejectAccountRequestDto
{
  public string? Reason { get; init; }
}

public sealed record AccountRequestDto(
  string Id,
  string? OrganizationId,
  string OrganizationName,
  bool IsNewOrganization,
  string FirstName,
  string LastName,
  string Email,
  string Status,
  string? ReviewedByUserId,
  string? ReviewedByName,
  DateTime? ReviewedAt,
  string? RejectionReason,
  DateTime CreatedAt
);

public sealed record AccountRequestApprovalDto(
  AccountRequestDto Request,
  string UserId
);

public sealed record ValidatedAccountRequest(
  ulong? OrganizationId,
  string? NewOrganizationName,
  string FirstName,
  string LastName,
  string Email,
  string Password
);

public static partial class AccountRequestValidation
{
  public const int MaxNameLength = 100;
  public const int MaxOrganizationNameLength = 150;
  public const int MaxEmailLength = 254;
  public const int MaxRejectionReasonLength = 255;

  private static readonly HashSet<string> AllowedStatuses = new(StringComparer.Ordinal)
  {
    "pending",
    "approved",
    "rejected"
  };

  [GeneratedRegex("^[1-9][0-9]{0,19}$")]
  private static partial Regex BigIntPattern();

  public static bool TryParseBigIntId(string? value, out ulong id)
  {
    id = 0;
    if (string.IsNullOrEmpty(value) || !BigIntPattern().IsMatch(value))
      return false;
    return ulong.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out id) && id > 0;
  }

  public static bool IsValidName(string? value, out string trimmed)
  {
    if (value is null || value.Any(char.IsControl))
    {
      trimmed = "";
      return false;
    }
    trimmed = value.Trim();
    return trimmed.Length is >= 1 and <= MaxNameLength;
  }

  public static bool IsValidOrganizationName(string? value, out string trimmed)
  {
    trimmed = value?.Trim() ?? "";
    return !trimmed.Any(char.IsControl) && trimmed.Length is >= 1 and <= MaxOrganizationNameLength;
  }

  public static bool IsValidEmail(string? value, out string normalized)
  {
    if (value is null || value.Any(char.IsControl))
    {
      normalized = "";
      return false;
    }
    normalized = value.Trim().ToLowerInvariant();
    if (normalized.Length is < 3 or > MaxEmailLength || normalized.Any(char.IsWhiteSpace))
      return false;

    try
    {
      var address = new MailAddress(normalized);
      return string.Equals(address.Address, normalized, StringComparison.OrdinalIgnoreCase)
        && address.Host.Contains('.');
    }
    catch (FormatException)
    {
      return false;
    }
  }

  public static bool IsValidStatus(string? value, out string? status)
  {
    if (string.IsNullOrWhiteSpace(value))
    {
      status = null;
      return true;
    }

    var trimmed = value.Trim().ToLowerInvariant();
    if (!AllowedStatuses.Contains(trimmed))
    {
      status = null;
      return false;
    }

    status = trimmed;
    return true;
  }

  public static bool IsValidRejectionReason(string? value, out string? trimmed)
  {
    if (string.IsNullOrWhiteSpace(value))
    {
      trimmed = null;
      return true;
    }

    if (value.Any(char.IsControl))
    {
      trimmed = null;
      return false;
    }

    var candidate = value.Trim();
    if (candidate.Length > MaxRejectionReasonLength)
    {
      trimmed = null;
      return false;
    }

    trimmed = candidate;
    return true;
  }

  public static ValidatedAccountRequest ValidateCreate(CreateAccountRequestDto request)
  {
    ulong? organizationId = null;
    string? newOrganizationName = null;
    if (request.NewOrganizationName is not null)
    {
      if (request.OrganizationId is not null || !IsValidOrganizationName(request.NewOrganizationName, out var name))
        throw new AppException(400, "INVALID_ORGANIZATION", "Bitte gib einen gültigen Namen für die neue Organisation ein (1 bis 150 Zeichen).");
      newOrganizationName = name;
    }
    else
    {
      if (!TryParseBigIntId(request.OrganizationId, out var id))
        throw new AppException(400, "INVALID_ORGANIZATION", "Bitte wähle eine gültige Organisation aus.");
      organizationId = id;
    }

    if (!IsValidName(request.FirstName, out var firstName) || !IsValidName(request.LastName, out var lastName))
      throw new AppException(400, "INVALID_NAME", "Bitte überprüfe Vor- und Nachname (jeweils 1 bis 100 Zeichen).");

    if (!IsValidEmail(request.Email, out var email))
      throw new AppException(400, "INVALID_EMAIL", "Bitte gib eine gültige E-Mail-Adresse ein.");

    if (!PasswordPolicy.IsValid(request.Password))
      throw new AppException(400, "INVALID_PASSWORD", PasswordPolicy.RequirementMessage);

    return new ValidatedAccountRequest(organizationId, newOrganizationName, firstName, lastName, email, request.Password!);
  }
}
