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
    if(!PasswordPolicy.IsValid(password)) throw Invalid(PasswordPolicy.RequirementMessage);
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
  public Task<UserManagementDto> SetMemberRolesAsync(ulong actor,ulong org,ulong id,SetMemberRolesRequest request,CancellationToken ct) => users.SetMemberRolesAsync(actor,org,id,RoleIds(request.RoleIds),RoleIds(request.ExpectedRoleIds),ct);
  private static HashSet<ulong> RoleIds(string[]? values)
  {
    var result=new HashSet<ulong>();
    foreach(var value in values??throw Invalid("Die Rollen fehlen."))
      if(!ulong.TryParse(value,System.Globalization.NumberStyles.None,System.Globalization.CultureInfo.InvariantCulture,out var id)||id==0||!result.Add(id)) throw Invalid("Ungültige Rollenauswahl.");
    return result;
  }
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
