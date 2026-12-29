using System.ComponentModel.DataAnnotations;

using Backend.DTOs.User;
using Backend.Exceptions;
using Backend.Models;
using Backend.Repositories;

using Microsoft.AspNetCore.Identity;
using MySqlConnector;

namespace Backend.Services;

public sealed class UserService(
  UserRepository users,
  PermissionService permissions,
  IPasswordHasher<AuthUser> passwordHasher
)
{
  private const string ViewPermission = "Platform.users.view";
  // Das aktuelle Schema definiert keine separaten globalen Schreibrechte.
  private const string ManagePermission = "Platform.all";

  public async Task<UserPageDto> GetAllAsync(
    ulong actorId,
    string? search,
    bool? isActive,
    ulong? afterId,
    int pageSize,
    CancellationToken ct = default
  )
  {
    await permissions.RequirePlatformPermissionAsync(actorId, ViewPermission, ct);

    if (pageSize is < 1 or > 100 || search?.Length > 254)
      throw InvalidInput("Ungültige Such- oder Seitengröße.");

    var rows = await users.GetManagementPageAsync(
      search?.Trim(), isActive, afterId, pageSize + 1, ct
    );
    var items = rows.Take(pageSize).ToArray();
    return new UserPageDto(items,
      rows.Count > pageSize ? items[^1].Id : null);
  }

  public async Task<UserManagementDto> GetByIdAsync(
    ulong actorId, ulong id, CancellationToken ct = default
  )
  {
    await permissions.RequirePlatformPermissionAsync(actorId, ViewPermission, ct);
    return await users.FindManagementUserAsync(id, ct) ?? throw NotFound();
  }

  public async Task<UserManagementDto> CreateAsync(
    ulong actorId, CreateUserRequest request, CancellationToken ct = default
  )
  {
    await permissions.RequirePlatformPermissionAsync(actorId, ManagePermission, ct);

    var (firstName, lastName, email) = Normalize(
      request.FirstName, request.LastName, request.Email
    );
    string? hash = null;
    if (request.InitialPassword is { } password)
    {
      if (password.Length is < 15 or > 1024 || string.IsNullOrWhiteSpace(password))
        throw InvalidInput("Das Passwort muss 15 bis 1024 Zeichen lang sein.");

      hash = passwordHasher.HashPassword(new AuthUser
      {
        FirstName = firstName,
        LastName = lastName,
        Email = email
      }, password);
    }

    try
    {
      return await users.CreateManagementUserAsync(
        actorId, firstName, lastName, email, hash, ct
      );
    }
    catch (MySqlException ex) when (ex.Number == 1062)
    {
      throw EmailConflict();
    }
  }

  public async Task<UserManagementDto> UpdateAsync(
    ulong actorId, ulong id, UpdateUserRequest request,
    CancellationToken ct = default
  )
  {
    await permissions.RequirePlatformPermissionAsync(actorId, ManagePermission, ct);
    var (firstName, lastName, email) = Normalize(
      request.FirstName, request.LastName, request.Email
    );

    try
    {
      return await users.UpdateManagementUserAsync(
        actorId, id, firstName, lastName, email, ct
      );
    }
    catch (MySqlException ex) when (ex.Number == 1062)
    {
      throw EmailConflict();
    }
  }

  public async Task<UserManagementDto> SetStatusAsync(
    ulong actorId, ulong id, SetUserStatusRequest request,
    CancellationToken ct = default
  )
  {
    await permissions.RequirePlatformPermissionAsync(actorId, ManagePermission, ct);
    var active = request.IsActive ?? throw InvalidInput("Der Kontostatus fehlt.");

    if (!active && actorId == id)
      throw new AppException(409, "SELF_DEACTIVATION",
        "Du kannst dein eigenes Konto nicht deaktivieren.");

    return await users.SetManagementUserStatusAsync(actorId, id, active, ct);
  }

  private static (string FirstName, string LastName, string Email) Normalize(
    string firstName, string lastName, string email
  )
  {
    firstName = firstName?.Trim() ?? string.Empty;
    lastName = lastName?.Trim() ?? string.Empty;
    email = email?.Trim() ?? string.Empty;

    if (firstName.Length is < 1 or > 100 || lastName.Length is < 1 or > 100 ||
        email.Length is < 1 or > 254 || !new EmailAddressAttribute().IsValid(email))
      throw InvalidInput("Bitte überprüfe Name und E-Mail-Adresse.");

    return (firstName, lastName, email);
  }

  private static AppException InvalidInput(string message) =>
    new(400, "INVALID_USER_INPUT", message);

  private static AppException EmailConflict() =>
    new(409, "EMAIL_ALREADY_EXISTS", "Diese E-Mail-Adresse wird bereits verwendet.");

  private static AppException NotFound() =>
    new(404, "USER_NOT_FOUND", "Der Benutzer wurde nicht gefunden.");
}
