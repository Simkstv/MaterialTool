using System.Globalization;
using System.Text.Json;
using Backend.DTOs.Action;
using Backend.Exceptions;
using MySqlConnector;

namespace Backend.Repositories;

// Personen mit Zugriff: Die AK-Leitung nimmt Personen ihrer Organisation direkt auf,
// macht sie zur Leitung oder entfernt sie vollständig aus der Aktion.
public sealed partial class ActionRepository
{
  public Task SetPersonAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong personId, bool lead, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    var workgroups = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    var memberships = workgroups.Where(w => w.MemberIds.Contains(IdText(personId), StringComparer.Ordinal)).ToList();
    var leadGroup = workgroups.First(w => w.Kind == "lead");
    if (memberships.Contains(leadGroup) == lead && memberships.Count > 0) return true;

    if (lead)
    {
      await ChangeMembershipAsync(c, t, orgId, actionId, leadGroup, personId, add: true, ct);
      // Mit einer Aufgabe in der Aktion ist die Person nicht mehr „Nicht zugeteilt“.
      foreach (var open in memberships.Where(w => w.Kind == "other"))
        await ChangeMembershipAsync(c, t, orgId, actionId, open, personId, add: false, ct);
    }
    else
    {
      if (memberships.Contains(leadGroup))
        await ChangeMembershipAsync(c, t, orgId, actionId, leadGroup, personId, add: false, ct);
      else
        await ValidateOrgMembersExistAsync(c, t, orgId, [personId], ct);
      if (memberships.All(w => w.Kind == "lead"))
        await AddToOpenWorkgroupAsync(c, t, orgId, actionId, workgroups, personId, ct);
    }

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.person.set", new { userId = IdText(personId), lead, added = memberships.Count == 0 }, ct);
    return true;
  }, ct);

  // Nimmt jeden Weg in die Aktion weg: alle Arbeitskreise und die Teilnehmendenliste.
  // Wer die Aktion erstellt hat, behält den Zugang trotzdem (ActionAccess).
  public Task RemovePersonAsync(
    ulong actorId, ulong orgId, ulong actionId, ulong personId, CancellationToken ct = default
  ) => ExecuteForActionAsync(actorId, orgId, actionId, async (c, t) =>
  {
    await EnsureActiveActionAsync(c, t, orgId, actionId, ct);
    await RequirePeopleManagerAsync(c, t, actorId, orgId, actionId, ct);
    var person = IdText(personId);
    var workgroups = await ReadWorkgroupsAsync(c, t, orgId, actionId, ct);
    foreach (var workgroup in workgroups.Where(w => w.MemberIds.Contains(person, StringComparer.Ordinal)))
      await ChangeMembershipAsync(c, t, orgId, actionId, workgroup, personId, add: false, ct);

    string? json;
    await using (var read = Command(c, t, """
      SELECT participants_json FROM actions WHERE organization_id = @org AND id = @action;
      """, ("@org", orgId), ("@action", actionId)))
      json = await read.ExecuteScalarAsync(ct) as string;
    var participants = ReadParticipantMembers(json);
    if (participants.RemoveAll(m => string.Equals(m.UserId, person, StringComparison.Ordinal)) > 0)
    {
      await using var write = Command(c, t, """
        UPDATE actions SET participants_json = @participants, revision = revision + 1
        WHERE organization_id = @org AND id = @action;
        """, ("@org", orgId), ("@action", actionId),
        ("@participants", JsonSerializer.Serialize(participants, JsonOptions)));
      await write.ExecuteNonQueryAsync(ct);
    }

    await AuditActionAsync(c, t, actorId, orgId, actionId, "Action.person.remove", new { userId = person }, ct);
    return true;
  }, ct);

  private static async Task ChangeMembershipAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId, ActionWorkgroupDto workgroup,
    ulong personId, bool add, CancellationToken ct
  )
  {
    var workgroupId = ulong.Parse(workgroup.Id, CultureInfo.InvariantCulture);
    var current = workgroup.MemberIds.Select(id => ulong.Parse(id, CultureInfo.InvariantCulture)).ToList();
    var next = add ? [.. current, personId] : current.Where(id => id != personId).ToList();
    await ValidateMemberChangeAsync(c, t, orgId, workgroup, next, ct);
    await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, workgroupId, next, ct);
    await using var bump = Command(c, t, """
      UPDATE action_workgroups SET revision = revision + 1
      WHERE organization_id = @org AND action_id = @action AND id = @id;
      """, ("@org", orgId), ("@action", actionId), ("@id", workgroupId));
    await bump.ExecuteNonQueryAsync(ct);
  }

  // „Nicht zugeteilt“ entsteht erst, wenn die erste Person darin landet.
  private static async Task<ulong> AddToOpenWorkgroupAsync(
    MySqlConnection c, MySqlTransaction t, ulong orgId, ulong actionId,
    IReadOnlyList<ActionWorkgroupDto> workgroups, ulong personId, CancellationToken ct
  )
  {
    var openGroup = workgroups.FirstOrDefault(w => w.Kind == "other");
    if (openGroup is not null)
    {
      await ChangeMembershipAsync(c, t, orgId, actionId, openGroup, personId, add: true, ct);
      return ulong.Parse(openGroup.Id, CultureInfo.InvariantCulture);
    }

    await using var create = Command(c, t, """
      INSERT INTO action_workgroups (organization_id, action_id, name, icon, kind, is_protected, position, revision)
      VALUES (@org, @action, 'Nicht zugeteilt', 'users', 'other', 1, @position, 1);
      """, ("@org", orgId), ("@action", actionId),
      ("@position", await NextPositionAsync(c, t, "action_workgroups", orgId, actionId, ct)));
    await create.ExecuteNonQueryAsync(ct);
    var workgroupId = checked((ulong)create.LastInsertedId);
    await ReplaceWorkgroupMembersAsync(c, t, orgId, actionId, workgroupId, [personId], ct);
    return workgroupId;
  }
}
