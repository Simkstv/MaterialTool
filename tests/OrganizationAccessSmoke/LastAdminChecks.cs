namespace OrganizationAccessSmoke;

// Globales Löschen und Sperren darf keine aktive Organisation ohne Administrator zurücklassen.
internal static partial class Smoke
{
  private static async Task CheckLastOrganizationAdminAsync()
  {
    await using var api = new TestApi(connectionString);
    await api.SeedUserAsync("letzter-t@example.org", platformAdmin: true);
    var tool = await api.SignInAsync("letzter-t@example.org");

    var number = 0;
    Task<ulong> User() => api.SeedUserAsync($"letzter-{++number}@example.org");
    async Task<ulong> Admin(ulong organization)
    {
      var id = await User();
      await api.SeedMembershipAsync(organization, id, organizationAdmin: true);
      return id;
    }

    Task<ApiResponse> Delete(ulong user) => tool.DeleteAsync($"/api/platform/users/{user}");
    Task<ApiResponse> SetActive(ulong user, bool isActive) =>
      tool.SendAsync(HttpMethod.Patch, $"/api/platform/users/{user}/status", new { isActive });
    Task<string> Snapshot(ulong user) => ScalarAsync($"""
      SELECT CONCAT_WS('|', u.is_active, u.deleted_at IS NULL, u.password_hash IS NOT NULL, u.session_version,
        (SELECT COUNT(*) FROM organization_members WHERE user_id = u.id),
        (SELECT COUNT(*) FROM organization_member_roles WHERE user_id = u.id),
        (SELECT COUNT(*) FROM audit_logs WHERE target_type = 'user' AND target_id = u.id))
      FROM users u WHERE u.id = {user}
      """);

    async Task Blocked(ulong user, string organization, string name)
    {
      var before = await Snapshot(user);
      foreach (var (action, request) in new (string, Func<Task<ApiResponse>>)[]
        { ("sperren", () => SetActive(user, false)), ("löschen", () => Delete(user)) })
      {
        var response = await request();
        Equal("409 USER_CONFLICT", $"{response.Status} {response.ErrorCode}", $"{name}: {action}");
        var detail = response.Text("detail") ?? "";
        Equal(true, detail.Contains($"„{organization}“") && detail.Contains("zuerst einen weiteren Administrator bestimmen"),
          $"{name}: Meldung beim {action}: {detail}");
        Equal(before, await Snapshot(user), $"{name}: nach dem {action} unverändert");
      }
    }

    async Task Allowed(ulong user, string name)
    {
      var locked = await SetActive(user, false);
      Equal(200, locked.Status, $"{name}: sperren");
      var deleted = await Delete(user);
      Equal(true, deleted.Status is 200 or 204, $"{name}: löschen ({deleted.Status})");
    }

    // Ohne vorheriges Sperren: ein gesperrtes Konto ist kein aktiver Administrator mehr.
    async Task Deletable(ulong user, string name)
    {
      var deleted = await Delete(user);
      Equal(true, deleted.Status is 200 or 204, $"{name}: direkt löschen ({deleted.Status})");
    }

    var single = await api.SeedOrganizationAsync("letzter-allein");
    var only = await Admin(single);
    await Blocked(only, "letzter-allein", "letzter Admin");

    var member = await User();
    await api.SeedMembershipAsync(single, member);
    await Allowed(member, "einfaches Mitglied");

    var pair = await api.SeedOrganizationAsync("letzter-paar");
    var first = await Admin(pair);
    await Admin(pair);
    await Allowed(first, "mit zweitem Admin");
    var pairDelete = await api.SeedOrganizationAsync("letzter-paar-loeschen");
    var removed = await Admin(pairDelete);
    await Admin(pairDelete);
    await Deletable(removed, "mit zweitem Admin");

    foreach (var (slug, change, name) in new[]
    {
      ("letzter-gesperrt", "UPDATE users SET is_active = 0 WHERE id = {0}", "zweiter Admin gesperrt"),
      ("letzter-ohne-passwort", "UPDATE users SET password_hash = NULL WHERE id = {0}", "zweiter Admin ohne Passwort"),
      ("letzter-geloescht", "UPDATE users SET deleted_at = UTC_TIMESTAMP(6) WHERE id = {0}", "zweiter Admin gelöscht"),
      ("letzter-suspendiert", "UPDATE organization_members SET status = 'suspended' WHERE user_id = {0}", "zweiter Admin suspendiert"),
    })
    {
      var organization = await api.SeedOrganizationAsync(slug);
      var target = await Admin(organization);
      var other = await Admin(organization);
      await ExecuteAsync(string.Format(change, other));
      await Blocked(target, slug, name);
    }

    var covered = await api.SeedOrganizationAsync("letzter-a-vertreten");
    var uncovered = await api.SeedOrganizationAsync("letzter-b-offen");
    var both = await Admin(covered);
    await api.SeedMembershipAsync(uncovered, both, organizationAdmin: true);
    await Admin(covered);
    await Blocked(both, "letzter-b-offen", "in einer von zwei Organisationen der letzte");

    foreach (var status in new[] { "archived", "suspended" })
    {
      var organization = await api.SeedOrganizationAsync($"letzter-{status}", status);
      await Allowed(await Admin(organization), $"letzter Admin, Organisation {status}");
      await Deletable(await Admin(organization), $"letzter Admin, Organisation {status}");
    }

    var lockedOrganization = await api.SeedOrganizationAsync("letzter-entsperren");
    var lockedAdmin = await Admin(lockedOrganization);
    await ExecuteAsync($"UPDATE users SET is_active = 0 WHERE id = {lockedAdmin}");
    Equal(200, (await SetActive(lockedAdmin, true)).Status, "letzten Admin entsperren");
    Equal(200, (await SetActive(lockedAdmin, true)).Status, "aktiven letzten Admin erneut entsperren");

    // Zwei Tabs: mehrfach, damit sich die Anfragen wirklich überschneiden.
    for (var round = 1; round <= 5; round++)
    {
      var organization = await api.SeedOrganizationAsync($"letzter-parallel-{round}");
      var left = await Admin(organization);
      var right = await Admin(organization);
      var results = await Task.WhenAll(Delete(left), Delete(right));
      Equal("1 erfolgreich, 1 abgelehnt",
        $"{results.Count(r => r.Status is 200 or 204)} erfolgreich, {results.Count(r => r.Status == 409)} abgelehnt",
        $"parallele Löschungen, Lauf {round}");
      Equal("1", await ScalarAsync($"SELECT COUNT(*) FROM organization_members WHERE organization_id = {organization}"),
        $"ein Admin bleibt, Lauf {round}");
    }
  }
}
