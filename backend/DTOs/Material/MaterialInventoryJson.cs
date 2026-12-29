using System.Text.Json;

namespace Backend.DTOs.Material;

internal static class MaterialInventoryJson
{
  // MVC's default depth is too small for 24 nested material objects plus arrays.
  // Scope the larger limit to the inventory response, not request deserialization.
  internal static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
  {
    MaxDepth = 64
  };
}
