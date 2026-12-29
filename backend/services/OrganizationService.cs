using System.Text.RegularExpressions;

using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Repositories;

namespace Backend.Services;

public sealed class OrganizationService(UserRepository users)
{
  public async Task<CreatedOrganizationDto> CreateAsync(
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

    // Reject non-admin callers before processing image data; the repository
    // repeats authorization inside the actual write transaction.
    await users.ValidateAdminScopeAsync(actorId, null, ct);
    var logo = OrganizationLogo.Decode(request.LogoPngBase64);
    return await users.CreateOrganizationAsync(actorId, name, slug,
      string.IsNullOrEmpty(description) ? null : description, logo, ct);
  }

  public async Task<string> UpdateLogoAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationLogoRequest request, CancellationToken ct)
  {
    await users.ValidateAdminScopeAsync(actorId, null, ct);
    var logo = OrganizationLogo.Decode(request.LogoPngBase64)
      ?? throw Invalid("Bitte wähle ein Organisationsbild aus.");
    return await users.UpdateOrganizationLogoAsync(actorId, organizationId, logo, ct);
  }

  public Task<byte[]?> GetLogoAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationLogoAsync(actorId, organizationId, ct);

  public Task<Dictionary<string, bool>> GetModulesAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationModulesAsync(actorId, organizationId, ct);

  public Task<Dictionary<string, bool>> UpdateModulesAsync(ulong actorId, ulong organizationId,
    Dictionary<string, bool> settings, CancellationToken ct) =>
    users.UpdateOrganizationModulesAsync(actorId, organizationId, settings, ct);

  private static AppException Invalid(string message) =>
    new(400, "INVALID_ORGANIZATION_INPUT", message);
}
