using AngleSharp.Dom;
using Ganss.Xss;

namespace Backend.Services;

// Planer-Notizen dürfen nur die Formatierungen des Editors enthalten.
// Die Liste muss zu app/lib/notesHtml.ts passen.
public static class NotesHtmlSanitizer
{
  private static readonly string[] Tags =
    ["a", "b", "strong", "i", "em", "u", "br", "p", "div", "ul", "ol", "li"];

  // Bei diesen Elementen wird auch der Inhalt verworfen, sonst bleibt der Text erhalten.
  private static readonly HashSet<string> DropWithContent = new(StringComparer.OrdinalIgnoreCase)
  {
    "script", "style", "iframe", "object", "embed", "template", "noscript",
    "svg", "math", "title", "textarea", "select", "xmp", "noembed", "noframes",
  };

  private static readonly HtmlSanitizer Sanitizer = Create();

  public static string? Sanitize(string? html)
  {
    if (string.IsNullOrWhiteSpace(html)) return null;
    var clean = Sanitizer.Sanitize(html);
    return string.IsNullOrWhiteSpace(clean) ? null : clean;
  }

  private static HtmlSanitizer Create()
  {
    var sanitizer = new HtmlSanitizer(new HtmlSanitizerOptions
    {
      AllowedTags = new HashSet<string>(Tags, StringComparer.OrdinalIgnoreCase),
      AllowedAttributes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "href" },
      AllowedSchemes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "http", "https" },
      UriAttributes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "href" },
      AllowedCssProperties = new HashSet<string>(),
      AllowedAtRules = new HashSet<AngleSharp.Css.Dom.CssRuleType>(),
    })
    {
      KeepChildNodes = true,
      AllowDataAttributes = false,
    };

    sanitizer.RemovingTag += (_, args) =>
    {
      if (DropWithContent.Contains(args.Tag.LocalName)) args.Tag.TextContent = "";
    };

    sanitizer.PostProcessNode += (_, args) =>
    {
      if (args.Node is not IElement { LocalName: "a" } link) return;

      // Nur absolute Web-Links, keine relativen Ziele innerhalb der App.
      var href = link.GetAttribute("href");
      if (!Uri.TryCreate(href, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
      {
        link.RemoveAttribute("href");
        return;
      }
      link.SetAttribute("target", "_blank");
      link.SetAttribute("rel", "noopener noreferrer");
    };

    return sanitizer;
  }
}
