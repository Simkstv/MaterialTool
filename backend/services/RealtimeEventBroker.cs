using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Channels;

namespace Backend.Services;

public sealed record RealtimeEvent(
  string Type,
  string OrganizationId,
  string ActionId,
  string? EntityId,
  uint? Revision,
  string? ActorUserId,
  string? ClientId,
  string Timestamp,
  object? Payload
);

/// <summary>
/// In-memory per-organization SSE pub/sub broker using bounded channels so
/// slow or disconnected clients can never block writes or grow memory unboundedly.
/// </summary>
public sealed partial class RealtimeEventBroker
{
  private const int ChannelCapacity = 64;
  private const int MaxClientIdLength = 64;

  [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$", RegexOptions.CultureInvariant)]
  private static partial Regex SafeClientIdRegex();

  private sealed record Subscription(
    ulong? ActionFilter,
    Channel<RealtimeEvent> Channel
  );

  private readonly ConcurrentDictionary<ulong, ConcurrentDictionary<Guid, Subscription>> _orgSubscriptions = new();

  public static string? SanitizeClientId(string? raw)
  {
    if (string.IsNullOrWhiteSpace(raw)) return null;
    var trimmed = raw.Trim();
    if (trimmed.Length > MaxClientIdLength) return null;
    return SafeClientIdRegex().IsMatch(trimmed) ? trimmed : null;
  }

  public (Guid Id, ChannelReader<RealtimeEvent> Reader) Subscribe(ulong organizationId, ulong? actionIdFilter)
  {
    var channel = Channel.CreateBounded<RealtimeEvent>(new BoundedChannelOptions(ChannelCapacity)
    {
      SingleReader = true,
      SingleWriter = false,
      FullMode = BoundedChannelFullMode.DropOldest,
    });

    var id = Guid.NewGuid();
    var subs = _orgSubscriptions.GetOrAdd(organizationId, _ => new ConcurrentDictionary<Guid, Subscription>());
    subs[id] = new Subscription(actionIdFilter, channel);
    return (id, channel.Reader);
  }

  public void Unsubscribe(ulong organizationId, Guid subscriptionId)
  {
    if (!_orgSubscriptions.TryGetValue(organizationId, out var subs)) return;
    if (subs.TryRemove(subscriptionId, out var removed))
    {
      removed.Channel.Writer.TryComplete();
    }
    if (subs.IsEmpty)
    {
      _orgSubscriptions.TryRemove(new KeyValuePair<ulong, ConcurrentDictionary<Guid, Subscription>>(organizationId, subs));
    }
  }

  public void Publish(
    string type,
    ulong organizationId,
    ulong actionId,
    string? entityId = null,
    uint? revision = null,
    ulong? actorUserId = null,
    string? clientId = null,
    object? payload = null
  )
  {
    if (!_orgSubscriptions.TryGetValue(organizationId, out var subs) || subs.IsEmpty)
      return;

    var evt = new RealtimeEvent(
      type,
      organizationId.ToString(CultureInfo.InvariantCulture),
      actionId.ToString(CultureInfo.InvariantCulture),
      entityId,
      revision,
      actorUserId?.ToString(CultureInfo.InvariantCulture),
      SanitizeClientId(clientId),
      DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
      payload
    );

    foreach (var (_, sub) in subs)
    {
      if (sub.ActionFilter.HasValue && sub.ActionFilter.Value != actionId)
        continue;
      sub.Channel.Writer.TryWrite(evt);
    }
  }
}
