# Cookies und Browser-Speicher – VatiPlani

**Stand:** 30.12.2026  
**Prüfgrundlage:** statische Stichprobenprüfung des Quellcodes auf `main`; kein Laufzeit-Audit der Produktionsumgebung.  
**Zweck:** internes Verzeichnis der identifizierten Speichertechnologien als Grundlage für die Datenschutzerklärung und die Einwilligungsprüfung.

## 1. HTTP-Cookies

| Name | Anbieter | Zweck / Inhalt | Laufzeit | Kategorie | Einwilligung nach § 25 TDDDG (vorläufig) |
| --- | --- | --- | --- | --- | --- |
| `vatiplani.session` | VatiPlani (First Party) | Geschütztes ASP.NET-Core-Authentifizierungsticket zur Identifikation und Aufrechterhaltung der angemeldeten Sitzung | Sitzungscookie; Ticket 8 Stunden gültig, keine gleitende Verlängerung | Technisch notwendig – Authentifizierung | Regelmäßig nicht erforderlich, soweit für die gewünschte Anmeldung notwendig (§ 25 Abs. 2 Nr. 2) |
| `vatiplani.2fa_pending` | VatiPlani (First Party) | Geschützter, zeitlich begrenzter Zwischenschritt zwischen Passwortprüfung und TOTP-/Wiederherstellungscode-Prüfung; Nutzer-ID und Session-Stamp | Max-Age 300 Sekunden; vorzeitige Löschung bei erfolgreicher Verifikation bzw. bestimmten Abbruch-/Fehlerfällen | Technisch notwendig – Sicherheit / Authentifizierung | Regelmäßig nicht erforderlich, soweit 2FA zur gewünschten Anmeldung erforderlich ist |
| `sidebar_state` | VatiPlani (First Party) | Boolean für aufgeklappte/eingeklappte Desktop-Seitenleiste | Max-Age 604800 Sekunden (7 Tage), bei erneutem Setzen erneuert | Funktional – Oberflächenpräferenz | Ausnahme nur bei nachweislich ausdrücklich gewünschter Speicherung dieser Einstellung und erforderlichem Umfang; andernfalls Einwilligung oder Verzicht auf Persistenz |

### 1.1 Technische Attribute

| Cookie | Path | Domain | HttpOnly | Secure | SameSite |
| --- | --- | --- | --- | --- | --- |
| `vatiplani.session` | `/` | Nicht explizit gesetzt (Host-only erwartet) | Ja | Produktion: Always; Entwicklung: SameAsRequest | Lax |
| `vatiplani.2fa_pending` | `/api/auth/2fa` | Nicht explizit gesetzt (Host-only erwartet) | Ja | Produktion: ja; Entwicklung: abhängig von HTTPS | Lax |
| `sidebar_state` | `/` | Nicht explizit gesetzt (Host-only erwartet) | Nein | Nicht explizit gesetzt | Nicht explizit gesetzt; Browser-Standard beachten |

Die Attribute stammen aus dem Anwendungscode, nicht aus gemessenen HTTP-Headern. Eventuelle Änderungen durch Nginx oder andere Infrastruktur sowie vom Framework erzeugte Cookie-Teilstücke (z. B. Chunking bei großen Authentifizierungstickets) sind im Browser zu prüfen.

### 1.2 Implementierung und Lebenszyklus

- `vatiplani.session`: [`backend/Program.cs`](../backend/Program.cs) konfiguriert Name, Attribute und Ticket-Laufzeit. [`backend/Controllers/AuthController.cs`](../backend/Controllers/AuthController.cs) verwendet `IsPersistent = false` und meldet Nutzer ab; auch der 2FA-Controller verwendet eine nicht persistente Sitzung. Ein abgelaufenes Ticket ist nicht mehr gültig, selbst wenn der Browser das Cookie noch hält. Kein Passwort im Klartext als Cookie-Inhalt.
- `vatiplani.2fa_pending`: [`backend/services/TotpService.cs`](../backend/services/TotpService.cs), Klasse `TwoFactorPendingCookie`, setzt `MaxAge`, `IsEssential`, schützt den Payload mit ASP.NET Data Protection und prüft dessen Ablauf. [`backend/Controllers/TwoFactorController.cs`](../backend/Controllers/TwoFactorController.cs) verarbeitet und löscht das Cookie. Die Funktion ist in [`backend/appsettings.json`](../backend/appsettings.json) standardmäßig deaktiviert (`Auth:EnableTwoFactor = false`); tatsächliche Produktionskonfiguration nicht verifiziert. Das Cookie wird nur im entsprechenden Anmeldepfad ausgestellt.
- `sidebar_state`: [`app/components/ui/sidebar/utils.ts`](../app/components/ui/sidebar/utils.ts) definiert Namen und Laufzeit; [`SidebarProvider.vue`](../app/components/ui/sidebar/SidebarProvider.vue) schreibt via `document.cookie`, [`app/layouts/default.vue`](../app/layouts/default.vue) nutzt `useCookie` mit Default `true`. Die Einstellung ist kein Authentifizierungsmerkmal. Da der Default bereits beim Initialisieren persistiert werden kann, ist die Ausnahme von der Einwilligungspflicht nicht pauschal anzunehmen.

