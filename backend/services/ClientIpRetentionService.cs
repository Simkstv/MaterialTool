using Backend.Repositories;

namespace Backend.Services;

// Löscht die IP-Adressen fehlgeschlagener Logins nach 30 Tagen aus dem Protokoll.
public sealed class ClientIpRetentionService(
  IServiceScopeFactory scopes,
  ILogger<ClientIpRetentionService> logger
) : BackgroundService
{
  private const int RetentionDays = 30;

  protected override async Task ExecuteAsync(CancellationToken stoppingToken)
  {
    using var timer = new PeriodicTimer(TimeSpan.FromHours(6));

    try
    {
      do
      {
        try
        {
          await using var scope = scopes.CreateAsyncScope();
          await scope.ServiceProvider
            .GetRequiredService<AuditLogRepository>()
            .DeleteExpiredClientIpsAsync(RetentionDays, stoppingToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
          // Der nächste Durchlauf holt das Löschen nach.
          logger.LogWarning(exception, "Abgelaufene IP-Adressen konnten nicht gelöscht werden.");
        }
      }
      while (await timer.WaitForNextTickAsync(stoppingToken));
    }
    catch (OperationCanceledException)
    {
      // Backend wird beendet.
    }
  }
}
