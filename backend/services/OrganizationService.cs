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
    var (name, slug, description) = ValidateDetails(request.Name, request.Slug, request.Description);

    // Reject non-admin callers before processing image data; the repository
    // repeats authorization inside the actual write transaction.
    await users.ValidateAdminScopeAsync(actorId, null, ct);
    var logo = OrganizationLogo.Decode(request.LogoPngBase64);
    return await users.CreateOrganizationAsync(actorId, name, slug,
      description, logo, ct);
  }

  public Task<CreatedOrganizationDto[]> ListAsync(ulong actorId, CancellationToken ct) =>
    users.ListPlatformOrganizationsAsync(actorId, ct);

  public Task<CreatedOrganizationDto> UpdateStatusAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationStatusRequest request, CancellationToken ct)
  {
    if (request.Status is not ("active" or "suspended" or "archived") ||
        request.ExpectedStatus is not ("active" or "suspended" or "archived"))
      throw Invalid("Ungültiger Organisationsstatus.");
    return users.UpdateOrganizationStatusAsync(actorId, organizationId,
      request.Status, request.ExpectedStatus, ct);
  }

  public Task<CreatedOrganizationDto> GetDetailsAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationDetailsAsync(actorId, organizationId, ct);

  public Task<CreatedOrganizationDto> UpdateDetailsAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationDetailsRequest request, CancellationToken ct, bool platform = true)
  {
    var (name, slug, description) = ValidateDetails(request.Name, request.Slug, request.Description);
    if (request.Expected is null) throw Invalid("Die ursprünglichen Organisationsdaten fehlen.");
    var code = request.InventoryCode?.Trim().ToUpperInvariant();
    if (code is not null && !Regex.IsMatch(code, @"\A[A-Z0-9]{2,6}\z", RegexOptions.CultureInvariant))
      throw Invalid("Das Inventarkürzel muss aus 2 bis 6 Buchstaben oder Zahlen bestehen.");
    return users.UpdateOrganizationDetailsAsync(actorId, organizationId, name, slug, description, request.Expected, ct, platform, code);
  }

  internal static (string Name, string Slug, string? Description) ValidateDetails(
    string? rawName, string? rawSlug, string? rawDescription)
  {
    var name = rawName?.Trim() ?? string.Empty;
    var slug = rawSlug?.Trim() ?? string.Empty;
    var description = rawDescription?.Trim();

    if (name.Length is < 1 or > 150 || name.Any(char.IsControl))
      throw Invalid("Bitte gib einen gültigen Organisationsnamen ein.");

    if (slug.Length is < 1 or > 100 || !Regex.IsMatch(
      slug, @"\A[a-z0-9]+(?:-[a-z0-9]+)*\z", RegexOptions.CultureInvariant))
      throw Invalid("Die Kennung darf nur Kleinbuchstaben, Zahlen und einzelne Bindestriche enthalten.");

    if (description?.Length > 2000)
      throw Invalid("Die Beschreibung darf höchstens 2000 Zeichen enthalten.");

    return (name, slug, string.IsNullOrEmpty(description) ? null : description);
  }

  public async Task<string> UpdateLogoAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationLogoRequest request, CancellationToken ct, bool platform = true)
  {
    await users.ValidateAdminScopeAsync(actorId, platform ? null : organizationId, ct);
    var logo = OrganizationLogo.Decode(request.LogoPngBase64)
      ?? throw Invalid("Bitte wähle ein Organisationsbild aus.");
    return await users.UpdateOrganizationLogoAsync(actorId, organizationId, logo, ct, platform);
  }

  public Task<byte[]?> GetLogoAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationLogoAsync(actorId, organizationId, ct);

  public Task<Dictionary<string, bool>> GetModulesAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationModulesAsync(actorId, organizationId, ct);

  public Task<Dictionary<string, bool>> UpdateModulesAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    if (request.Settings is null || request.Expected is null) throw Invalid("Die ursprünglichen Moduleinstellungen fehlen.");
    return users.UpdateOrganizationModulesAsync(actorId, organizationId, request.Settings, request.Expected, ct);
  }

  private static AppException Invalid(string message) =>
    new(400, "INVALID_ORGANIZATION_INPUT", message);
}
