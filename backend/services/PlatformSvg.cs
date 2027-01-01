using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using Backend.Exceptions;

namespace Backend.Services;

// Restrictive passive vector subset; no scripts, CSS, external resources or entities.
internal static class PlatformSvg
{
  private const int MaxBytes = 128 * 1024;
  private static readonly XNamespace Svg = "http://www.w3.org/2000/svg";
  private static readonly HashSet<string> Elements = new(StringComparer.Ordinal)
  {
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "defs", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "title", "desc"
  };
  private static readonly HashSet<string> Attributes = new(StringComparer.Ordinal)
  {
    "id", "viewBox", "width", "height", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy",
    "r", "rx", "ry", "fx", "fy", "fr", "d", "points", "fill", "fill-rule", "fill-opacity",
    "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin",
    "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity", "transform",
    "gradientTransform", "gradientUnits", "spreadMethod", "offset", "stop-color", "stop-opacity",
    "clip-path", "clip-rule", "clipPathUnits", "mask", "maskUnits", "maskContentUnits",
    "preserveAspectRatio", "vector-effect", "role", "aria-labelledby", "aria-label", "version"
  };
  private static readonly Regex LocalReference = new(@"\Aurl\(#[A-Za-z_][A-Za-z0-9_.:-]*\)\z", RegexOptions.CultureInvariant);
  private static readonly Regex PassiveValue = new(@"\A[A-Za-z0-9\s#.,+%_():;/-]*\z", RegexOptions.CultureInvariant);
  private static readonly Regex ViewBoxNumber = new(@"\A[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\z", RegexOptions.CultureInvariant);

  public static string? Validate(string? input)
  {
    if (input is null) return null;
    if (string.IsNullOrWhiteSpace(input) || Encoding.UTF8.GetByteCount(input) > MaxBytes) throw Invalid();
    try
    {
      using var reader = XmlReader.Create(new StringReader(input), new XmlReaderSettings
      {
        DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaxBytes,
        IgnoreComments = true, IgnoreProcessingInstructions = true
      });
      var doc = XDocument.Load(reader);
      var root = doc.Root;
      if (root is null || root.Name != Svg + "svg" || root.Attribute("viewBox") is not { } box) throw Invalid();
      var parts = Regex.Split(box.Value.Trim(), @"[\s,]+");
      if (parts.Length != 4 || parts.Any(p => !ViewBoxNumber.IsMatch(p))) throw Invalid();
      var dimensions = parts.Select(p => double.TryParse(p, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : double.NaN).ToArray();
      if (dimensions.Any(n => !double.IsFinite(n) || Math.Abs(n) > 1000000) || dimensions[2] <= 0 || dimensions[3] <= 0) throw Invalid();
      var count = 0;
      foreach (var node in root.DescendantsAndSelf())
      {
        if (++count > 2048 || node.Ancestors().Take(33).Count() > 32 || node.Name.Namespace != Svg
            || !Elements.Contains(node.Name.LocalName)) throw Invalid();
        foreach (var attr in node.Attributes())
        {
          if (attr.IsNamespaceDeclaration)
          {
            if (attr.Value != Svg.NamespaceName) throw Invalid();
            continue;
          }
          if (attr.Name.Namespace != XNamespace.None || !Attributes.Contains(attr.Name.LocalName)) throw Invalid();
          var value = attr.Value.Trim();
          if (!PassiveValue.IsMatch(value)) throw Invalid();
          if (value.Contains("url", StringComparison.OrdinalIgnoreCase) && !LocalReference.IsMatch(value)) throw Invalid();
        }
        if (node.Name.LocalName is not ("title" or "desc") && node.Nodes().OfType<XText>().Any(t => !string.IsNullOrWhiteSpace(t.Value))) throw Invalid();
      }
      var clean = root.ToString(SaveOptions.DisableFormatting);
      if (Encoding.UTF8.GetByteCount(clean) > MaxBytes) throw Invalid();
      return clean;
    }
    catch (XmlException) { throw Invalid(); }
  }

  private static AppException Invalid() => new(400, "INVALID_PLATFORM_SVG",
    "Die SVG-Datei ist ungültig oder enthält nicht unterstützte Elemente. Bitte exportiere sie als reine Vektorgrafik mit viewBox.");
}
