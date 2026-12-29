using System.ComponentModel.DataAnnotations;
using Backend.DTOs.User;
using Backend.Exceptions;
using Backend.Models;
using Backend.Repositories;
using Microsoft.AspNetCore.Identity;
using MySqlConnector;

namespace Backend.Services;

public sealed class UserService(UserRepository users, IPasswordHasher<AuthUser> passwordHasher)
{
  public Task<ManagedOrganizationDto[]> GetOrganizationsAsync(ulong actor, CancellationToken ct) => users.GetManagedOrganizationsAsync(actor,ct);
  public Task<UserPageDto> GetAllAsync(ulong actor, ulong? org, string? search, bool? active, ulong? cursor, int pageSize, CancellationToken ct)
  {
    if(pageSize is <1 or >100 || search?.Length>254) throw Invalid("Ungültige Such- oder Seitengröße.");
    return users.GetAdminPageAsync(actor,org,search,active,cursor,pageSize,ct);
  }
  public Task<UserManagementDto> GetByIdAsync(ulong actor, ulong? org, ulong id, CancellationToken ct) => users.GetAdminUserAsync(actor,org,id,ct);
  public async Task<UserManagementDto> CreateAsync(ulong actor,ulong? org,CreateUserRequest request,CancellationToken ct)
  {
    if(org.HasValue && (request.PlatformAdmin || (request.OrganizationId.HasValue && request.OrganizationId!=org)))
      throw new AppException(403,"ACCESS_DENIED","Die gewünschte Zuordnung ist nicht erlaubt.");
    var organization=org??request.OrganizationId;
    if(organization==0 || (request.OrganizationAdmin && !organization.HasValue)) throw Invalid("Bitte wähle eine Organisation aus.");
    var (first,last,email)=Normalize(request.FirstName,request.LastName,request.Email);
    var password=request.InitialPassword;
    if(string.IsNullOrWhiteSpace(password) || password.Length is <15 or >1024) throw Invalid("Das Passwort muss 15 bis 1024 Zeichen lang sein.");
    await users.ValidateAdminScopeAsync(actor, org, ct);
    var hash=passwordHasher.HashPassword(new AuthUser{FirstName=first,LastName=last,Email=email},password);
    return await TranslateConflict(()=>users.CreateAdminUserAsync(actor,org,organization,first,last,email,hash,request.OrganizationAdmin,request.PlatformAdmin,ct));
  }
  public Task<UserManagementDto> UpdateAsync(ulong actor,ulong? org,ulong id,UpdateUserRequest request,CancellationToken ct)
  {
    var (first,last,email)=Normalize(request.FirstName,request.LastName,request.Email);
    return TranslateConflict(()=>users.UpdateAdminUserAsync(actor,org,id,first,last,email,ct));
  }
  public Task<UserManagementDto> SetStatusAsync(ulong actor,ulong id,SetUserStatusRequest request,CancellationToken ct) => users.SetGlobalStatusAsync(actor,id,request.IsActive??throw Invalid("Der Kontostatus fehlt."),ct);
  public Task<UserManagementDto> SetPlatformAdminAsync(ulong actor,ulong id,SetAdminRequest request,CancellationToken ct) => users.SetGlobalAdminAsync(actor,id,request.IsAdmin??throw Invalid("Der Adminstatus fehlt."),ct);
  public Task<UserManagementDto> SetOrganizationAdminAsync(ulong actor,ulong org,ulong id,SetAdminRequest request,CancellationToken ct) => users.SetOrganizationAdminAsync(actor,org,id,request.IsAdmin??throw Invalid("Der Adminstatus fehlt."),ct);
  public Task<UserManagementDto> AddExistingMemberAsync(ulong actor,ulong org,ulong id,SetAdminRequest request,CancellationToken ct) => TranslateConflict(()=>users.AddExistingMemberAsync(actor,org,id,request.IsAdmin??throw Invalid("Der Adminstatus fehlt."),ct));
  public Task<bool> RemoveMemberAsync(ulong actor,ulong org,ulong id,CancellationToken ct) => users.RemoveOrganizationMemberAsync(actor,org,id,ct);
  public Task<bool> DeleteAsync(ulong actor,ulong id,CancellationToken ct) => users.DeleteGlobalUserAsync(actor,id,ct);
  private static async Task<T> TranslateConflict<T>(Func<Task<T>> work)
  {
    try { return await work(); }
    catch(MySqlException ex) when(ex.Number==1062) { throw new AppException(409,"USER_CONFLICT","Das Konto oder die Zuordnung existiert bereits."); }
  }
  private static (string,string,string) Normalize(string first,string last,string email)
  {
    first=first?.Trim()??"";last=last?.Trim()??"";email=email?.Trim()??"";
    if(first.Length is <1 or >100 || last.Length is <1 or >100 || email.Length is <1 or >254 || !new EmailAddressAttribute().IsValid(email)) throw Invalid("Bitte überprüfe Name und E-Mail-Adresse.");
    return(first,last,email);
  }
  private static AppException Invalid(string message)=>new(400,"INVALID_USER_INPUT",message);
}
