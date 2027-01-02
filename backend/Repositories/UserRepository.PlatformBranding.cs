using System.Data;
using Backend.DTOs.Settings;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  private static async Task<PlatformBrandingDto> ReadBrandingAsync(MySqlConnection c, MySqlTransaction? t, bool lockRow, CancellationToken ct)
  {
    const string sql = "SELECT login_svg IS NOT NULL, favicon_svg IS NOT NULL, revision, updated_at FROM platform_branding WHERE id = 1";
    await using var cmd = Cmd(c, t, sql + (lockRow ? " FOR UPDATE;" : ";"));
    await using var r = await cmd.ExecuteReaderAsync(ct);
    if (!await r.ReadAsync(ct)) throw AdminError(503, "BRANDING_MISSING", "Die Logo-Einstellungen sind derzeit nicht verfügbar.");
    return new(r.GetBoolean(0), r.GetBoolean(1), r.GetUInt32(2), UtcOrNull(r, 3));
  }

  public async Task<PlatformBrandingDto> GetPlatformBrandingAsync(ulong? actor, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    if (actor is null) return await ReadBrandingAsync(c, null, false, ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    await RequirePlatformSettingsPermission(c, t, actor.Value, false, ct);
    var result = await ReadBrandingAsync(c, t, false, ct);
    await t.CommitAsync(ct);
    return result;
  }

  public async Task<string?> GetPlatformBrandingImageAsync(string kind, CancellationToken ct)
  {
    var column = kind switch { "login" => "login_svg", "favicon" => "favicon_svg", _ => null };
    if (column is null) return null;
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var cmd = Cmd(c, null, $"SELECT {column} FROM platform_branding WHERE id = 1;");
    return await cmd.ExecuteScalarAsync(ct) as string;
  }

  public async Task<string?> PreviewPlatformBrandingAsync(ulong actor, string svg, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await RequirePlatformContentWriteAsync(c, t, actor, ct);
    var validated = PlatformSvg.Validate(svg);
    await t.CommitAsync(ct);
    return validated;
  }

  public async Task<PlatformBrandingDto> UpdatePlatformBrandingAsync(ulong actor, UpdatePlatformBrandingRequest request, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
    await RequirePlatformContentWriteAsync(c, t, actor, ct);
    if (request.ExpectedRevision is null or 0 || (!request.ChangeLogin && !request.ChangeFavicon)
        || (!request.ChangeLogin && request.LoginSvg is not null) || (!request.ChangeFavicon && request.FaviconSvg is not null))
      throw AdminError(400, "INVALID_BRANDING", "Bitte überprüfe die Logo-Einstellungen.");
    var login = request.ChangeLogin ? PlatformSvg.Validate(request.LoginSvg) : null;
    var favicon = request.ChangeFavicon ? PlatformSvg.Validate(request.FaviconSvg) : null;
    var current = await ReadBrandingAsync(c, t, true, ct);
    RequireContentRevision(current.Revision, request.ExpectedRevision.Value);
    await Exec(c, t, """
      UPDATE platform_branding SET
        login_svg = CASE WHEN @changeLogin THEN @login ELSE login_svg END,
        favicon_svg = CASE WHEN @changeFavicon THEN @favicon ELSE favicon_svg END,
        revision = revision + 1, updated_at = UTC_TIMESTAMP(6)
      WHERE id = 1 AND revision = @expected;
      """, ct, ("@changeLogin", request.ChangeLogin), ("@login", (object?)login ?? DBNull.Value),
      ("@changeFavicon", request.ChangeFavicon), ("@favicon", (object?)favicon ?? DBNull.Value), ("@expected", current.Revision));
    await AuditPlatformContentAsync(c, t, actor, "branding", ct);
    var result = await ReadBrandingAsync(c, t, false, ct);
    await t.CommitAsync(ct);
    return result;
  }
}
