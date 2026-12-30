using System.Security.Claims;
using Backend.DTOs.Cookbook;
using Backend.Exceptions;
using Backend.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/cookbook")]
public sealed class CookbookController(
  CookbookRepository cookbookRepository
) : ControllerBase
{
  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  [HttpGet("recipes")]
  public async Task<IActionResult> GetRecipes(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    return Ok(await cookbookRepository.GetRecipesAsync(userId, organizationId, ct));
  }

  [HttpPost("recipes")]
  [RequestSizeLimit(3_200_000)]
  public async Task<IActionResult> CreateRecipe(
    ulong organizationId,
    [FromBody] RecipeWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var values = request.Validate(updating: false);
    var created = await cookbookRepository.CreateRecipeAsync(userId, organizationId, values, ct);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("recipes/{recipeId}")]
  [RequestSizeLimit(3_200_000)]
  public async Task<IActionResult> UpdateRecipe(
    ulong organizationId,
    string recipeId,
    [FromBody] RecipeWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(recipeId, "INVALID_RECIPE", "Ungültige Rezept-ID.");
    var values = request.Validate(updating: true);
    var updated = await cookbookRepository.UpdateRecipeAsync(userId, organizationId, id, values, ct);
    return Ok(updated);
  }

  [HttpDelete("recipes/{recipeId}")]
  public async Task<IActionResult> ArchiveRecipe(
    ulong organizationId,
    string recipeId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(recipeId, "INVALID_RECIPE", "Ungültige Rezept-ID.");
    if (revision == 0)
      throw new AppException(400, "INVALID_RECIPE", "Eine gültige Rezeptversion ist erforderlich.");
    await cookbookRepository.ArchiveRecipeAsync(userId, organizationId, id, revision, ct);
    return NoContent();
  }

  [HttpGet("recipes/{recipeId}/usage")]
  public async Task<IActionResult> GetRecipeUsage(
    ulong organizationId,
    string recipeId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(recipeId, "INVALID_RECIPE", "Ungültige Rezept-ID.");
    return Ok(await cookbookRepository.GetRecipeUsageAsync(userId, organizationId, id, ct));
  }

  [HttpGet("custom-ingredients")]
  public async Task<IActionResult> GetCustomIngredients(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    return Ok(await cookbookRepository.GetCustomIngredientsAsync(userId, organizationId, ct));
  }

  [HttpPost("custom-ingredients")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> UpsertCustomIngredient(
    ulong organizationId,
    [FromBody] CustomIngredientWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var values = request.Validate();
    var saved = await cookbookRepository.UpsertCustomIngredientAsync(userId, organizationId, values, ct);
    return Ok(saved);
  }

  [HttpDelete("custom-ingredients/{ingredientId}")]
  public async Task<IActionResult> DeleteCustomIngredient(
    ulong organizationId,
    string ingredientId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(ingredientId, "INVALID_INGREDIENT", "Ungültige Zutaten-ID.");
    await cookbookRepository.DeleteCustomIngredientAsync(userId, organizationId, id, ct);
    return NoContent();
  }

  [HttpGet("shopping-lists")]
  public async Task<IActionResult> GetShoppingLists(
    ulong organizationId,
    [FromQuery] string? actionKey,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var validActionKey = string.IsNullOrWhiteSpace(actionKey)
      ? null
      : CookbookValidation.ValidateActionKey(actionKey);
    return Ok(await cookbookRepository.GetShoppingListsAsync(userId, organizationId, validActionKey, ct));
  }

  [HttpPost("shopping-lists")]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> CreateShoppingList(
    ulong organizationId,
    [FromBody] ShoppingListWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var values = request.Validate(updating: false);
    var created = await cookbookRepository.CreateShoppingListAsync(userId, organizationId, values, ct);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("shopping-lists/{listId}")]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> UpdateShoppingList(
    ulong organizationId,
    string listId,
    [FromBody] ShoppingListWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(listId, "INVALID_SHOPPING_LIST", "Ungültige Einkaufslisten-ID.");
    var values = request.Validate(updating: true);
    var updated = await cookbookRepository.UpdateShoppingListAsync(userId, organizationId, id, values, ct);
    return Ok(updated);
  }

  [HttpDelete("shopping-lists/{listId}")]
  public async Task<IActionResult> ArchiveShoppingList(
    ulong organizationId,
    string listId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(listId, "INVALID_SHOPPING_LIST", "Ungültige Einkaufslisten-ID.");
    if (revision == 0)
      throw new AppException(400, "INVALID_SHOPPING_LIST", "Eine gültige Einkaufslisten-Version ist erforderlich.");
    await cookbookRepository.ArchiveShoppingListAsync(userId, organizationId, id, revision, ct);
    return NoContent();
  }

  [HttpPatch("shopping-lists/{listId}/items/{itemId}/checked")]
  [RequestSizeLimit(8_000)]
  public async Task<IActionResult> SetShoppingItemChecked(
    ulong organizationId,
    string listId,
    string itemId,
    [FromBody] ShoppingItemCheckedRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    var id = CookbookValidation.RequireId(listId, "INVALID_SHOPPING_LIST", "Ungültige Einkaufslisten-ID.");
    var values = request.Validate(itemId);
    var updated = await cookbookRepository.SetShoppingItemCheckedAsync(userId, organizationId, id, values, ct);
    return Ok(updated);
  }

  [HttpGet("shopping-quick-access")]
  public async Task<IActionResult> GetShoppingQuickAccess(
    ulong organizationId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    CookbookValidation.RequireOrganization(organizationId);
    return Ok(await cookbookRepository.GetShoppingQuickAccessAsync(userId, organizationId, ct));
  }
}
