using System.Security.Cryptography;
using System.Text;
using Backend.DTOs.Action;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

// Beitrittscode: Die AK-Leitung gibt ihn außerhalb der App weiter. Er gilt nur für aktive
// Mitglieder derselben Organisation und führt nie in die AK-Leitung.
public sealed partial class ActionRepository
{
  // Ohne leicht verwechselbare Zeichen (0/O, 1/I/L, U/V).
  private const string JoinCodeAlphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
  private const int JoinCodeLength = 8;

  public Task<ActionJoinCodeDto> GetJoinCodeAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    return await ReadJoinCodeAsync(c, t, orgId, actionId, ct);
  }, ct);

  public Task<ActionJoinCodeDto> RenewJoinCodeAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    var previous = await ReadJoinCodeAsync(c, t, orgId, actionId, ct);

    await using var cmd = Command(c, t, """
      REPLACE INTO action_join_codes (organization_id, action_id, code, created_by_user_id)
      VALUES (@org, @action, @code, @actor);
      """, ("@org", orgId), ("@action", actionId), ("@actor", actorId),
      ("@code", RandomNumberGenerator.GetString(JoinCodeAlphabet, JoinCodeLength)));
    await cmd.ExecuteNonQueryAsync(ct);

    // Der Code selbst gehört nicht ins Änderungsprotokoll.
    await AuditActionAsync(c, t, actorId, orgId, actionId,
      previous.Code is null ? "Action.join_code.create" : "Action.join_code.renew", null, ct);
    return await ReadJoinCodeAsync(c, t, orgId, actionId, ct);
  }, ct);

  public Task DisableJoinCodeAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    await using var cmd = Command(c, t, """
      DELETE FROM action_join_codes WHERE organization_id = @org AND action_id = @action;
      """, ("@org", orgId), ("@action", actionId));
    if (await cmd.ExecuteNonQueryAsync(ct) > 0)
      await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.join_code.disable", null, ct);
    return true;
  }, ct);

  // Einziger Schreibweg ohne bestehenden Zugang. null: Die Person war schon dabei.
  public Task<ActionWorkgroupDto?> JoinWithCodeAsync(
    ulong actorId, ulong orgId, ulong actionId, string? rawCode, CancellationToken ct = default
  ) => ExecuteAuthorizedAsync(actorId, orgId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    var expected = (await ReadJoinCodeAsync(c, t, orgId, actionId, ct)).Code;
    var entered = new string((rawCode ?? "").Where(ch => !char.IsWhiteSpace(ch) && ch != '-').ToArray()).ToUpperInvariant();
    if (expected is null || !CryptographicOperations.FixedTimeEquals(
      Encoding.UTF8.GetBytes(entered), Encoding.UTF8.GetBytes(expected)))
      throw new AppException(400, "INVALID_JOIN_CODE", "Der Code ist ungültig oder nicht mehr aktiv. Frag die AK-Leitung nach dem aktuellen Code.");

    var workgroups = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    if (workgroups.Any(w => w.MemberIds.Contains(IdText(actorId), StringComparer.Ordinal))) return null;

    // Wer per Code kommt, landet unter „Nicht zugeteilt“, bis die AK-Leitung die Person einteilt.
    var openGroup = workgroups.FirstOrDefault(w => w.Kind == "other");
    ulong workgroupId;
    if (openGroup is null)
    {
      await using var create = Command(c, t, """
        INSERT INTO action_workgroups (organization_id, action_id, name, icon, kind, is_protected, position, revision)
        VALUES (@org, @action, 'Nicht zugeteilt', 'users', 'other', 1, @position, 1);
        """, ("@org", orgId), ("@action", actionId),
        ("@position", await NextPositionAsync(c, t, "action_workgroups", orgId, actionId, ct)));
      await create.ExecuteNonQueryAsync(ct);
      workgroupId = checked((ulong)create.LastInsertedId);
    }
    else
    {
      workgroupId = ulong.Parse(openGroup.Id);
      await using var bump = Command(c, t, """
        UPDATE action_workgroups SET revision = revision + 1
        WHERE organization_id = @org AND action_id = @action AND id = @id;
        """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId));
      await bump.ExecuteNonQueryAsync(ct);
    }

    await using var add = Command(c, t, """
      INSERT INTO action_workgroup_members (organization_id, action_id, workgroup_id, user_id)
      VALUES (@org, @action, @wg, @actor);
      """, ("@org", orgId), ("@action", actionId), ("@wg", workgroupId), ("@actor", actorId));
    await add.ExecuteNonQueryAsync(ct);
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.join", new { workgroupId = IdText(workgroupId) }, ct);
    return (ActionWorkgroupDto?)await ReadWorkgroupByIdAsync(c, t, orgId, actionId, workgroupId, ct);
  }, ct);

  private static async Task<ActionJoinCodeDto> ReadJoinCodeAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    await using var cmd = Command(c, t, """
      SELECT code, created_at FROM action_join_codes
      WHERE organization_id = @org AND action_id = @action;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    return await reader.ReadAsync(ct)
      ? new ActionJoinCodeDto(reader.GetString(0), FormatWallClock(reader.GetDateTime(1)))
      : new ActionJoinCodeDto(null, null);
  }
}
