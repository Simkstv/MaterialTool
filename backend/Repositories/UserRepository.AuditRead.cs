using System.Data;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Backend.DTOs.Audit;
using MySqlConnector;

namespace Backend.Repositories;

public sealed partial class UserRepository
{
  // Read permission and data in one repeatable-read snapshot. Never infer platform
  // access from membership, a supplied organization ID or an admin-looking role name.
  private async Task<T> ReadAuditAsync<T>(ulong actor, bool platform, ulong? org,
    Func<MySqlConnection, MySqlTransaction, Task<T>> read, CancellationToken ct)
  {
    await using var c = await _databaseService.OpenConnectionAsync(ct);
    await using var t = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
    var allowed = platform
      ? await Number(c, t, """
        SELECT COUNT(*) FROM users u WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM effective_platform_permissions p WHERE p.user_id = u.id
            AND p.permission_key IN ('Platform.auditLog.view', 'Platform.all'));
        """, ct, ("@actor", actor))
      : await Number(c, t, """
        SELECT COUNT(*) FROM users u WHERE u.id = @actor AND u.is_active = 1 AND u.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM effective_organization_permissions p WHERE p.user_id = u.id
            AND p.organization_id = @org AND p.permission_key IN ('AuditLog.view', 'AuditLog.all'));
        """, ct, ("@actor", actor), ("@org", org));
    if (allowed != 1 || (!platform && !org.HasValue)) throw Denied();
    var result = await read(c, t);
    await t.CommitAsync(ct);
    return result;
  }

  // Only names the administration shows anyway. Materials, recipes and actions have their own
  // read rights, so the audit log keeps showing their number.
  private const string AuditTargetName = """
    CASE a.target_type
      WHEN 'user' THEN (SELECT CONCAT(tu.firstname, ' ', tu.lastname) FROM users tu
        WHERE tu.id = CAST(a.target_id AS UNSIGNED) AND tu.deleted_at IS NULL)
      WHEN 'role' THEN (SELECT tr.name FROM roles tr
        WHERE tr.id = CAST(a.target_id AS UNSIGNED) AND tr.organization_id = a.organization_id)
      WHEN 'organization' THEN o.name
      WHEN 'master_data_location' THEN (SELECT tl.name FROM master_data_locations tl
        WHERE tl.id = CAST(a.target_id AS UNSIGNED) AND tl.organization_id = a.organization_id)
    END
    """;
  private const string AuditSelect = """
    SELECT a.id, a.organization_id, o.name AS organization_name,
      a.actor_user_id, CONCAT(u.firstname, ' ', u.lastname) AS actor_name,
      a.action, a.target_type, a.target_id, a.created_at,
    """ + "\n" + AuditTargetName + " AS target_name";
  private const string AuditFrom = """
    FROM audit_logs a
    LEFT JOIN organizations o ON o.id = a.organization_id
    LEFT JOIN users u ON u.id = a.actor_user_id
    """;
  // A null organization in organization mode is never a wildcard. Accesses by tool admins have their own
  // history for organization admins and never show up for holders of the audit permission.
  private const string AuditScope = """
    ((@platform = 1 AND (@org IS NULL OR a.organization_id = @org))
      OR (@platform = 0 AND a.organization_id = @org AND a.action NOT LIKE 'OrganizationAccess.%'))
    """;

