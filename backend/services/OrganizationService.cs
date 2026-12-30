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
    UpdateOrganizationDetailsRequest request, CancellationToken ct)
  {
    var (name, slug, description) = ValidateDetails(request.Name, request.Slug, request.Description);
    if (request.Expected is null) throw Invalid("Die ursprünglichen Organisationsdaten fehlen.");
    return users.UpdateOrganizationDetailsAsync(actorId, organizationId, name, slug, description, request.Expected, ct);
  }

  private static (string Name, string Slug, string? Description) ValidateDetails(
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
    UpdateOrganizationLogoRequest request, CancellationToken ct)
  {
    await users.ValidateAdminScopeAsync(actorId, null, ct);
    var logo = OrganizationLogo.Decode(request.LogoPngBase64)
      ?? throw Invalid("Bitte wähle ein Organisationsbild aus.");
    return await users.UpdateOrganizationLogoAsync(actorId, organizationId, logo, ct);
  }

  public Task<byte[]?> GetLogoAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationLogoAsync(actorId, organizationId, ct);

  public Task<Dictionary<string, bool>> GetReleasedModulesAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetReleasedModulesAsync(actorId, organizationId, ct);

  public Task<OrganizationModulesDto> GetModulesAsync(ulong actorId, ulong organizationId, CancellationToken ct) =>
    users.GetOrganizationModulesAsync(actorId, organizationId, ct);

  public Task<ModuleUpdate<Dictionary<string, bool>>> UpdateReleasedModulesAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    var (settings, expected) = ModuleInput(request);
    return users.UpdateReleasedModulesAsync(actorId, organizationId, settings, expected, ct);
  }

  public Task<ModuleUpdate<OrganizationModulesDto>> UpdateModulesAsync(ulong actorId, ulong organizationId,
    UpdateOrganizationModulesRequest request, CancellationToken ct)
  {
    var (settings, expected) = ModuleInput(request);
    return users.UpdateOrganizationModulesAsync(actorId, organizationId, settings, expected, ct);
  }

  private static (Dictionary<string, bool>, Dictionary<string, bool>) ModuleInput(UpdateOrganizationModulesRequest request) =>
    request.Settings is null || request.Expected is null
      ? throw Invalid("Die ursprünglichen Moduleinstellungen fehlen.")
      : (request.Settings, request.Expected);

  private static AppException Invalid(string message) =>
    new(400, "INVALID_ORGANIZATION_INPUT", message);
}
