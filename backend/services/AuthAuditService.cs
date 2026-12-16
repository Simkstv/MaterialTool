using Backend.Repositories;

namespace Backend.Services;

public sealed class AuthAuditService(
  AuditLogRepository auditLogs,
  ILogger<AuthAuditService> logger
)
{
  public async Task RecordAsync(
    string action,
    ulong? targetUserId,
    bool authenticatedActor,
    CancellationToken ct = default
  )
  {
    // Keine E-Mail-Adressen, Passwörter, Hashes, Cookies oder Tokens loggen.
    logger.LogInformation(
      "Auth-Ereignis {Action} | TargetUserId: {TargetUserId}",
      action,
      targetUserId
    );

    try
    {
      await auditLogs.WriteAuthEventAsync(
        action,
        targetUserId,
        authenticatedActor,
        ct
      );
    }
    catch (OperationCanceledException) when (ct.IsCancellationRequested)
    {
      throw;
    }
    catch (Exception exception)
    {
      // Das Ereignis steht weiterhin im strukturierten Server-Log.
      // Ein reiner Audit-Fehler verhindert nicht den Login.
      logger.LogWarning(
        exception,
        "Auth-Audit-Ereignis konnte nicht in der Datenbank gespeichert werden."
      );
    }
  }
}
