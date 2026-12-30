namespace Backend.DTOs.Auth;

public sealed class TwoFactorStatusResponse
{
  public bool Enabled { get; init; }
  public int RecoveryCodesRemaining { get; init; }
}

public sealed class TwoFactorSetupRequest
{
  public string? CurrentPassword { get; init; }
}

public sealed class TwoFactorSetupResponse
{
  public required string ManualEntryKey { get; init; }
  public required string OtpauthUri { get; init; }
}

public sealed class TwoFactorEnableRequest
{
  public string? Code { get; init; }
}

public sealed class TwoFactorEnableResponse
{
  public bool Enabled { get; init; }
  public required string[] RecoveryCodes { get; init; }
}

public sealed class TwoFactorDisableRequest
{
  public string? CurrentPassword { get; init; }
  public string? Code { get; init; }
  public string? Method { get; init; }
}

public sealed class TwoFactorRegenerateRecoveryCodesRequest
{
  public string? CurrentPassword { get; init; }
  public string? Code { get; init; }
}

public sealed class TwoFactorRegenerateRecoveryCodesResponse
{
  public required string[] RecoveryCodes { get; init; }
}

public sealed class TwoFactorVerifyRequest
{
  public string? Code { get; init; }
  public string? Method { get; init; }
}

public sealed class TwoFactorVerifyResponse
{
  public bool Authenticated { get; init; }
  public bool RequiresTwoFactor { get; init; }
}
