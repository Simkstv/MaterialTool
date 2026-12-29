using System.Text.Json;
using Backend.DTOs.Material;
using Backend.Models;

// Standalone regression test: uses the exact response options and model from the API.
var root = new Material { Id = 1, OrganizationId = 1, Revision = 7, IsContainer = true };
var node = root;
for (uint depth = 2; depth <= 24; depth++)
{
  var child = new Material { Id = depth, OrganizationId = 1, Revision = depth, ParentId = node.Id, IsContainer = depth < 24 };
  node.Children.Add(child);
  node = child;
}
var json = JsonSerializer.Serialize(new[] { root }, MaterialInventoryJson.Options);
using var doc = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 64 });
var value = doc.RootElement[0];
if (value.GetProperty("revision").GetUInt32() != 7) throw new Exception("Root revision missing");
for (uint depth = 2; depth <= 24; depth++)
{
  value = value.GetProperty("children")[0];
  if (value.GetProperty("id").GetUInt32() != depth || value.GetProperty("revision").GetUInt32() != depth)
    throw new Exception("Nested material or revision missing");
}
if (value.GetProperty("children").GetArrayLength() != 0) throw new Exception("Unexpected children");
Console.WriteLine("PASS: 24-level inventory response serialized successfully.");
