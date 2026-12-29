using System.Text.RegularExpressions;

using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Repositories;

namespace Backend.Services;

public sealed class OrganizationService(UserRepository users)
{
  public Task<CreatedOrganizationDto> CreateAsync(
    ulong actorId,
    CreateOrganizationRequest request,
    CancellationToken ct = default
  )
  {
    var name = request.Name?.Trim() ?? string.Empty;
    var slug = request.Slug?.Trim() ?? string.Empty;
    var description = request.Description?.Trim();

    if (name.Length is < 1 or > 150 || name.Any(char.IsControl))
      throw Invalid("Bitte gib einen gültigen Organisationsnamen ein.");

    if (slug.Length is < 1 or > 100 || !Regex.IsMatch(
      slug, @"\A[a-z0-9]+(?:-[a-z0-9]+)*\z", RegexOptions.CultureInvariant))
      throw Invalid("Die Kennung darf nur Kleinbuchstaben, Zahlen und einzelne Bindestriche enthalten.");

    if (description?.Length > 2000)
      throw Invalid("Die Beschreibung darf höchstens 2000 Zeichen enthalten.");

    return users.CreateOrganizationAsync(actorId, name, slug,
      string.IsNullOrEmpty(description) ? null : description, ct);
  }

  private static AppException Invalid(string message) =>
    new(400, "INVALID_ORGANIZATION_INPUT", message);
}
