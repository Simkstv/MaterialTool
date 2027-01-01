// Ausführen: dotnet run --project tests/SecuritySmoke
using System.Net;
using System.Security.Claims;
using Backend.Services;

var failed = 0;
void Equal<T>(T expected, T actual, string name)
{
  if (EqualityComparer<T>.Default.Equals(expected, actual)) return;
  failed++;
  Console.Error.WriteLine($"FEHLER {name}\n  erwartet: {expected}\n  erhalten: {actual}");
}

void Notes(string? input, string? expected) =>
  Equal(expected, NotesHtmlSanitizer.Sanitize(input), $"Notiz {input}");

const string rel = "target=\"_blank\" rel=\"noopener noreferrer\"";

// Formatierungen des Editors bleiben erhalten.
Notes(null, null);
Notes("  ", null);
Notes("Zelte & Seile", "Zelte &amp; Seile");
Notes("<div>a<br></div><ul><li><b>b</b></li></ul><ol><li><i>c</i> <u>d</u></li></ol>",
  "<div>a<br></div><ul><li><b>b</b></li></ul><ol><li><i>c</i> <u>d</u></li></ol>");
Notes("<a href=\"https://example.org/a?b=1\">x</a>", $"<a href=\"https://example.org/a?b=1\" {rel}>x</a>");

// Alles andere wird entfernt, normaler Text bleibt.
Notes("<p style=\"position:fixed\" class=\"x\" id=\"y\" data-a=\"1\" onclick=\"z()\">a</p>", "<p>a</p>");
Notes("<span>a</span><h1>b</h1><img src=\"https://example.org/x.png\">", "ab");
Notes("<form action=\"https://example.org\"><input name=\"p\"><button>ok</button></form>", "ok");
Notes("a<script>x()</script><style>*{color:red}</style><svg><script>x()</script></svg>", "a");
Notes("a<iframe src=\"https://example.org\">x</iframe><template><b>t</b></template>", "a");
foreach (var href in new[] { "javascript:x()", "java\tscript:x()", "data:text/html,x", "//example.org", "/user", "file:///etc" })
  Notes($"<a href=\"{href}\">x</a>", "<a>x</a>");

foreach (var html in new[] { "<b>a<div>b</b>c</div>", "<a href=\"https://example.org\"><a href=\"/x\">y</a></a>", "&lt;script&gt;x&lt;/script&gt;" })
{
  var once = NotesHtmlSanitizer.Sanitize(html);
  Equal(once, NotesHtmlSanitizer.Sanitize(once), $"stabil {html}");
}

// Fünf Fehlversuche sperren nur diesen Client.
using (var limiter = new LoginAttemptLimiter())
{
  for (var i = 0; i < 20; i++) Equal(true, limiter.IsLoginAllowed(1, "a"), "Erfolge zählen nicht");
  for (var i = 0; i < 5; i++) limiter.RecordLoginFailure(1, "a");
  Equal(false, limiter.IsLoginAllowed(1, "a"), "Client gesperrt");
  Equal(true, limiter.IsLoginAllowed(1, "b"), "anderer Client frei");
  Equal(true, limiter.IsLoginAllowed(2, "a"), "anderes Konto frei");
  Equal(true, limiter.TryAcquire(1), "Passwortprüfung im Konto unabhängig");

  for (var i = 0; i < 45; i++) limiter.RecordLoginFailure(1, $"c{i}");
  Equal(false, limiter.IsLoginAllowed(1, "b"), "weite Kontogrenze");
}

Equal("unknown", ClientAddress.Key(null), "keine IP");
Equal("unknown", ClientAddress.Key(IPAddress.Parse("::ffff:127.0.0.1")), "Loopback");
Equal("192.0.2.1", ClientAddress.Key(IPAddress.Parse("::ffff:192.0.2.1")), "IPv4 in IPv6");
Equal(ClientAddress.Key(IPAddress.Parse("2001:db8::1")), ClientAddress.Key(IPAddress.Parse("2001:db8::ffff:2")), "gleiches /64");

// Die Passwortbestätigung läuft nach 30 Minuten ab und ersetzt die vorherige.
var confirmedAt = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);
var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "7")], "Cookies"));
Equal(0, PasswordConfirmation.RemainingSeconds(principal, confirmedAt), "nicht bestätigt");
principal = PasswordConfirmation.Confirm(PasswordConfirmation.Confirm(principal, confirmedAt.AddHours(-1)), confirmedAt);
Equal(1800, PasswordConfirmation.RemainingSeconds(principal, confirmedAt), "frisch bestätigt");
Equal(1, PasswordConfirmation.RemainingSeconds(principal, confirmedAt.AddSeconds(1799)), "kurz vor Ablauf");
Equal(0, PasswordConfirmation.RemainingSeconds(principal, confirmedAt.AddSeconds(1800)), "abgelaufen");
Equal(2, principal.Claims.Count(), "Kennung bleibt, alte Bestätigung entfällt");

// Public branding accepts only bounded passive SVGs.
const string svgStart = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\">";
const string svgEnd = "</svg>";
Equal<string?>(null, PlatformSvg.Validate(null), "reset branding");
Equal(true, PlatformSvg.Validate(svgStart + "<path d=\"M0 0L64 64\" stroke=\"#272962\"/>" + svgEnd) is not null, "passive SVG");
Equal(true, PlatformSvg.Validate(svgStart + "<defs><linearGradient id=\"g\"><stop offset=\"0\" stop-color=\"#fff\"/></linearGradient></defs><rect width=\"64\" height=\"64\" fill=\"url(#g)\"/>" + svgEnd) is not null, "local gradient");
foreach (var payload in new[] {
  "<script>alert(1)</script>",
  "<path onload=\"alert(1)\"/>",
  "<foreignObject/>",
  "<image href=\"https://example.org/a.png\"/>",
  "<rect fill=\"url(https://example.org/a.svg)\"/>",
  "<rect style=\"fill:red\"/>",
  "<use href=\"#x\"/>",
  "<animate attributeName=\"fill\"/>",
})
{
  try
  {
    PlatformSvg.Validate(svgStart + payload + svgEnd);
    Equal(true, false, "reject SVG " + payload);
  }
  catch (Backend.Exceptions.AppException e)
  {
    Equal("INVALID_PLATFORM_SVG", e.ErrorCode, "reject SVG");
  }
}
foreach (var invalid in new[] {
  "<!DOCTYPE svg [<!ENTITY x SYSTEM \"file:///etc/passwd\">]>" + svgStart + "&x;" + svgEnd,
  "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 -1 64\"/>",
  svgStart + new string(' ', 129 * 1024) + svgEnd
})
{
  try { PlatformSvg.Validate(invalid); Equal(true, false, "reject invalid SVG"); }
  catch (Backend.Exceptions.AppException e) { Equal(400, e.StatusCode, "reject invalid SVG"); }
}

Console.WriteLine(failed == 0 ? "Alle Prüfungen bestanden." : $"{failed} Prüfungen fehlgeschlagen.");
return failed == 0 ? 0 : 1;
