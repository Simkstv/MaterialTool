using System.Text.RegularExpressions;
using Backend.Exceptions;

namespace Backend.DTOs.Cookbook;

public sealed record RecipeIngredientDto(
  string Name,
  string Amount,
  string Category,
  string? Type
);

public sealed record RecipeStepSegmentDto(
  string? Text,
  string? Chip
);

public sealed record RecipeStepDto(
  string Title,
  uint IngredientCount,
  IReadOnlyList<IReadOnlyList<RecipeStepSegmentDto>> Lines
);

public sealed record RecipeUsageEntryDto(
  string Id,
  string EventName,
  string DateLabel,
  uint Portions
);

public sealed record RecipeDto(
  string Id,
  string OrganizationId,
  string Name,
  string Category,
  string DietForm,
  IReadOnlyList<string> Tags,
  string? ImageDataUrl,
  uint Portions,
  uint Revision,
  IReadOnlyList<RecipeIngredientDto> Ingredients,
  IReadOnlyList<RecipeStepDto> Steps,
  string CreatedAt,
  string UpdatedAt,
  string? CreatedByName,
  bool CanEdit,
  bool CanDelete
);

public sealed record RecipeListDto(
  string OrganizationId,
  IReadOnlyList<RecipeDto> Recipes
);

public sealed record RecipeUsageListDto(
  string OrganizationId,
  string RecipeId,
  IReadOnlyList<RecipeUsageEntryDto> Entries
);

public sealed record CustomIngredientDto(
  string Id,
  string OrganizationId,
  string Name,
  string DefaultUnit,
  string Category,
  string DefaultType,
  string UpdatedAt
);

public sealed record CustomIngredientListDto(
  string OrganizationId,
  IReadOnlyList<CustomIngredientDto> Ingredients
);

public sealed record ShoppingListItemDto(
  string Id,
  string ItemKey,
  bool IsCustom,
  string Name,
  string Amount,
  string Category,
  bool IsChecked,
  uint Position
);

public sealed record ShoppingListDto(
  string Id,
  string OrganizationId,
  string ActionKey,
  IReadOnlyList<string> RecipeEntryKeys,
  IReadOnlyDictionary<string, uint> RecipePortionOverrides,
  IReadOnlyList<string> HiddenIngredientKeys,
  IReadOnlyList<ShoppingListItemDto> Items,
  uint Revision,
  string CreatedAt,
  string UpdatedAt
);

public sealed record ShoppingListCollectionDto(
  string OrganizationId,
  IReadOnlyList<ShoppingListDto> ShoppingLists
);

public sealed record ShoppingQuickAccessActionDto(
  string Id,
  string OrganizationId,
  string Title,
  string StartDate,
  string EndDate,
  IReadOnlyList<ShoppingListDto> Lists,
  IReadOnlyList<ShoppingRecipeEntryDto> RecipeEntries
);

public sealed record ShoppingRecipeEntryDto(
  string Key,
  string Date,
  ShoppingRecipeDto Recipe
);

public sealed record ShoppingRecipeDto(
  string Id,
  string Name,
  uint Portions,
  IReadOnlyList<RecipeIngredientDto> Ingredients
);

public sealed record ShoppingQuickAccessDto(
  string OrganizationId,
  IReadOnlyList<ShoppingQuickAccessActionDto> Actions
);

public sealed class RecipeIngredientRequest
{
  public string? Name { get; init; }
  public string? Amount { get; init; }
  public string? Category { get; init; }
  public string? Type { get; init; }
}

public sealed class RecipeStepSegmentRequest
{
  public string? Text { get; init; }
  public string? Chip { get; init; }
}

public sealed class RecipeStepRequest
{
  public string? Title { get; init; }
  public uint? IngredientCount { get; init; }
  public List<List<RecipeStepSegmentRequest?>?>? Lines { get; init; }
}

