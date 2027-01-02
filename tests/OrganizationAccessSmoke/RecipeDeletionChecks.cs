namespace OrganizationAccessSmoke;

// Rezepte sind für alle Organisationen sichtbar. Löschen darf sie, wer sie erstellt hat, und jeder Tool-Admin.
internal static partial class Smoke
{
  private static async Task CheckRecipeDeletionAsync()
  {
    await using var api = new TestApi(connectionString);
    var adminId = await api.SeedUserAsync("rezept-t@example.org", platformAdmin: true);
    var creatorId = await api.SeedUserAsync("rezept-a@example.org");
    var otherId = await api.SeedUserAsync("rezept-b@example.org");
    var own = await api.SeedOrganizationAsync("rezept-eigene");
    var foreign = await api.SeedOrganizationAsync("rezept-fremde");
    await api.SeedMembershipAsync(own, adminId);
    await api.SeedMembershipAsync(foreign, creatorId, organizationAdmin: true);
    await api.SeedMembershipAsync(foreign, otherId, organizationAdmin: true);
    await GrantAllPermissionsAsync(foreign);
    // Der Tool-Admin darf das Kochbuch hier nur ansehen.
    var viewer = await InsertAsync($"INSERT INTO roles (organization_id, role_key, name) VALUES ({own}, 'Mitglied', 'Mitglied')");
    await ExecuteAsync($"INSERT INTO role_permissions (role_id, permission_id) SELECT {viewer}, id FROM permissions WHERE permission_key = 'Cookbook.view'");
    await ExecuteAsync($"INSERT INTO organization_member_roles (organization_id, user_id, role_id) VALUES ({own}, {adminId}, {viewer})");

    var admin = await api.SignInAsync("rezept-t@example.org");
    var creator = await api.SignInAsync("rezept-a@example.org");
    var other = await api.SignInAsync("rezept-b@example.org");

    var first = await SeedRecipeAsync(foreign, creatorId, "Dal");
    var second = await SeedRecipeAsync(foreign, creatorId, "Chili");
    string Path(ulong organization, ulong recipe, int revision = 1) => Organization(organization, $"cookbook/recipes/{recipe}?revision={revision}");

    Equal("False/True", await RightsAsync(admin, own, first), "Tool-Admin: nur löschen, nicht bearbeiten");
    Equal("True/True", await RightsAsync(creator, foreign, first), "Ersteller: bearbeiten und löschen");
    Equal("False/False", await RightsAsync(other, foreign, first), "anderer Organisations-Admin: weder noch");

    Equal("RECIPE_NOT_CREATOR", (await other.DeleteAsync(Path(foreign, first))).ErrorCode, "fremdes Rezept bleibt für andere gesperrt");
    Equal(403, (await admin.DeleteAsync(Path(foreign, first))).Status, "Tool-Admin ohne Freigabe nicht über die fremde Organisation");
    Equal(409, (await admin.DeleteAsync(Path(own, first, 7))).Status, "veraltete Version");
    Equal(204, (await admin.DeleteAsync(Path(own, first))).Status, "Tool-Admin löscht ein fremdes Rezept");
    Equal(404, (await admin.DeleteAsync(Path(own, first, 2))).Status, "schon gelöscht");
    Equal("1", await ScalarAsync($"SELECT COUNT(*) FROM audit_logs WHERE organization_id = {foreign} AND actor_user_id = {adminId} AND action = 'Cookbook.recipe.delete' AND target_id = '{first}' AND details LIKE '%Dal%'"),
      "Eintrag im Protokoll der betroffenen Organisation");
    Equal(204, (await creator.DeleteAsync(Path(foreign, second))).Status, "Ersteller löscht das eigene Rezept");
  }

  private static Task<ulong> SeedRecipeAsync(ulong organization, ulong creator, string name) => InsertAsync(
    $"INSERT INTO recipes (organization_id, name, category, diet_form, tags_json, portions, created_by) VALUES ({organization}, '{name}', 'Hauptgericht', 'Vegan', '[]', 10, {creator})");

  private static async Task<string> RightsAsync(ApiSession session, ulong organization, ulong recipe)
  {
    var response = await session.GetAsync(Organization(organization, "cookbook/recipes"));
    var entry = response.Body.GetProperty("recipes").EnumerateArray().Single(item => item.GetProperty("id").GetString() == recipe.ToString());
    return $"{entry.GetProperty("canEdit").GetBoolean()}/{entry.GetProperty("canDelete").GetBoolean()}";
  }
}
