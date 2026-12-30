using System.Net;
using System.Net.Mail;
using Backend.Exceptions;
using Microsoft.Extensions.Options;

namespace Backend.Services;

public sealed class EmailOptions
{
  public const string SectionName = "Email";

  public string? Host { get; init; }
  public int Port { get; init; } = 587;
  public string? Username { get; init; }
  public string? Password { get; init; }
  public string? FromAddress { get; init; }
  public string FromName { get; init; } = "VatiPlani";
  public bool UseSsl { get; init; } = true;
  public string? PublicBaseUrl { get; init; }

  public bool IsConfigured =>
    !string.IsNullOrWhiteSpace(Host)
    && Port is > 0 and <= 65535
    && !string.IsNullOrWhiteSpace(FromAddress);
}

public interface IEmailSender
{
  bool IsConfigured { get; }

  Task SendAsync(
    string toEmail,
    string subject,
    string textBody,
    CancellationToken ct = default
  );
}

public sealed class SmtpEmailSender(
  IOptions<EmailOptions> options,
  ILogger<SmtpEmailSender> logger
) : IEmailSender
{
  private readonly EmailOptions _options = options.Value;

  public bool IsConfigured => _options.IsConfigured;

  public async Task SendAsync(
    string toEmail,
    string subject,
    string textBody,
    CancellationToken ct = default
  )
  {
    if (!_options.IsConfigured)
    {
      throw new AppException(
        503,
        "EMAIL_NOT_CONFIGURED",
        "Der E-Mail-Versand ist derzeit nicht konfiguriert."
      );
    }

    if (string.IsNullOrWhiteSpace(toEmail))
    {
      throw new AppException(
        400,
        "INVALID_EMAIL",
        "Bitte gib eine gültige E-Mail-Adresse ein."
      );
    }

    MailAddress from;
    MailAddress to;
    try
    {
      from = new MailAddress(_options.FromAddress!.Trim(), _options.FromName);
      to = new MailAddress(toEmail.Trim());
    }
    catch (FormatException)
    {
      throw new AppException(
        400,
        "INVALID_EMAIL",
        "Bitte gib eine gültige E-Mail-Adresse ein."
      );
    }

    using var message = new MailMessage(from, to)
    {
      Subject = subject,
      Body = textBody,
      IsBodyHtml = false
    };

    using var client = new SmtpClient(_options.Host!.Trim(), _options.Port)
    {
      EnableSsl = _options.UseSsl,
      DeliveryMethod = SmtpDeliveryMethod.Network,
      Timeout = 15000,
      UseDefaultCredentials = false
    };

    if (!string.IsNullOrWhiteSpace(_options.Username))
    {
      client.Credentials = new NetworkCredential(
        _options.Username,
        _options.Password ?? string.Empty
      );
    }

    try
    {
      await client.SendMailAsync(message, ct);
    }
    catch (OperationCanceledException) when (ct.IsCancellationRequested)
    {
      throw;
    }
    catch (Exception ex) when (ex is SmtpException or InvalidOperationException)
    {
      // Keine Nachrichtentexte, Links oder Tokens loggen.
      logger.LogError(
        ex,
        "E-Mail-Versand fehlgeschlagen | Betreff: {Subject}",
        subject
      );

      throw new AppException(
        503,
        "EMAIL_SEND_FAILED",
        "Die E-Mail konnte derzeit nicht versendet werden."
      );
    }
  }
}

/// <summary>
/// Nur in der Entwicklungsumgebung verwenden, wenn kein SMTP-Server konfiguriert ist.
/// Schreibt niemals rohe Tokens oder Nachrichtentexte ins Log.
/// </summary>
public sealed class DevelopmentEmailSender(
  ILogger<DevelopmentEmailSender> logger
) : IEmailSender
{
  public bool IsConfigured => true;

  public Task SendAsync(
    string toEmail,
    string subject,
    string textBody,
    CancellationToken ct = default
  )
  {
    ct.ThrowIfCancellationRequested();

    logger.LogWarning(
      "[DEV] SMTP ist nicht konfiguriert; E-Mail wird nicht versendet. Empfänger: {Recipient} | Betreff: {Subject}",
      toEmail,
      subject
    );

    return Task.CompletedTask;
  }
}

/// <summary>
/// Fail-Closed-Implementierung für Nicht-Entwicklungsumgebungen ohne SMTP-Konfiguration.
/// </summary>
public sealed class UnconfiguredEmailSender(
  ILogger<UnconfiguredEmailSender> logger
) : IEmailSender
{
  public bool IsConfigured => false;

  public Task SendAsync(
    string toEmail,
    string subject,
    string textBody,
    CancellationToken ct = default
  )
  {
    logger.LogError(
      "E-Mail-Versand angefordert, aber SMTP ist nicht konfiguriert. Betreff: {Subject}",
      subject
    );

    throw new AppException(
      503,
      "EMAIL_NOT_CONFIGURED",
      "Der E-Mail-Versand ist derzeit nicht konfiguriert."
    );
  }
}