public sealed class RecipeWriteRequest
{
  public string? Name { get; init; }
  public string? Category { get; init; }
  public string? DietForm { get; init; }
  public List<string?>? Tags { get; init; }
  public uint? Portions { get; init; }
  public string? ImageDataUrl { get; init; }
  public bool? RemoveImage { get; init; }
  public uint? Revision { get; init; }
  public List<RecipeIngredientRequest?>? Ingredients { get; init; }
  public List<RecipeStepRequest?>? Steps { get; init; }

  public RecipeWriteValues Validate(bool updating)
  {
    var name = CookbookValidation.RequireLine(Name, 1, 150, "INVALID_RECIPE", "Bitte gib einen gültigen Rezeptnamen (1–150 Zeichen) ein.");
    var category = CookbookValidation.RequireAllowed(Category, CookbookValidation.RecipeCategories, "INVALID_RECIPE", "Ungültige Rezeptkategorie.");
    var dietForm = CookbookValidation.RequireAllowed(DietForm, CookbookValidation.RecipeDietForms, "INVALID_RECIPE", "Ungültige Ernährungsform.");
    var portions = Portions ?? 0;
    if (portions == 0 || portions > 10_000)
      throw new AppException(400, "INVALID_RECIPE", "Die Portionen müssen zwischen 1 und 10.000 liegen.");

    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_RECIPE", "Ungültige Rezeptversion.");

    var tags = new List<string>();
    var seenTags = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    if (Tags is not null)
    {
      if (Tags.Count > CookbookValidation.MaxTags)
        throw new AppException(400, "INVALID_RECIPE", $"Es sind maximal {CookbookValidation.MaxTags} Tags erlaubt.");
      foreach (var rawTag in Tags)
      {
        var tag = CookbookValidation.RequireLine(rawTag, 1, 40, "INVALID_RECIPE", "Jeder Tag muss zwischen 1 und 40 Zeichen lang sein.");
        if (seenTags.Add(tag))
          tags.Add(tag);
      }
    }

    var imageDataUrl = CookbookValidation.ValidateImageDataUrl(ImageDataUrl);
    var ingredients = CookbookValidation.ValidateIngredients(Ingredients);
    var steps = CookbookValidation.ValidateSteps(Steps);

    return new RecipeWriteValues(
      name,
      category,
      dietForm,
      tags,
      portions,
      imageDataUrl,
      RemoveImage ?? false,
      Revision,
      ingredients,
      steps
    );
  }
}

public sealed record RecipeWriteValues(
  string Name,
  string Category,
  string DietForm,
  IReadOnlyList<string> Tags,
  uint Portions,
  string? ImageDataUrl,
  bool RemoveImage,
  uint? Revision,
  IReadOnlyList<RecipeIngredientDto> Ingredients,
  IReadOnlyList<RecipeStepDto> Steps
);

public sealed class CustomIngredientWriteRequest
{
  public string? Mode { get; init; }
  public string? ExpectedId { get; init; }
  public string? ExpectedUpdatedAt { get; init; }
  public string? Name { get; init; }
  public string? DefaultUnit { get; init; }
  public string? Category { get; init; }
  public string? DefaultType { get; init; }

  public CustomIngredientWriteValues Validate()
  {
    var name = CookbookValidation.RequireLine(Name, 1, 150, "INVALID_INGREDIENT", "Der Zutatenname muss zwischen 1 und 150 Zeichen lang sein.");
    var unit = CookbookValidation.OptionalLine(DefaultUnit, 30, "INVALID_INGREDIENT", "Die Einheit darf maximal 30 Zeichen lang sein.");
    var category = CookbookValidation.OptionalLine(Category, 80, "INVALID_INGREDIENT", "Die Kategorie darf maximal 80 Zeichen lang sein.");
    var defaultType = CookbookValidation.OptionalLine(DefaultType, 40, "INVALID_INGREDIENT", "Der Zutatentyp darf maximal 40 Zeichen lang sein.");
    return new CustomIngredientWriteValues(
      name,
      name.ToLowerInvariant(),
      string.IsNullOrEmpty(unit) ? "Stk." : unit,
      category,
      defaultType
    );
  }
}

