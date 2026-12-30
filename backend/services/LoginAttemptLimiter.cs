using System.Net;
using System.Threading.RateLimiting;

namespace Backend.Services;

// Pro Backend-Prozess, je bereits bekanntem Benutzerkonto.
public sealed class LoginAttemptLimiter : IDisposable
{
  // Passwort- und Codeprüfungen im Konto: jeder Versuch zählt.
  private readonly PartitionedRateLimiter<ulong> _limiter = Create<ulong>(5);

  // Beitrittscodes für Aktionen: jeder Versuch zählt.
  private readonly PartitionedRateLimiter<ulong> _actionJoins = Create<ulong>(10);

  // Login: nur Fehlversuche zählen. Die enge Grenze gilt je Konto und Client,
  // damit Fremde ein Konto nicht für dessen Besitzer sperren können.
  private readonly PartitionedRateLimiter<(ulong UserId, string Client)> _clientFailures =
    Create<(ulong, string)>(5);

  // Weite Grenze je Konto gegen verteiltes Durchprobieren.
  private readonly PartitionedRateLimiter<ulong> _accountFailures = Create<ulong>(50);

  // Prüft Logins je Konto und Client nacheinander, sonst kämen parallele
  // Versuche an der Grenze vorbei, bevor ein Fehlversuch gezählt ist.
  private readonly PartitionedRateLimiter<(ulong UserId, string Client)> _loginGate =
    PartitionedRateLimiter.Create<(ulong, string), (ulong, string)>(key =>
      RateLimitPartition.GetConcurrencyLimiter(
        key,
        _ => new ConcurrencyLimiterOptions
        {
          PermitLimit = 1,
          QueueLimit = 5,
          QueueProcessingOrder = QueueProcessingOrder.OldestFirst
        }
      )
    );

  public bool TryAcquire(ulong userId)
  {
    using var lease = _limiter.AttemptAcquire(userId, 1);
    return lease.IsAcquired;
  }

  public bool TryAcquireActionJoin(ulong userId)
  {
    using var lease = _actionJoins.AttemptAcquire(userId, 1);
    return lease.IsAcquired;
  }

  // Die Lease muss bis nach RecordLoginFailure gehalten werden.
  public ValueTask<RateLimitLease> EnterLoginAsync(
    ulong userId,
    string client,
    CancellationToken ct = default
  ) => _loginGate.AcquireAsync((userId, client), 1, ct);

  public bool IsLoginAllowed(ulong userId, string client)
  {
    // Null Permits prüfen nur, ob noch Versuche übrig sind.
    using var clientLease = _clientFailures.AttemptAcquire((userId, client), 0);
    using var accountLease = _accountFailures.AttemptAcquire(userId, 0);
    return clientLease.IsAcquired && accountLease.IsAcquired;
  }

  public void RecordLoginFailure(ulong userId, string client)
  {
    using var clientLease = _clientFailures.AttemptAcquire((userId, client), 1);
    using var accountLease = _accountFailures.AttemptAcquire(userId, 1);
  }

  public void Dispose()
  {
    _limiter.Dispose();
    _actionJoins.Dispose();
    _loginGate.Dispose();
    _clientFailures.Dispose();
    _accountFailures.Dispose();
  }

  private static PartitionedRateLimiter<TKey> Create<TKey>(int permitLimit) where TKey : notnull =>
    PartitionedRateLimiter.Create<TKey, TKey>(key =>
      RateLimitPartition.GetSlidingWindowLimiter(
        key,
        _ => new SlidingWindowRateLimiterOptions
        {
          PermitLimit = permitLimit,
          Window = TimeSpan.FromMinutes(5),
          SegmentsPerWindow = 5,
          AutoReplenishment = true,
          QueueLimit = 0,
          QueueProcessingOrder = QueueProcessingOrder.OldestFirst
        }
      )
    );
}

public static class ClientAddress
{
  // Loopback heißt: Der vorgelagerte Proxy hat keine Client-IP übermittelt.
  public const string Unknown = "unknown";

  public static string Key(IPAddress? address)
  {
    if (address is null) return Unknown;
    if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
    if (IPAddress.IsLoopback(address)) return Unknown;
    if (address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetworkV6)
      return address.ToString();

    // Ein IPv6-Anschluss erhält üblicherweise ein ganzes /64-Netz.
    var bytes = address.GetAddressBytes();
    Array.Clear(bytes, 8, 8);
    return $"{new IPAddress(bytes)}/64";
  }
}
