namespace Backend.DTOs.Auth;

public sealed record RequestEmailChangeDto(
  string? CurrentPassword,
  string? NewEmail
);

public sealed record ConfirmEmailChangeDto(
  string? Token
);

public sealed record RequestPasswordResetDto(
  string? Email
);

public sealed record ConfirmPasswordResetDto(
  string? Token,
  string? NewPassword
);