public sealed record CustomIngredientWriteValues(
  string Name,
  string NormalizedName,
  string DefaultUnit,
  string Category,
  string DefaultType
);

public sealed class ShoppingCustomItemRequest
{
  public string? ItemKey { get; init; }
  public string? Name { get; init; }
  public string? Amount { get; init; }
  public string? Category { get; init; }
  public bool? IsChecked { get; init; }
}

public sealed class ShoppingListWriteRequest
{
  public string? ActionKey { get; init; }
  public List<string?>? RecipeEntryKeys { get; init; }
  public Dictionary<string, uint>? RecipePortionOverrides { get; init; }
  public List<string?>? HiddenIngredientKeys { get; init; }
  public List<ShoppingCustomItemRequest?>? CustomItems { get; init; }
  public List<string?>? CheckedIngredientKeys { get; init; }
  public uint? Revision { get; init; }

  public ShoppingListWriteValues Validate(bool updating)
  {
    var actionKey = CookbookValidation.ValidateActionKey(ActionKey);
    if (updating ? Revision is null or 0 : Revision.HasValue)
      throw new AppException(400, "INVALID_SHOPPING_LIST", "Ungültige Einkaufslisten-Version.");

    var entryKeys = CookbookValidation.ValidateKeyList(RecipeEntryKeys, 200, 150, "INVALID_SHOPPING_LIST", "Ungültige Rezeptzuordnung in der Einkaufsliste.");
    var hiddenKeys = CookbookValidation.ValidateKeyList(HiddenIngredientKeys, 500, 200, "INVALID_SHOPPING_LIST", "Ungültiger ausgeblendeter Artikel.");
    var checkedKeys = CookbookValidation.ValidateKeyList(CheckedIngredientKeys, 500, 200, "INVALID_SHOPPING_LIST", "Ungültiger abgehakter Artikel.");

    var overrides = new Dictionary<string, uint>(StringComparer.Ordinal);
    if (RecipePortionOverrides is not null)
    {
      if (RecipePortionOverrides.Count > 200)
        throw new AppException(400, "INVALID_SHOPPING_LIST", "Es sind maximal 200 Portionsanpassungen erlaubt.");
      foreach (var (key, value) in RecipePortionOverrides)
      {
        var validKey = CookbookValidation.RequireLine(key, 1, 150, "INVALID_SHOPPING_LIST", "Ungültiger Schlüssel für Portionsanpassung.");
        if (value == 0 || value > 10_000)
          throw new AppException(400, "INVALID_SHOPPING_LIST", "Portionsanpassungen müssen zwischen 1 und 10.000 liegen.");
        overrides[validKey] = value;
      }
    }

    var customItems = new List<ShoppingCustomItemValues>();
    var seenCustomKeys = new HashSet<string>(StringComparer.Ordinal);
    if (CustomItems is not null)
    {
      if (CustomItems.Count > 200)
        throw new AppException(400, "INVALID_SHOPPING_LIST", "Es sind maximal 200 zusätzliche Artikel erlaubt.");
      foreach (var item in CustomItems)
      {
        if (item is null)
          throw new AppException(400, "INVALID_SHOPPING_LIST", "Ungültiger zusätzlicher Artikel.");
        var itemKey = CookbookValidation.RequireLine(item.ItemKey, 1, 200, "INVALID_SHOPPING_LIST", "Ungültige Artikel-ID.");
        if (!seenCustomKeys.Add(itemKey))
          throw new AppException(400, "INVALID_SHOPPING_LIST", "Doppelte Artikel-ID in der Einkaufsliste.");
        var name = CookbookValidation.RequireLine(item.Name, 1, 150, "INVALID_SHOPPING_LIST", "Der Artikelname muss zwischen 1 und 150 Zeichen lang sein.");
        var amount = CookbookValidation.OptionalLine(item.Amount, 60, "INVALID_SHOPPING_LIST", "Die Menge darf maximal 60 Zeichen lang sein.");
        var category = CookbookValidation.OptionalLine(item.Category, 80, "INVALID_SHOPPING_LIST", "Die Kategorie darf maximal 80 Zeichen lang sein.");
        customItems.Add(new ShoppingCustomItemValues(
          itemKey,
          name,
          amount,
          string.IsNullOrEmpty(category) ? "Drogerie" : category,
          item.IsChecked ?? false
        ));
      }
    }

    return new ShoppingListWriteValues(
      actionKey,
      entryKeys,
      overrides,
      hiddenKeys,
      customItems,
      checkedKeys,
      Revision
    );
  }
}

