
using System.Text;

using Backend.Models;
using Backend.Repositories;

using Microsoft.AspNetCore.Identity;

namespace Backend.Services;

public static class InitialPasswordCommand
{
  private const int MinPasswordLength = 15;
  private const int MaxPasswordLength = 1024;

  // --------------------------------------------------
  // Initiales Passwort setzen
  // --------------------------------------------------

  public static async Task<int> RunAsync(
    IServiceProvider services,
    string email
  )
  {
    var users =
      services.GetRequiredService<UserRepository>();

    var passwordHasher =
      services.GetRequiredService<IPasswordHasher<AuthUser>>();

    // Benutzer suchen
    var user = await users.FindByEmailAsync(
      email.Trim()
    );

    if (user is null)
    {
      Console.Error.WriteLine(
        "Der Benutzer wurde nicht gefunden."
      );

      return 1;
    }

    // Kontostatus überprüfen
    if (!user.IsActive)
    {
      Console.Error.WriteLine(
        "Das Benutzerkonto ist nicht aktiv."
      );

      return 1;
    }

    // Vorhandenes Passwort schützen
    if (user.PasswordHash is not null)
    {
      Console.Error.WriteLine(
        "Der Benutzer besitzt bereits ein Passwort."
      );

      return 1;
    }

    if (Console.IsInputRedirected)
    {
      Console.Error.WriteLine(
        "Die Passworteingabe erfordert ein interaktives Terminal."
      );

      return 1;
    }

    Console.WriteLine();
    Console.WriteLine("VatiPlani – Initiales Passwort");
    Console.WriteLine("-----------------------------");
    Console.WriteLine(
      $"Benutzer: {user.FirstName} {user.LastName}"
    );
    Console.WriteLine($"E-Mail: {user.Email}");
    Console.WriteLine();

    // Passwort eingeben
    Console.Write(
      $"Neues Passwort (mindestens {MinPasswordLength} Zeichen): "
    );

    var password = ReadPassword();

    if (password.Length < MinPasswordLength ||
        string.IsNullOrWhiteSpace(password))
    {
      Console.Error.WriteLine(
        "Das Passwort ist zu kurz oder ungültig."
      );

      return 1;
    }

    // Passwort bestätigen
    Console.Write("Passwort wiederholen: ");

    var confirmation = ReadPassword();

    if (!string.Equals(
      password,
      confirmation,
      StringComparison.Ordinal
    ))
    {
      Console.Error.WriteLine(
        "Die Passwörter stimmen nicht überein."
      );

      return 1;
    }

    // Passwort hashen
    var hash = passwordHasher.HashPassword(
      user,
      password
    );

    // Passwort-Hash speichern
    var success = await users.SetInitialPasswordAsync(
      user.Id,
      hash
    );

    if (!success)
    {
      Console.Error.WriteLine(
        "Das Passwort konnte nicht gespeichert werden."
      );

      return 1;
    }

    Console.WriteLine();

    Console.ForegroundColor = ConsoleColor.Green;

    Console.WriteLine(
      "Initiales Passwort erfolgreich gesetzt."
    );

    Console.ResetColor();

    return 0;
  }

  // --------------------------------------------------
  // Verdeckte Passworteingabe
  // --------------------------------------------------

  private static string ReadPassword()
  {
    var password = new StringBuilder();

    while (true)
    {
      var key = Console.ReadKey(intercept: true);

      if (key.Key == ConsoleKey.Enter)
      {
        Console.WriteLine();
        break;
      }

      if (key.Key == ConsoleKey.Backspace)
      {
        if (password.Length > 0)
        {
          password.Length--;
        }

        continue;
      }

      if (
        !char.IsControl(key.KeyChar) &&
        password.Length < MaxPasswordLength
      )
      {
        password.Append(key.KeyChar);
      }
    }

    return password.ToString();
  }
}