  private static string? AuditText(MySqlDataReader r, string column) =>
    r.IsDBNull(r.GetOrdinal(column)) ? null : r.GetString(column);
  private static string? AuditId(MySqlDataReader r, string column) =>
    r.IsDBNull(r.GetOrdinal(column)) ? null : IdText(r.GetUInt64(column));
  private static AuditEntryDto ReadAuditEntry(MySqlDataReader r) => new(
    IdText(r.GetUInt64("id")), AuditId(r, "organization_id"), AuditText(r, "organization_name"),
    AuditId(r, "actor_user_id"), AuditText(r, "actor_name"), r.GetString("action"),
    AuditText(r, "target_type"), AuditText(r, "target_id"), AuditText(r, "target_name"),
    // DATETIME has no zone. Preserve recorded fields instead of falsely marking legacy values UTC.
    r.GetDateTime("created_at").ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture));

  private static DateTime? AuditDate(string? value)
  {
    if (string.IsNullOrEmpty(value)) return null;
    if (!DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture,
        DateTimeStyles.None, out var date) || date.Year < 1000 || date.Year > 9998)
      throw AdminError(400, "INVALID_AUDIT_DATE", "Bitte gib ein gültiges Datum ein.");
    return date.ToDateTime(TimeOnly.MinValue);
  }

  public Task<AuditPageDto> ListAuditEntriesAsync(ulong actor, bool platform, ulong? org,
    AuditQuery query, CancellationToken ct) =>
    ReadAuditAsync<AuditPageDto>(actor, platform, org, async (c, t) =>
    {
      var search = query.Search?.Trim() ?? "";
      var action = query.Action?.Trim() ?? "";
      // Keys whose German label matches the search; the labels live in the frontend only.
      var searchActions = search.Length == 0 ? "" : query.SearchActions ?? "";
      var from = AuditDate(query.From);
      var to = AuditDate(query.To);
      if (search.Length > 150 || action.Length > 150 || query.PageSize is < 1 or > 100
          || searchActions.Length > 8000 || !Regex.IsMatch(searchActions, @"\A[A-Za-z0-9_.,]*\z")
          || query.BeforeId == 0 || (from.HasValue && to.HasValue && from.Value > to.Value))
        throw AdminError(400, "INVALID_AUDIT_FILTER", "Bitte überprüfe die Filter und den Datumsbereich.");

      await using var cmd = Cmd(c, t, AuditSelect + "\n" + AuditFrom + "\nWHERE " + AuditScope + """
        
        AND (@before IS NULL OR a.id < @before)
        AND (@action = '' OR BINARY a.action = BINARY @action)
        AND (@from IS NULL OR a.created_at >= @from)
        AND (@to IS NULL OR a.created_at < @to)
        AND (@search = '' OR LOCATE(@search, a.action) > 0
          OR FIND_IN_SET(a.action, @searchActions) > 0
          OR LOCATE(@search, COALESCE(a.target_type, '')) > 0
          OR LOCATE(@search, COALESCE(a.target_id, '')) > 0
          OR LOCATE(@search, COALESCE(CONCAT(u.firstname, ' ', u.lastname), '')) > 0
          OR LOCATE(@search, COALESCE(CAST(a.actor_user_id AS CHAR), '')) > 0
          OR LOCATE(@search, COALESCE(o.name, '')) > 0
          OR LOCATE(@search, COALESCE(
        """ + AuditTargetName + """
          , '')) > 0)
        ORDER BY a.id DESC LIMIT @limit;
        """, ("@platform", platform), ("@org", org), ("@before", query.BeforeId),
        ("@search", search), ("@searchActions", searchActions), ("@action", action), ("@from", from),
        ("@to", to?.AddDays(1)), ("@limit", query.PageSize + 1));
      var rows = new List<AuditEntryDto>();
      await using var reader = await cmd.ExecuteReaderAsync(ct);
      while (await reader.ReadAsync(ct)) rows.Add(ReadAuditEntry(reader));
      var items = rows.Take(query.PageSize).ToArray();
      return new AuditPageDto(items, rows.Count > query.PageSize ? items[^1].Id : null);
    }, ct);

  public Task<AuditFiltersDto> GetAuditFiltersAsync(ulong actor, bool platform, ulong? org,
    CancellationToken ct) =>
    ReadAuditAsync<AuditFiltersDto>(actor, platform, org, async (c, t) =>
    {
      var organizations = new List<AuditOrganizationDto>();
      // Platform auditors can select inactive organizations too; organization viewers never enumerate others.
      if (platform)
      {
        await using var cmd = Cmd(c, t, "SELECT id, name FROM organizations ORDER BY name, id;");
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) organizations.Add(new(IdText(reader.GetUInt64(0)), reader.GetString(1)));
      }
      var actions = new List<string>();
      await using (var cmd = Cmd(c, t, "SELECT DISTINCT a.action FROM audit_logs a WHERE " + AuditScope +
        " ORDER BY a.action LIMIT 500;", ("@platform", platform), ("@org", org)))
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
        while (await reader.ReadAsync(ct)) actions.Add(reader.GetString(0));
      return new AuditFiltersDto(organizations.ToArray(), actions.ToArray());
    }, ct);

  public Task<AuditDetailDto> GetAuditDetailAsync(ulong actor, bool platform, ulong? org,
    ulong id, CancellationToken ct) =>
    ReadAuditAsync<AuditDetailDto>(actor, platform, org, async (c, t) =>
    {
      // Never send arbitrary JSON, secrets or oversized historical payloads to the browser.
      await using var cmd = Cmd(c, t, AuditSelect + """
        , a.details IS NOT NULL AS has_details,
        CASE WHEN OCTET_LENGTH(a.details) <= 32768
          AND a.action IN ('Role.permissions.update', 'Role.assign', 'Role.revoke', 'Role.migrate', 'Organization.modules.update', 'Platform.settings.update',
            'Auth.login.failed', 'Auth.login.throttled',
            'OrganizationAccess.grant', 'OrganizationAccess.end',
            'OrganizationAccess.read', 'OrganizationAccess.change', 'OrganizationAccess.delete')
          THEN a.details ELSE NULL END AS safe_candidate
        """ + "\n" + AuditFrom + "\nWHERE " + AuditScope + " AND a.id = @id;",
        ("@platform", platform), ("@org", org), ("@id", id));
      AuditEntryDto entry;
      Dictionary<string, object>? details;
      bool restricted;
      await using (var reader = await cmd.ExecuteReaderAsync(ct))
      {
        if (!await reader.ReadAsync(ct))
          throw AdminError(404, "AUDIT_NOT_FOUND", "Der Protokolleintrag wurde nicht gefunden.");
        entry = ReadAuditEntry(reader);
        details = ProjectAuditDetails(entry.Action, AuditText(reader, "safe_candidate"));
        restricted = reader.GetBoolean("has_details") && details is null;
      }
      if (details is not null) await DescribeAuditDetailsAsync(c, t, details, ct);
      return new AuditDetailDto(entry, details, restricted);
    }, ct);

  // Replaces the stored member ID and permission keys by what the administration calls them.
  private static async Task DescribeAuditDetailsAsync(MySqlConnection c, MySqlTransaction t,
    Dictionary<string, object> details, CancellationToken ct)
  {
    if (details.Remove("memberId", out var memberId))
    {
      await using var cmd = Cmd(c, t,
        "SELECT CONCAT(firstname, ' ', lastname) FROM users WHERE id = @id AND deleted_at IS NULL;",
        ("@id", ulong.Parse((string)memberId, CultureInfo.InvariantCulture)));
      details["member"] = await cmd.ExecuteScalarAsync(ct) as string ?? $"Benutzer Nr. {memberId}";
    }
    if (!details.ContainsKey("added")) return;
    var descriptions = new Dictionary<string, string>(StringComparer.Ordinal);
    await using (var cmd = Cmd(c, t, "SELECT permission_key, description FROM permissions WHERE scope = 'Organization';"))
    await using (var reader = await cmd.ExecuteReaderAsync(ct))
      while (await reader.ReadAsync(ct)) descriptions[reader.GetString(0)] = reader.GetString(1);
    foreach (var key in new[] { "added", "removed" })
      details[key] = ((string[])details[key]).Select(item => descriptions.GetValueOrDefault(item, item)).ToArray();
  }

  private static Dictionary<string, object>? ProjectAuditDetails(string action, string? raw)
  {
    if (raw is null) return null;
    try
    {
      using var document = JsonDocument.Parse(raw, new JsonDocumentOptions { MaxDepth = 8 });
      var root = document.RootElement;
      if (root.ValueKind != JsonValueKind.Object) return null;
      var result = new Dictionary<string, object>(StringComparer.Ordinal);
      if (action == "Role.permissions.update")
      {
        foreach (var key in new[] { "added", "removed" })
        {
          if (!root.TryGetProperty(key, out var values) || values.ValueKind != JsonValueKind.Array
              || values.GetArrayLength() > 512) return null;
          var items = new List<string>();
          foreach (var value in values.EnumerateArray())
          {
            if (value.ValueKind != JsonValueKind.String) return null;
            var text = value.GetString()!;
            if (text.Length > 150 || !Regex.IsMatch(text, @"\A[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+\z"))
              return null;
            items.Add(text);
          }
          result[key] = items.ToArray();
        }
      }
      else if (action is "Role.assign" or "Role.revoke")
      {
        if (!root.TryGetProperty("memberId", out var member) || member.ValueKind != JsonValueKind.String
            || !ulong.TryParse(member.GetString(), NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            || id == 0) return null;
        result["memberId"] = IdText(id);
      }
      else if (action == "Role.migrate")
      {
        foreach (var key in new[] { "removedRole", "role" })
          if (root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
              && value.GetString() is { Length: > 0 and <= 150 } name)
            result[key] = name;
      }
      else if (action is "Auth.login.failed" or "Auth.login.throttled")
      {
        if (!root.TryGetProperty("clientIp", out var clientIp) || clientIp.ValueKind != JsonValueKind.String
            || !Regex.IsMatch(clientIp.GetString()!, @"\A[0-9a-f.:]{2,45}(/64)?\z")) return null;
        result["clientIp"] = clientIp.GetString()!;
      }
      else if (action.StartsWith("OrganizationAccess.", StringComparison.Ordinal))
      {
        if (!root.TryGetProperty("grantId", out var grant) || grant.ValueKind != JsonValueKind.String
            || !ulong.TryParse(grant.GetString(), NumberStyles.None, CultureInfo.InvariantCulture, out var grantId)
            || grantId == 0) return null;
        result["grantId"] = IdText(grantId);
        if (action is "OrganizationAccess.grant" or "OrganizationAccess.end") return result;
        foreach (var (key, pattern) in new[] { ("method", @"\A[A-Z]{3,7}\z"), ("route", @"\A[A-Za-z0-9/{}-]{1,200}\z") })
        {
          if (!root.TryGetProperty(key, out var value) || value.ValueKind != JsonValueKind.String
              || !Regex.IsMatch(value.GetString()!, pattern)) return null;
          result[key] = value.GetString()!;
        }
      }
      else if (action == "Platform.settings.update")
      {
        foreach (var key in new[] { "signupEnabledBefore", "signupEnabledAfter",
          "organizationSignupEnabledBefore", "organizationSignupEnabledAfter", "signupNoticeChanged" })
          if (root.TryGetProperty(key, out var value) && value.ValueKind is JsonValueKind.True or JsonValueKind.False)
            result[key] = value.GetBoolean();
      }
      else if (action == "Organization.modules.update")
      {
        foreach (var key in new[] { "actions", "cookbook", "material", "materialGroups", "scanner", "damages" })
          if (root.TryGetProperty(key, out var value) && value.ValueKind is JsonValueKind.True or JsonValueKind.False)
            result[key] = value.GetBoolean();
      }
      return result.Count == 0 ? null : result;
    }
    catch (JsonException) { return null; }
  }
}