public sealed record ShoppingCustomItemValues(
  string ItemKey,
  string Name,
  string Amount,
  string Category,
  bool IsChecked
);

public sealed record ShoppingListWriteValues(
  string ActionKey,
  IReadOnlyList<string> RecipeEntryKeys,
  IReadOnlyDictionary<string, uint> RecipePortionOverrides,
  IReadOnlyList<string> HiddenIngredientKeys,
  IReadOnlyList<ShoppingCustomItemValues> CustomItems,
  IReadOnlyList<string> CheckedIngredientKeys,
  uint? Revision
);

public sealed class ShoppingItemCheckedRequest
{
  public bool? IsChecked { get; init; }
  public uint? Revision { get; init; }
  public string? ItemKey { get; init; }

  public ShoppingItemCheckedValues Validate(string routeItemId)
  {
    if (IsChecked is null)
      throw new AppException(400, "INVALID_SHOPPING_ITEM", "Der Abhakstatus muss angegeben werden.");
    if (Revision is null or 0)
      throw new AppException(400, "INVALID_SHOPPING_ITEM", "Eine gültige Einkaufslisten-Version ist erforderlich.");

    if (ItemKey is not null)
    {
      var key = CookbookValidation.RequireLine(ItemKey, 1, 200, "INVALID_SHOPPING_ITEM", "Ungültiger Artikelschlüssel.");
      if (string.IsNullOrWhiteSpace(routeItemId) || routeItemId.Length > 200 || routeItemId.Any(char.IsControl))
        throw new AppException(400, "INVALID_SHOPPING_ITEM", "Ungültige Artikel-ID.");
      return new ShoppingItemCheckedValues(null, key, IsChecked.Value, Revision.Value);
    }

    if (!ulong.TryParse(routeItemId, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var numericId) || numericId == 0)
      throw new AppException(400, "INVALID_SHOPPING_ITEM", "Ungültige Artikel-ID.");

    return new ShoppingItemCheckedValues(numericId, null, IsChecked.Value, Revision.Value);
  }
}

public sealed record ShoppingItemCheckedValues(
  ulong? ItemId,
  string? ItemKey,
  bool IsChecked,
  uint Revision
);

internal static partial class CookbookValidation
{
  public const int MaxTags = 20;
  public const int MaxIngredients = 150;
  public const int MaxSteps = 50;
  public const int MaxLinesPerStep = 40;
  public const int MaxSegmentsPerLine = 80;
  public const int MaxImageBytes = 2 * 1024 * 1024;
  public const int MaxImageDataUrlLength = 2_900_000;

  public static readonly HashSet<string> RecipeCategories = new(StringComparer.Ordinal)
  {
    "Frühstück",
    "Vorspeise",
    "Hauptgericht",
    "Beilage",
    "Dessert",
    "Snack",
  };

  public static readonly HashSet<string> RecipeDietForms = new(StringComparer.Ordinal)
  {
    "Vegan",
    "Vegetarisch",
    "Mit Fleisch",
    "Mit Fisch",
  };

  private static readonly HashSet<string> AllowedImageMimes = new(StringComparer.Ordinal)
  {
    "image/jpeg",
    "image/png",
    "image/webp",
  };

  [GeneratedRegex(@"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$", RegexOptions.CultureInvariant)]
  private static partial Regex ImageDataUrlRegex();

  [GeneratedRegex(@"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$", RegexOptions.CultureInvariant)]
  private static partial Regex ActionKeyRegex();