## 2. Local Storage (keine HTTP-Cookies)

Local Storage wird nicht automatisch als Cookie-Header mitgeschickt. § 25 TDDDG erfasst jedoch auch diesen Zugriff auf das Endgerät. Die folgenden Schlüssel sind identifiziert; soweit nicht anders angegeben, wurde keine feste technische Ablaufzeit gefunden. Daten verbleiben grundsätzlich bis zum Löschen/Überschreiben oder browserseitiger Bereinigung.

| Schlüssel | Zweck / Daten | Kategorie | Vorläufige Einwilligungsbewertung |
| --- | --- | --- | --- |
| `vueuse-color-scheme` | Helles/dunkles/systemabhängiges Farbschema (`light`, `dark`, `auto`); VueUse-Standardschlüssel | Funktional | Explizit gewünschte und erforderliche Präferenzspeicherung prüfen; automatische Initialisierung separat bewerten |
| `actions-view-mode` | Aktionsübersicht als Karten oder Agenda (`cards`, `agenda`) | Funktional | Wie bei anderen ausdrücklich gewählten UI-Präferenzen; andernfalls Einwilligung oder keine Persistenz |
| `vatiplani:feature:v2:` + JSON-Scope mit `recent-actions` | Metadaten zuletzt verwendeter Aktionen und Öffnungszeitpunkt; bis 5 Einträge | Funktional / Personalisierung | Automatische Persistenz nicht als notwendig voraussetzen; Einwilligung oder dokumentierte Ausnahme prüfen |
| `vatiplani:feature:v2:` + JSON-Scope mit `favorite-actions` | Explizit markierte Favoriten einschließlich Aktionsmetadaten | Funktional | Ausnahme für ausdrücklich gewünschte Favoritenfunktion möglich, sofern lokale Speicherung hierfür unbedingt erforderlich und angemessen ist |
| `vatiplani:feature:v2:` + JSON-Scope mit `action-visits` | Besuchszeitpunkte für lokale Sortierung nach Häufigkeit und Aktualität; bis 20 Aktionen, je bis 30 Zeitpunkte | Funktional / verhaltensbasierte Personalisierung | Besonders prüfen; nicht ohne Weiteres notwendig. Einwilligung oder Verzicht auf automatische Besuchshistorie, sofern Ausnahme nicht nachgewiesen |
| `materialtool:action-stickers` | Sticker-Daten für Demo-Aktionskarten | Funktional – nur Frontend-Only-Modus | Nicht für produktiven Live-Betrieb vorgesehen; bei Nutzung des Demo-Modus gesondert bewerten |
| `materialtool:action-appearances` | Farbe und Symbol für Demo-Aktionskarten | Funktional – nur Frontend-Only-Modus | Wie Demo-Sticker |

Quellstellen:

