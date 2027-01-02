using Backend.Repositories;

namespace Backend.Services;

// Aufbewahrung: IP-Adressen fehlgeschlagener Logins 30 Tage, Zugriffe auf fremde Organisationen 12 Monate.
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
        await RunAsync("IP-Adressen", services => services
          .GetRequiredService<AuditLogRepository>()
          .DeleteExpiredClientIpsAsync(RetentionDays, stoppingToken), stoppingToken);
        await RunAsync("Zugriffsdaten", services => services
          .GetRequiredService<OrganizationAccessRepository>()
          .DeleteExpiredAccessDataAsync(stoppingToken), stoppingToken);
      }
      while (await timer.WaitForNextTickAsync(stoppingToken));
    }
    catch (OperationCanceledException)
    {
      // Backend wird beendet.
    }
  }

  // Jede Aufgabe für sich: Ein Fehler hält die andere nicht auf.
  private async Task RunAsync(string data, Func<IServiceProvider, Task> delete, CancellationToken stoppingToken)
  {
    try
    {
      await using var scope = scopes.CreateAsyncScope();
      await delete(scope.ServiceProvider);
    }
    catch (Exception exception) when (exception is not OperationCanceledException || !stoppingToken.IsCancellationRequested)
    {
      // Der nächste Durchlauf holt das Löschen nach.
      logger.LogWarning(exception, "Abgelaufene {Data} konnten nicht gelöscht werden.", data);
    }
  }
}