  public static void RequireOrganization(ulong organizationId)
  {
    if (organizationId == 0)
      throw new AppException(400, "INVALID_ORGANIZATION", "Eine gültige Organisations-ID ist erforderlich.");
  }

  public static ulong RequireId(string rawId, string code, string message)
  {
    if (string.IsNullOrEmpty(rawId)
      || rawId.StartsWith('0')
      || !ulong.TryParse(rawId, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var id)
      || id == 0)
      throw new AppException(400, code, message);
    return id;
  }

  public static string RequireLine(string? raw, int minLength, int maxLength, string code, string message)
  {
    var value = raw?.Trim() ?? "";
    if (value.Length < minLength || value.Length > maxLength || value.Any(char.IsControl))
      throw new AppException(400, code, message);
    return value;
  }

  public static string OptionalLine(string? raw, int maxLength, string code, string message)
  {
    var value = raw?.Trim() ?? "";
    if (value.Length > maxLength || value.Any(char.IsControl))
      throw new AppException(400, code, message);
    return value;
  }

  public static string RequireText(string? raw, int maxLength, string code, string message)
  {
    var value = raw ?? "";
    if (value.Length > maxLength || value.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
      throw new AppException(400, code, message);
    return value;
  }

  public static string RequireAllowed(string? raw, HashSet<string> allowed, string code, string message)
  {
    var value = raw?.Trim() ?? "";
    if (!allowed.Contains(value))
      throw new AppException(400, code, message);
    return value;
  }

  public static string ValidateActionKey(string? raw)
  {
    var value = raw?.Trim() ?? "";
    if (!ActionKeyRegex().IsMatch(value))
      throw new AppException(400, "INVALID_SHOPPING_LIST", "Ungültige Aktions-ID für die Einkaufsliste.");
    return value;
  }

  public static List<string> ValidateKeyList(
    List<string?>? rawList,
    int maxItems,
    int maxLength,
    string code,
    string message
  )
  {
    var result = new List<string>();
    var seen = new HashSet<string>(StringComparer.Ordinal);
    if (rawList is null) return result;
    if (rawList.Count > maxItems)
      throw new AppException(400, code, message);
    foreach (var raw in rawList)
    {
      var key = RequireLine(raw, 1, maxLength, code, message);
      if (seen.Add(key))
        result.Add(key);
    }
    return result;
  }

  public static string? ValidateImageDataUrl(string? raw)
  {
    if (raw is null) return null;
    var trimmed = raw.Trim();
    if (trimmed.Length == 0) return null;
    if (trimmed.Length > MaxImageDataUrlLength)
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Das Rezeptbild ist zu groß (maximal 2 MB).");

    var match = ImageDataUrlRegex().Match(trimmed);
    if (!match.Success)
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Es sind nur JPEG-, PNG- oder WebP-Bilder erlaubt.");

    var mime = match.Groups[1].Value;
    var base64 = match.Groups[2].Value;
    if (!AllowedImageMimes.Contains(mime))
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Es sind nur JPEG-, PNG- oder WebP-Bilder erlaubt.");

    byte[] bytes;
    try
    {
      bytes = Convert.FromBase64String(base64);
    }
    catch (FormatException)
    {
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Das Rezeptbild ist beschädigt oder ungültig kodiert.");
    }

    if (bytes.Length == 0 || bytes.Length > MaxImageBytes)
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Das Rezeptbild ist zu groß (maximal 2 MB).");

    if (!MatchesImageMagicBytes(mime, bytes))
      throw new AppException(400, "INVALID_RECIPE_IMAGE", "Der Bildinhalt stimmt nicht mit dem angegebenen Dateiformat überein.");

    return trimmed;
  }

  private static bool MatchesImageMagicBytes(string mime, byte[] bytes) => mime switch
  {
    "image/jpeg" => bytes.Length >= 3
      && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF,
    "image/png" => bytes.Length >= 8
      && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
      && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A,
    "image/webp" => bytes.Length >= 12
      && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
      && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P',
    _ => false,
  };

  public static List<RecipeIngredientDto> ValidateIngredients(List<RecipeIngredientRequest?>? rawIngredients)
  {
    var result = new List<RecipeIngredientDto>();
    if (rawIngredients is null) return result;
    if (rawIngredients.Count > MaxIngredients)
      throw new AppException(400, "INVALID_RECIPE", $"Es sind maximal {MaxIngredients} Zutaten erlaubt.");

    foreach (var raw in rawIngredients)
    {
      if (raw is null)
        throw new AppException(400, "INVALID_RECIPE", "Ungültige Zutat.");
      var name = RequireLine(raw.Name, 1, 150, "INVALID_RECIPE", "Der Zutatenname muss zwischen 1 und 150 Zeichen lang sein.");
      var amount = OptionalLine(raw.Amount, 60, "INVALID_RECIPE", "Die Zutatenmenge darf maximal 60 Zeichen lang sein.");
      var category = OptionalLine(raw.Category, 80, "INVALID_RECIPE", "Die Zutatenkategorie darf maximal 80 Zeichen lang sein.");
      var type = OptionalLine(raw.Type, 40, "INVALID_RECIPE", "Der Zutatentyp darf maximal 40 Zeichen lang sein.");
      result.Add(new RecipeIngredientDto(
        name,
        amount,
        string.IsNullOrEmpty(category) ? "Sonstiges" : category,
        string.IsNullOrEmpty(type) ? null : type
      ));
    }
    return result;
  }

  public static List<RecipeStepDto> ValidateSteps(List<RecipeStepRequest?>? rawSteps)
  {
    var result = new List<RecipeStepDto>();
    if (rawSteps is null) return result;
    if (rawSteps.Count > MaxSteps)
      throw new AppException(400, "INVALID_RECIPE", $"Es sind maximal {MaxSteps} Zubereitungsschritte erlaubt.");

    foreach (var raw in rawSteps)
    {
      if (raw is null)
        throw new AppException(400, "INVALID_RECIPE", "Ungültiger Zubereitungsschritt.");
      var title = RequireLine(raw.Title, 1, 150, "INVALID_RECIPE", "Der Schritttitel muss zwischen 1 und 150 Zeichen lang sein.");
      if (raw.Lines is null || raw.Lines.Count > MaxLinesPerStep)
        throw new AppException(400, "INVALID_RECIPE", $"Jeder Schritt darf maximal {MaxLinesPerStep} Absätze haben.");

      var lines = new List<IReadOnlyList<RecipeStepSegmentDto>>();
      uint countedChips = 0;
      foreach (var rawLine in raw.Lines)
      {
        if (rawLine is null || rawLine.Count > MaxSegmentsPerLine)
          throw new AppException(400, "INVALID_RECIPE", "Ungültiger Absatz in den Zubereitungsschritten.");
        var segments = new List<RecipeStepSegmentDto>();
        foreach (var seg in rawLine)
        {
          if (seg is null)
            throw new AppException(400, "INVALID_RECIPE", "Ungültiges Textsegment im Zubereitungsschritt.");
          var hasText = !string.IsNullOrEmpty(seg.Text);
          var hasChip = !string.IsNullOrEmpty(seg.Chip);
          if (hasText == hasChip)
            throw new AppException(400, "INVALID_RECIPE", "Jedes Segment muss entweder Text oder eine Zutat enthalten.");
          if (hasChip)
          {
            var chip = RequireLine(seg.Chip, 1, 200, "INVALID_RECIPE", "Ungültiger Zutatenverweis im Zubereitungsschritt.");
            segments.Add(new RecipeStepSegmentDto(null, chip));
            countedChips++;
          }
          else
          {
            var text = RequireText(seg.Text, 2000, "INVALID_RECIPE", "Der Textabschnitt im Zubereitungsschritt ist zu lang.");
            segments.Add(new RecipeStepSegmentDto(text, null));
          }
        }
        if (segments.Count > 0)
          lines.Add(segments);
      }

      result.Add(new RecipeStepDto(title, countedChips, lines));
    }

    return result;
  }
}