- Farbschema: [`app/app.vue`](../app/app.vue), [`app/components/user/UserSettingsPanel.vue`](../app/components/user/UserSettingsPanel.vue); [VueUse-Dokumentation](https://vueuse.org/core/usecolormode/) zum Standardschlüssel und zur Persistenz.
- Ansichtsmodus: [`app/pages/actions/index.vue`](../app/pages/actions/index.vue).
- Favoriten, Verlauf und Besuchszeitpunkte: [`app/composables/useRecentActions.ts`](../app/composables/useRecentActions.ts), [`app/composables/useScopedFeatureState.ts`](../app/composables/useScopedFeatureState.ts), [`app/lib/featureScope.ts`](../app/lib/featureScope.ts). Schlüsselstruktur: `vatiplani:feature:v2:` + `JSON.stringify([userId, organizationId, actionId ?? null, feature])`. Scope ist eine logische Trennung, keine Verschlüsselung oder Browser-Sicherheitsgrenze. Variablennamen mit `Cookie` ändern nichts an der tatsächlichen Local-Storage-Technologie.
- Demo-Daten: [`app/composables/useActionStickers.ts`](../app/composables/useActionStickers.ts); in Live-Modus werden Kartengestaltungen über die API gespeichert. Frontend-Only wird in [`nuxt.config.ts`](../nuxt.config.ts) auf Entwicklung beschränkt.

## 3. Analyse, Marketing und Drittanbieter

In den geprüften Quellstellen wurden keine ausdrücklich eingebundenen Marketing-Cookies, externen Analytics-SDKs oder Consent-Management-Cookies identifiziert. Die lokale Besuchshistorie in Abschnitt 2 ist dennoch als verhaltensbasierte Personalisierung separat zu bewerten. `nuxt-security` ist konfiguriert, dessen CSRF-Option ist deaktiviert; daraus allein lässt sich kein weiterer Cookie ableiten. Schriften werden laut Nuxt-Konfiguration lokal bereitgestellt. Aussagen über externe Requests, Infrastruktur-Cookies, Transitivabhängigkeiten und alle Laufzeitpfade benötigen eine Browser-/Netzwerkprüfung. Ein Cookie-Inventar ersetzt keine vollständige Prüfung externer Datenübermittlungen.

## 4. Rechtliche Einordnung (Deutschland)

- [§ 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html): Einwilligung für Speicherung/Auslesen auf dem Endgerät als Grundsatz; Ausnahme insbesondere bei unbedingter Erforderlichkeit für einen ausdrücklich gewünschten digitalen Dienst.
- Die Kategorie „funktional“ ist nicht automatisch gleichbedeutend mit „einwilligungsfrei“. Einwilligungspflicht und Erforderlichkeit müssen je Zweck, Zeitpunkt, Umfang und Laufzeit begründet werden.
- Bei personenbezogenen Daten ist zusätzlich die Rechtsgrundlage nach Art. 6 DSGVO zu bestimmen; die Transparenzpflichten nach Art. 13 DSGVO sind unabhängig von der TDDDG-Ausnahme zu berücksichtigen. Keine pauschale Festlegung der DSGVO-Rechtsgrundlage ohne Betreiber- und Vertragskontext.
- Ein Cookie-Banner ist nicht allein aufgrund notwendiger Cookies erforderlich. Solange die optionalen Browser-Speicherungen nicht abschließend bewertet sind, ist eine definitive Aussage zur Bannerpflicht nicht möglich.

Dies ist eine technische Bestandsaufnahme mit vorläufiger rechtlicher Klassifikation, keine verbindliche Rechtsberatung.

## 5. Offene Prüfpunkte / Empfehlungen

- [ ] Produktions-Browser mit frischem Profil prüfen: vor Login, nach Login, nach 2FA (falls aktiv), nach Logout, nach Sidebar-/Theme-/Ansichtswechsel und nach Favoriten-/Aktionsbesuch. Cookie-Namen, Domain, Path, Ablauf, Secure, SameSite, HttpOnly, Local Storage und externe Requests ohne Tokenwerte protokollieren.
- [ ] Produktions-Feature-Flags und Nginx-Konfiguration auf zusätzliche oder geänderte Cookies prüfen.
- [ ] Erforderlichkeit von Sidebar-, Theme- und Ansichtspräferenzen sowie Favoriten und Besuchshistorie dokumentieren. Optionale Persistenz erforderlichenfalls erst nach Einwilligung aktivieren; Ablehnung und Widerruf respektieren.
- [ ] `sidebar_state`: explizites `SameSite=Lax` und `Secure` im HTTPS-Betrieb in beiden Schreibpfaden prüfen; bei Bedarf automatisches Default-Schreiben vermeiden. HttpOnly ist wegen clientseitiger Verwendung nicht sinnvoll.
- [ ] Löschkonzept für Local Storage, insbesondere Besuchshistorie und gemeinsam genutzte Geräte, festlegen. Logout allein ist kein Nachweis der Löschung.
- [ ] Platzhalter im Abschnitt 6 der Datenschutzerklärung [`app/pages/rechtliches/datenschutz.vue`](../app/pages/rechtliches/datenschutz.vue) nach Abschluss der Prüfung ersetzen.
- [ ] Inventar bei neuen Cookies, SDKs oder Speichermechanismen aktualisieren.

## 6. Prüfgrenzen

Die Quellcodeprüfung erfasste insbesondere Authentifizierung, Nuxt-Konfiguration, Sidebar, Nutzerpräferenzen, Aktionsnavigation, zentrale Speicher-Composables und ausgewählte Feature-Ansichten. Sie war kein vollständiger automatisierter Scan sämtlicher Dateien oder Abhängigkeiten. Keine produktiven Cookie-Werte gelesen, keine Browsermessung durchgeführt, keine Konfiguration, Datenbank oder Anwendung verändert.
