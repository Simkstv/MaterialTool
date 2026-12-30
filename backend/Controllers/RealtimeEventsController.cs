using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/events")]
public sealed class RealtimeEventsController(
  DatabaseService databaseService,
  RealtimeEventBroker broker
) : ControllerBase
{
  private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
  private static readonly TimeSpan HeartbeatInterval = TimeSpan.FromSeconds(25);

  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet]
  public async Task Stream(
    ulong organizationId,
    [FromQuery] ulong? actionId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId))
    {
      Response.StatusCode = StatusCodes.Status401Unauthorized;
      return;
    }

    if (organizationId == 0 || (actionId.HasValue && actionId.Value == 0))
      throw new AppException(400, "INVALID_REALTIME_SCOPE", "Ungültige Organisations- oder Aktions-ID.");

    var disabledModulesMask = await EnsureAuthorizedAsync(userId, organizationId, actionId.HasValue, ct);

    Response.Headers["Content-Type"] = "text/event-stream; charset=utf-8";
    Response.Headers["Cache-Control"] = "no-cache, no-transform";
    Response.Headers["X-Accel-Buffering"] = "no";

    var (subId, reader) = broker.Subscribe(organizationId, actionId, disabledModulesMask);
    try
    {
      await Response.WriteAsync(": connected\n\n", ct);
      await Response.Body.FlushAsync(ct);

      while (!ct.IsCancellationRequested)
      {
        using var heartbeatCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        heartbeatCts.CancelAfter(HeartbeatInterval);

        bool hasEvent;
        try
        {
          hasEvent = await reader.WaitToReadAsync(heartbeatCts.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
          // Close stale subscriptions after a status change, including the
          // small race between initial authorization and broker subscription.
          try { await EnsureAuthorizedAsync(userId, organizationId, actionId.HasValue, ct); }
          catch (AppException) { break; }
          await Response.WriteAsync(": ping\n\n", ct);
          await Response.Body.FlushAsync(ct);
          continue;
        }

        if (!hasEvent) break;

        // Recheck the organization before forwarding ordinary data events.
        // The lifecycle notification itself contains only the new status.
        while (reader.TryRead(out var evt))
        {
          if (evt.Type != "organization.status.changed")
          {
            try
            {
              var currentMask = await EnsureAuthorizedAsync(userId, organizationId, actionId.HasValue, ct);
              // Events queued before a module was disabled must not be forwarded.
              if (evt.RequiredModuleFlag is int flag && (currentMask & flag) != 0) continue;
            }
            catch (AppException) { return; }
          }
          var visible = await LimitToAccessAsync(evt, userId, organizationId, ct);
          if (visible is null) continue;
          var json = JsonSerializer.Serialize(visible, JsonOptions);
          await Response.WriteAsync($"data: {json}\n\n", ct);
        }
        await Response.Body.FlushAsync(ct);
      }
    }
    catch (OperationCanceledException)
    {
      // Client disconnected normally.
    }
    finally
    {
      broker.Unsubscribe(organizationId, subId);
    }
  }

  // Ohne Zugang zur Aktion kommt nur an, dass sich an der Karte oder am eigenen Zugang etwas
  // geändert haben kann. Der Client lädt dann neu, Inhalte verlassen den Server nicht.
  private async Task<RealtimeEvent?> LimitToAccessAsync(RealtimeEvent evt, ulong actorId, ulong orgId, CancellationToken ct)
  {
    var isCardEvent = evt.Type is "action.created" or "action.updated" or "action.archived" or "action.workgroup.changed";
    var isContentEvent = !isCardEvent && (evt.Type.StartsWith("action.", StringComparison.Ordinal)
      || evt.Type.StartsWith("planner.", StringComparison.Ordinal)
      || evt.Type == "cookbook.shopping.changed");
    if (!isCardEvent && !isContentEvent) return evt;
    if (!ulong.TryParse(evt.ActionId, NumberStyles.None, CultureInfo.InvariantCulture, out var actionId)) return evt;

    await using var c = await databaseService.OpenConnectionAsync(ct);
    if (await ActionAccess.CanAccessAsync(c, null, actorId, orgId, actionId, ct) == true) return evt;
    return isCardEvent ? evt with { Payload = null } : null;
  }

  private async Task<int> EnsureAuthorizedAsync(ulong actorId, ulong orgId, bool requireActionsModule, CancellationToken ct)
  {
    await using var c = await databaseService.OpenConnectionAsync(ct);

    int disabledModulesMask;
    await using (var cmd = new MySqlCommand("""
      SELECT disabled_modules FROM organizations
      WHERE id = @org AND status = 'active';
      """, c))
    {
      cmd.Parameters.AddWithValue("@org", orgId);
      var mask = await cmd.ExecuteScalarAsync(ct);
      if (mask is null || mask is DBNull)
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für die Live-Updates dieser Organisation.");
      disabledModulesMask = Convert.ToInt32(mask, CultureInfo.InvariantCulture);
      if (requireActionsModule && (disabledModulesMask & OrganizationModulePolicy.Actions) != 0)
        throw new AppException(403, "MODULE_DISABLED", "Dieses Modul ist für die Organisation nicht verfügbar.");
    }

    await using (var cmd = new MySqlCommand("""
      SELECT 1
      FROM organization_members m
      JOIN users u ON u.id = m.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE m.organization_id = @org
        AND m.user_id = @actor
        AND m.status = 'active';
      """, c))
    {
      cmd.Parameters.AddWithValue("@org", orgId);
      cmd.Parameters.AddWithValue("@actor", actorId);
      if (await cmd.ExecuteScalarAsync(ct) is null)
        throw new AppException(403, "ACCESS_DENIED", "Du hast keine Berechtigung für die Live-Updates dieser Organisation.");
    }

    return disabledModulesMask;
  }
}
