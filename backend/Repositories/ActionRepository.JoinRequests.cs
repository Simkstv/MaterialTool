using System.Globalization;
using Backend.Exceptions;
using Backend.Services;
using MySqlConnector;

namespace Backend.Repositories;

// Beitrittsanfragen: Wer eine Aktion nur lesen darf, fragt an. Die AK-Leitung nimmt die Person in
// einen Arbeitskreis auf oder lehnt ab. Gespeichert ist eine Anfrage nur, solange sie offen ist.
public sealed partial class ActionRepository
{
  // false: Die Anfrage war schon offen.
  public Task<bool> RequestJoinAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) => ExecuteForReadingAsync(actorId, orgId, actionId, async (c, t, canAccess) =>
  {
    if (!await OrganizationAccess.IsMemberAsync(c, t, actorId, orgId, ct))
      throw new AppException(403, "TEMPORARY_ACCESS_CANNOT_JOIN", "Mit temporärem Zugriff kannst du keiner Aktion beitreten.");
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    if (canAccess)
      throw new AppException(409, "ACTION_ALREADY_JOINED", "Du hast bereits Zugang zu dieser Aktion.");

    await using var cmd = Command(c, t, """
      INSERT IGNORE INTO action_join_requests (organization_id, action_id, user_id)
      VALUES (@org, @action, @actor);
      """, ("@org", orgId), ("@action", actionId), ("@actor", actorId));
    if (await cmd.ExecuteNonQueryAsync(ct) == 0) return false;
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.join_request.create", null, ct);
    return true;
  }, ct);

  // Betrifft immer nur die eigene Anfrage. false: Es gab keine offene mehr.
  public Task<bool> WithdrawJoinRequestAsync(
    ulong actorId, ulong orgId, ulong actionId, CancellationToken ct = default
  ) => ExecuteForReadingAsync(actorId, orgId, actionId, async (c, t, _) =>
  {
    if (!await ClearJoinRequestsAsync(c, t, orgId, actionId, [actorId], ct)) return false;
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.join_request.withdraw", null, ct);
    return true;
  }, ct);

  // workgroupId null: Die Person landet unter „Nicht zugeteilt“.
  public Task AcceptJoinRequestAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong personId, ulong? workgroupId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    if (!await ClearJoinRequestsAsync(c, t, orgId, actionId, [personId], ct)) throw JoinRequestNotFound();

    await ValidateOrgMembersExistAsync(c, t, orgId, [personId], ct);
    var workgroups = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    if (workgroupId is null)
      await AddToOpenWorkgroupAsync(c, t, orgId, actionId, workgroups, personId, ct);
    else
    {
      // In die AK-Leitung führt eine Anfrage nie.
      var workgroup = workgroups.FirstOrDefault(w => w.Kind == "custom" && w.Id == IdText(workgroupId.Value))
        ?? throw new AppException(404, "ACTION_WORKGROUP_NOT_FOUND", "Der Arbeitskreis wurde nicht gefunden.");
      await ChangeMembershipAsync(c, t, orgId, actionId, workgroup, personId, add: true, ct);
    }

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.person.set", new
    {
      userId = IdText(personId), lead = false, added = true, workgroupId = workgroupId is null ? null : IdText(workgroupId.Value),
    }, ct);
    return true;
  }, ct);

  public Task DeclineJoinRequestAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong personId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    if (!await ClearJoinRequestsAsync(c, t, orgId, actionId, [personId], ct)) throw JoinRequestNotFound();
    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.join_request.decline", new { userId = IdText(personId) }, ct);
    return true;
  }, ct);

  // Die älteste Anfrage zuerst.
  private static async Task<List<string>> ReadJoinRequestUserIdsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, CancellationToken ct
  )
  {
    var result = new List<string>();
    await using var cmd = Command(c, t, """
      SELECT r.user_id FROM action_join_requests r
      JOIN organization_members m ON m.organization_id = r.organization_id
        AND m.user_id = r.user_id AND m.status = 'active'
      JOIN users u ON u.id = r.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
      WHERE r.organization_id = @org AND r.action_id = @action
      ORDER BY r.created_at ASC, r.user_id ASC;
      """, ("@org", orgId), ("@action", actionId));
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct)) result.Add(IdText(reader.GetUInt64(0)));
    return result;
  }

  // Auch wer auf anderem Weg in die Aktion kommt, hat keine offene Anfrage mehr.
  private static async Task<bool> ClearJoinRequestsAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, IReadOnlyCollection<ulong> userIds, CancellationToken ct
  )
  {
    if (userIds.Count == 0) return false;
    var ids = string.Join(", ", userIds.Select(id => id.ToString(CultureInfo.InvariantCulture)));
    await using var cmd = Command(c, t, $"""
      DELETE FROM action_join_requests
      WHERE organization_id = @org AND action_id = @action AND user_id IN ({ids});
      """, ("@org", orgId), ("@action", actionId));
    return await cmd.ExecuteNonQueryAsync(ct) > 0;
  }

  private static AppException JoinRequestNotFound() =>
    new(404, "ACTION_JOIN_REQUEST_NOT_FOUND", "Die Anfrage ist nicht mehr offen.");
}
