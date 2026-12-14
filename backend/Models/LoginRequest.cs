using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

public sealed class LoginRequest
{
  [Required(ErrorMessage = "Die E-Mail-Adresse ist erforderlich.")]
  [EmailAddress(ErrorMessage = "Die E-Mail-Adresse ist ungültig.")]
  [MaxLength(254)]
  public string Email { get; set; } = string.Empty;

  [Required(ErrorMessage = "Das Passwort ist erforderlich.")]
  [MaxLength(1024)]
  public string Password { get; set; } = string.Empty;
}