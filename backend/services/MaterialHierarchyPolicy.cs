using Backend.Exceptions;

namespace Backend.Services;

internal readonly record struct MaterialHierarchyNode(uint? ParentId, bool IsContainer);

internal static class MaterialHierarchyPolicy
{
  // JSON encodes each level as an object plus its children array. Keep a safe
  // margin below the serializer depth limit, including when moving a subtree.
  internal const int MaxDepth = 24;

  internal static void Validate(IReadOnlyDictionary<uint, MaterialHierarchyNode> nodes,
    uint? targetId, uint? parentId, bool isContainer)
  {
    var ancestors = new HashSet<uint>();
    if (targetId.HasValue) ancestors.Add(targetId.Value);
    var depth = 1;
    for (var parent = parentId; parent.HasValue;)
    {
      if (!ancestors.Add(parent.Value) || !nodes.TryGetValue(parent.Value, out var node) || !node.IsContainer)
        throw new AppException(409, "INVALID_MATERIAL_PARENT",
          "Die Zuordnung ist ungültig. Wähle einen aktiven Container derselben Organisation außerhalb des eigenen Inhalts.");
      if (++depth > MaxDepth) throw TooDeep();
      parent = node.ParentId;
    }

    if (!targetId.HasValue) return;
    var children = nodes.Where(entry => entry.Value.ParentId.HasValue)
      .ToLookup(entry => entry.Value.ParentId.GetValueOrDefault(), entry => entry.Key);
    if (!isContainer && children[targetId.Value].Any())
      throw new AppException(409, "MATERIAL_HAS_CHILDREN", "Der Container enthält noch aktive Materialien.");

    var seen = new HashSet<uint>();
    var pending = new Stack<(uint Id, int Depth)>();
    pending.Push((targetId.Value, depth));
    while (pending.TryPop(out var entry))
    {
      if (!seen.Add(entry.Id))
        throw new AppException(409, "INVALID_MATERIAL_PARENT", "Die Materialhierarchie enthält eine zyklische Zuordnung.");
      if (entry.Depth > MaxDepth) throw TooDeep();
      foreach (var child in children[entry.Id]) pending.Push((child, entry.Depth + 1));
    }
  }

  private static AppException TooDeep() => new(409, "MATERIAL_HIERARCHY_DEPTH",
    "Die Materialhierarchie darf höchstens 24 Ebenen umfassen.");
}
