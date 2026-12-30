using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Text.Json.Serialization;
using System.Threading.Channels;

namespace Backend.Services;

public sealed record RealtimeEvent(
  string Type,
  string OrganizationId,
  string? ActionId,
  string? EntityId,
  uint? Revision,
  string? ActorUserId,
  string? ClientId,
  string Timestamp,
  object? Payload,
  [property: JsonIgnore] int? RequiredModuleFlag = null
);

/// <summary>
/// In-memory per-organization SSE pub/sub broker using bounded channels so
/// slow or disconnected clients can never block writes or grow memory unboundedly.
/// </summary>
public sealed partial class RealtimeEventBroker
{
  private const int ChannelCapacity = 128;
  private const int MaxClientIdLength = 64;

  [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$", RegexOptions.CultureInvariant)]
  private static partial Regex SafeClientIdRegex();

  private sealed class Subscription(
    ulong? actionFilter,
    int disabledModulesMask,
    Channel<RealtimeEvent> channel
  )
  {
    public ulong? ActionFilter { get; } = actionFilter;
    public int DisabledModulesMask = disabledModulesMask;
    public Channel<RealtimeEvent> Channel { get; } = channel;
  }

  private readonly ConcurrentDictionary<ulong, ConcurrentDictionary<Guid, Subscription>> _orgSubscriptions = new();
  private readonly object _subscriptionGate = new();

  public static string? SanitizeClientId(string? raw)
  {
    if (string.IsNullOrWhiteSpace(raw)) return null;
    var trimmed = raw.Trim();
    if (trimmed.Length > MaxClientIdLength) return null;
    return SafeClientIdRegex().IsMatch(trimmed) ? trimmed : null;
  }

  public (Guid Id, ChannelReader<RealtimeEvent> Reader) Subscribe(
    ulong organizationId,
    ulong? actionIdFilter,
    int disabledModulesMask = 0
  )
  {
    var channel = Channel.CreateBounded<RealtimeEvent>(new BoundedChannelOptions(ChannelCapacity)
    {
      SingleReader = true,
      SingleWriter = false,
      FullMode = BoundedChannelFullMode.DropOldest,
    });

    var id = Guid.NewGuid();
    lock (_subscriptionGate)
    {
      var subs = _orgSubscriptions.GetOrAdd(organizationId, _ => new ConcurrentDictionary<Guid, Subscription>());
      subs[id] = new Subscription(actionIdFilter, disabledModulesMask, channel);
    }
    return (id, channel.Reader);
  }

  public void Unsubscribe(ulong organizationId, Guid subscriptionId)
  {
    lock (_subscriptionGate)
    {
      if (!_orgSubscriptions.TryGetValue(organizationId, out var subs)) return;
      if (subs.TryRemove(subscriptionId, out var removed))
        removed.Channel.Writer.TryComplete();
      if (subs.IsEmpty) _orgSubscriptions.TryRemove(organizationId, out _);
    }
  }

  public void DisconnectOrganization(ulong organizationId)
  {
    if (!_orgSubscriptions.TryGetValue(organizationId, out var subs)) return;
    foreach (var subscriptionId in subs.Keys) Unsubscribe(organizationId, subscriptionId);
  }

  public void UpdateDisabledModules(ulong organizationId, int disabledModulesMask)
  {
    if (!_orgSubscriptions.TryGetValue(organizationId, out var subs) || subs.IsEmpty)
      return;

    foreach (var (_, sub) in subs)
    {
      Volatile.Write(ref sub.DisabledModulesMask, disabledModulesMask);
    }
  }

  /// <summary>
  /// Notifies every organization except the source, for data shared between
  /// organizations. Carries no actor, so user IDs stay inside the source organization.
  /// </summary>
  public void PublishToOtherOrganizations(
    string type,
    ulong sourceOrganizationId,
    string? entityId = null,
    uint? revision = null,
    int? requiredModuleFlag = null
  )
  {
    foreach (var organizationId in _orgSubscriptions.Keys)
    {
      if (organizationId == sourceOrganizationId) continue;
      Publish(type, organizationId, entityId: entityId, revision: revision, requiredModuleFlag: requiredModuleFlag);
    }
  }

  public void Publish(
    string type,
    ulong organizationId,
    ulong? actionId = null,
    string? entityId = null,
    uint? revision = null,
    ulong? actorUserId = null,
    string? clientId = null,
    object? payload = null,
    int? requiredModuleFlag = null
  )
  {
    if (!_orgSubscriptions.TryGetValue(organizationId, out var subs) || subs.IsEmpty)
      return;

    var evt = new RealtimeEvent(
      type,
      organizationId.ToString(CultureInfo.InvariantCulture),
      actionId?.ToString(CultureInfo.InvariantCulture),
      entityId,
      revision,
      actorUserId?.ToString(CultureInfo.InvariantCulture),
      SanitizeClientId(clientId),
      DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
      payload,
      requiredModuleFlag
    );

    foreach (var (_, sub) in subs)
    {
      if (sub.ActionFilter.HasValue && (!actionId.HasValue || sub.ActionFilter.Value != actionId.Value))
        continue;
      if (requiredModuleFlag.HasValue && (Volatile.Read(ref sub.DisabledModulesMask) & requiredModuleFlag.Value) != 0)
        continue;
      sub.Channel.Writer.TryWrite(evt);
    }
  }
}
