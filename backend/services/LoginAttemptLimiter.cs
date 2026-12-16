using System.Threading.RateLimiting;

namespace Backend.Services;

// Dev: pro Backend-Prozess, je bereits bekanntem Benutzerkonto.
public sealed class LoginAttemptLimiter : IDisposable
{
  private readonly PartitionedRateLimiter<ulong> _limiter =
    PartitionedRateLimiter.Create<ulong, ulong>(
      userId => RateLimitPartition.GetSlidingWindowLimiter(
        userId,
        _ => new SlidingWindowRateLimiterOptions
        {
          PermitLimit = 5,
          Window = TimeSpan.FromMinutes(5),
          SegmentsPerWindow = 5,
          AutoReplenishment = true,
          QueueLimit = 0,
          QueueProcessingOrder =
            QueueProcessingOrder.OldestFirst
        }
      )
    );

  public bool TryAcquire(ulong userId)
  {
    using var lease = _limiter.AttemptAcquire(userId, 1);
    return lease.IsAcquired;
  }

  public void Dispose()
  {
    _limiter.Dispose();
  }
}
