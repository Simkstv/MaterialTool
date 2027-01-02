# Designsprache — MaterialTool (VatiPlani)

Diese Dokumentation fasst die **aktuelle visuelle und funktionale Stilrichtung** der App zusammen, damit alle Agents neue Views und Komponenten konsistent umsetzen können.

> **Analyse-Basis:** Alle aktuellen Layouts, Seiten und Feature-Komponenten **außer** Account-Bereich (`app/pages/user/`, `app/components/user/`) und Stammdaten (`app/pages/stammdata/`, `app/pages/toolverwaltung/StammAdministration/`).

---

## 1. Grundcharakter & Ästhetik

- **Ruhiges, funktionales Arbeits-Tool:** Keine lauten Farbflächen, kein dekorativer Ballast. Inhalt, Struktur und Bedienbarkeit stehen im Vordergrund.
- **Monochrome Basis + App-Akzentfarben:** 90 % der UI sind neutral (`background`, `muted`, `secondary`, `border`, `foreground`). Die **drei Farbfamilien aus dem Planer (Indigo, Mint/Grün, Amber/Pfirsich)** bilden die **App-Farben** und dürfen bewusst auch an anderen Stellen für Akzente, Kategorien oder Highlights aufgegriffen werden — immer dezent und mit klarem Zweck. Status-Farben (z. B. Defekt, Warnung) bleiben für echte Status-Hinweise reserviert.
- **Flach & klar abgegrenzt:** Statt schwerer Schlagschatten trennen dünne `border-border`-Linien und dezente Flächenunterschiede (`bg-background` vs. `bg-muted/50` / `bg-secondary`).
- **Kompakte, dichte Arbeitsflächen:** Auf Desktop auf Effizienz ausgelegt (Tabellenzeilen `h-14`, kompakte Header `h-[42px]`, Toolbar-Controls `h-8`, Standard-Abstände `gap-2` / `gap-3` / `gap-4`).
- **Light & Dark Mode gleichwertig:** Jede Farbe — auch Pastell- und Statusfarben — braucht ein lesbares Dark-Mode-Gegenstück (`dark:bg-.../15` bis `/30` + helle Schrift).

---

## 2. Layout-Architektur (App-Shell)

| Bereich | Muster | Referenz |
| --- | --- | --- |
| **App-Shell** | `SidebarProvider` (`h-svh overflow-hidden`) mit einklappbarer Icon-Sidebar (`collapsible="icon"`) + `SidebarInset` | [default.vue](file:///Users/benni/Documents/MaterialTool/app/layouts/default.vue), [AppSidebar.vue](file:///Users/benni/Documents/MaterialTool/app/components/layout/AppSidebar.vue) |
| **Top-Header** | Schmale Leiste `h-[42px]`, `border-b border-border bg-background px-4 py-1.5` mit `SidebarTrigger`, optionalem `Zurück`-Button (`ghost`, `size="xs"`) und `Breadcrumb` | [AppHeader.vue](file:///Users/benni/Documents/MaterialTool/app/components/layout/AppHeader.vue) |
| **Arbeitsfläche** | `flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4` | [default.vue](file:///Users/benni/Documents/MaterialTool/app/layouts/default.vue) |
| **Seitenkopf** | `PageHeader` mit Titel (`text-2xl font-semibold`), optionalem Icon-Badge, `#actions` rechts, optionalen Nav-Tabs (`variant="nav"`) + `#tab-actions` (Filter/Suche) | [PageHeader.vue](file:///Users/benni/Documents/MaterialTool/app/components/common/PageHeader.vue) |
| **Listen & Tabellen** | Fester Tabellenkopf + scrollbarer Body in `DataTable` (`rounded-lg border bg-background`), Empty-State integriert | [DataTable.vue](file:///Users/benni/Documents/MaterialTool/app/components/common/DataTable.vue) |
| **Detail-Ansicht** | Seitliches `Sheet` (Drawer) mit 2–3 kompakten Übersichtskarten, Metadaten-Grid, Inhalts-Tabelle und Footer (`bg-secondary/50 border-t`) | [MaterialDetailsDrawer.vue](file:///Users/benni/Documents/MaterialTool/app/components/material/MaterialDetailsDrawer.vue) |
| **Dialoge / Modals** | `AppModal` mit Header (`p-4`), `Separator`, scrollbarem Content (`px-4 py-5`) und abgesetztem Footer (`bg-muted/50 border-t p-4`) | [AppModal.vue](file:///Users/benni/Documents/MaterialTool/app/components/common/AppModal.vue) |
| **Auth-Seiten** | Zentrierte `Card` (`rounded-xl shadow-xl`), klare Überschrift + kurze Beschreibung, `FieldGroup` (`gap-5`) | [auth.vue](file:///Users/benni/Documents/MaterialTool/app/layouts/auth.vue), [LoginForm.vue](file:///Users/benni/Documents/MaterialTool/app/components/auth/LoginForm.vue) |

---

## 3. Abstände, Radii, Rahmen & Schatten

### Spacing
- **Innerhalb von Controls / Icon + Text:** `gap-1.5` bis `gap-2`
- **Gruppierte Cards / Header-Aktionen:** `gap-2` bis `gap-3`
- **Zwischen Seitenabschnitten / Layout-Blöcken:** `gap-4`
- **Zwischen größeren Sektionen im Drawer:** `gap-6`
- **Standard-Container-Padding:** `p-4` (kompakte Karten: `p-3`, leere Zustände: `px-6 py-12`)

### Radii (einheitlich über `--radius`-Skala)
- **Basis-System:** `--radius: 0.625rem` (`10px`) in [tailwind.css](file:///Users/benni/Documents/MaterialTool/app/assets/css/tailwind.css)
- **Kleine Icon-Badges:** `rounded-sm` (`6px`)
- **Kleine Controls (Buttons, TabsTrigger):** `rounded-md` (`8px`)
- **Input-Felder, Tabellen-Container, Planer-Blöcke, kompakte Cards, Modal-Buttons:** `rounded-lg` (`10px`)
- **Modals (`AppModal`, `PlanerBlockModal`), Auth-Cards, Sidebar-Logo-Box:** `rounded-xl` (`14px`)
- **Status-Punkte & Zähler-Badges:** `rounded-full`
- **Konzentrische Rundungen (Nested Radii):** Liegt ein gerundetes Element (z. B. Button, Tab-Pill, Badge, Bild) innerhalb einer gerundeten Karte/Toolbar, gilt immer **`äußerer Radius = innerer Radius + Padding`** (damit die Kurven sauber parallel laufen; bei vollen Stadium-Pills `rounded-full` / `9999 px`).

### Rahmen & Elevation
- **In der App:** Ruhige **Tonal-Surface-Karten** (`<Card variant="tonal">`, d. h. `bg-muted/60 border border-border/10 shadow-none`) für Karten auf weißem Hintergrund (`bg-background`), mit nur hauchdünner Outline (analog Figma-Node `951:171683`). Container wie `DataTable` nutzen weiterhin `border border-border`.
- **Überlagernde Flächen:** `shadow-lg` für Modals (`AppModal`), `shadow-xl` nur für freistehende Auth-Cards (`LoginForm`).
- **Fokus von Eingabefeldern (Code & Figma identisch):** Alle Inputs, Textareas, Selects und Suchfelder zeigen im Active-/Fokuszustand dieselbe weiche Kontur: 2 px `ring` mit 40 % Deckkraft, innen auf der Feldkante. Im Code ausschließlich über die Utility `field-focus` (`focus-visible:field-focus` bzw. `focus-within:field-focus`), keine eigenen `ring-*`-/`border-*`-Fokusstile. Fehlerhafte Felder zeigen die Kontur in `destructive`. Buttons, Checkboxen und Switches behalten ihren eigenen Fokusring.
- **Trennlinien:** `Separator` oder `border-b` / `border-t border-border` sparsam einsetzen. In verschachtelten Tabellen (`DataTable`) eingerückte Trennlinien für Baum-Hierarchien.
- **Keine verschachtelten Linien/Rahmen:** Innerhalb bereits umrahmter Container (z. B. Modals, Drawers, Cards) keine weiteren Box-Rahmen mit inneren Trennlinien (`border` + `border-b` + `divide-y`) verschachteln. Gruppen und Listen stattdessen über **Weißraum**, **Einrückung** und ruhige **Tonal-Flächen** (`hover:bg-muted/50`) strukturieren.

---

## 4. Farbsystem & semantische Paletten

### Neutrale UI-Basis (über Tokens aus `tailwind.css`)
- **Hintergrund:** `bg-background`
- **Abgesetzte Header/Footer/Hover-Flächen:** `bg-muted/50`, `bg-secondary`, `bg-secondary/50`
- **Primärtext:** `text-foreground` / `text-card-foreground`
- **Sekundärtext, Labels, Inaktive Navigation:** `text-muted-foreground`
- **Aktive Sidebar-/Nav-Einträge:** `text-foreground` bzw. `text-sidebar-foreground` + `font-medium` (bei Tabs: `bg-secondary`)
- **Primäraktion:** `bg-primary text-primary-foreground`
- **Destructive:** `text-destructive` / `variant="destructive"`

### App-Farben (abgeleitet aus dem Planer)
Die drei Farbfamilien aus [PlanerBlock.vue](file:///Users/benni/Documents/MaterialTool/app/components/aktionen/PlanerBlock.vue) sind die **zentralen App-Farben**. Sie können nicht nur im Planer, sondern auch in anderen Bereichen der App für Kategorien, Icons, Highlights, Callouts oder Badges aufgegriffen werden.

**Kontrastregel:** Weicher Pastell-Hintergrund + dunkle, kontrastreiche Schrift im Light Mode; transparente Tönung (`/15`–`/30`) + helle Schrift im Dark Mode.

| App-Farbe | Token-Prefix (`tailwind.css`) | Light (Bg / Text) | Dark (Bg / Text) | Typischer Einsatz (z. B.) |
| --- | --- | --- | --- | --- |
| **Indigo** *(im Planer: Programm)* | `brand-indigo` (`-hover`, `-foreground`, `-ring`) | `#e6e7ff` / `#272962` | `rgb(91 91 214 / 20%)` / `#c4c8ff` | Programm, Aktivitäten, Workshops, allgemeine Highlights |
| **Mint / Grün** *(im Planer: Essen)* | `brand-mint` (`-hover`, `-foreground`, `-ring`, `-solid`) | `#d6f1df` / `#193b2d` | `rgb(41 163 131 / 20%)` / `#a7f3d0` | Verpflegung/Küche, positive Zustände, Bereichs-Akzent (`bg-brand-mint-solid` im `PageHeader`-Icon) |
| **Amber / Pfirsich** *(im Planer: Neutral)* | `brand-amber` (`-hover`, `-foreground`, `-ring`) | `#ffdfb5` / `#582d1d` | `rgb(249 115 22 / 20%)` / `#fed7aa` | Orga/Anreise, Hinweise, neutrale Kategorisierung |

- **Selektion / Floating:** Dezenter Innenring (`ring-[1.5px] ring-inset`) in derselben Farbfamilie statt hartem Schwarz.

### Status-Farben (Material)
Ergänzend zu den App-Farben nutzt [materialConfig.ts](file:///Users/benni/Documents/MaterialTool/app/components/material/materialConfig.ts) für den Material-Status einen **farbigen Punkt (`size-2 rounded-full`)** + optionalen Pastell-Badge:
- **Im Lager:** Transparente Badge ohne Hintergrund, grüner Punkt (`#29a383`) — *Normalzustand bleibt ruhig!*
- **Außer Haus:** Hellblau (`#0090ff`)
- **In Reparatur / Überprüfen:** Gelb (`#f5d90a` / `#eab308`)
- **Beschädigt:** Orange (`#f97316`)
- **Defekt:** Rot (`#e7000b`)
- **Leer:** Rose (`#e11d48`)
- **Verbraucht:** Neutral (`bg-secondary text-secondary-foreground`, grauer Punkt)

> **Tokens:** Alle App- und Status-Farben (`brand-indigo`, `brand-mint`, `brand-amber`, `status-*`) sowie die Radii (`rounded-sm`, `rounded-md`, `rounded-lg`, `rounded-xl`) sind zentral in [tailwind.css](file:///Users/benni/Documents/MaterialTool/app/assets/css/tailwind.css) für Light und Dark Mode definiert.

---

## 5. Typografie

- **Schriftart:** `Inter` (`font-sans`, konfiguriert in `tailwind.css` und `components.json`)

| Element | Klassen |
| --- | --- |
| **Seitentitel (`PageHeader`)** | `text-2xl font-semibold leading-8 text-foreground` |
| **Modal-Titel (`AppModal`)** | `text-base font-medium leading-6 text-popover-foreground` |
| **Sektions- & Tabellen-Labels** | `text-sm font-medium leading-5 text-muted-foreground` |
| **EmptyState-Titel** | `text-lg font-semibold` |
| **Standard-UI, Tabellenzellen, Tabs** | `text-sm font-medium leading-5` |
| **Betonte Werte in Übersichtskarten** | `text-sm font-bold leading-5` |
| **Metadaten-Labels & Badges** | `text-xs font-medium leading-4 text-muted-foreground` |

---

## 6. Typische UI- & Interaktionsmuster

- **Navigation über Tabs:** Für Hauptansichten einer Seite `TabsList` & `TabsTrigger` mit **`variant="nav"`** (flache Pill-Optik mit `data-[state=active]:bg-secondary`, ohne umrahmten Track).
- **Filter-Toolbar:** Rechts in `#tab-actions` von `PageHeader`: kompaktes `DropdownMenu` mit Status-Punkten + aktiven Filter-Badges im Trigger (`h-8`), daneben Suchfeld (`w-60 h-8 rounded-lg`, Lupe links).
- **Mehrstufige Aktionen & Rechtsklick:** Kontextmenüs (`ContextMenu`) für Power-User in Tabellen (`MaterialContextMenu`) und im Planer (`ActionPlaner`), ergänzt durch Keyboard-Shortcuts (`ContextMenuShortcut`) und `Tooltip`.
- **Feedback & Zustände:**
  - *Empty States:* Projektweite `EmptyState`-Komponente mit Illustration für Seiten/Übersichten; kompaktes shadcn `Empty` mit Icon für eingebettete Bereiche (z. B. Drawer-Tabelle).
  - *Loading:* Disabled-State + Textwechsel (z. B. `Wird gespeichert ...`) oder `LoaderCircle`-Spinner.
  - *Destructive-Aktionen:* Immer rot markiert (`variant="destructive"`) und bei Löschen über `AlertDialog` absichern.
  - *Direkte Manipulation:* Subtiles Drag-Wiggle (`useDragWiggle`), Undo/Redo im Planer.
- **Bottom-Sheets auf Mobile – ein Sheet ist ein Schritt:** Wer tiefer muss, braucht eine Seite. Im Sheet gibt es keinen Zurück-Pfeil und keine zweite Ebene, und Sheets werden nicht gestapelt.
  - *Ansehen und darin weiterarbeiten* (z. B. ein AK mit Personen und Aufgaben): ganze Seite mit Zurück-Pfeil. Sheets öffnen sich nur von dort aus, nie umgekehrt eine Seite aus einem Sheet.
  - *Auswählen, hinzufügen, kurz ändern* (z. B. „Person hinzufügen“): ein Sheet, zu Beginn höchstens halb so hoch wie der Bildschirm. Mit offener Tastatur sitzt es direkt darüber.
  - *Kleine Zusatzangabe* (z. B. Name für „Eigener AK“): klappt im selben Sheet auf oder ersetzt dort die Auswahl. „Abbrechen“ schließt das ganze Sheet.
  - *Löschen bestätigen:* `AlertDialog`.
  - Grundlage: [Material 3, Bottom Sheets](https://m3.material.io/components/bottom-sheets/guidelines).
- **Icons:** Ausschließlich `@lucide/vue`, meist `size-4` (in Header-Icon-Box `size-5`).

---

## 7. Microcopy & Tonalität (Deutsch)

- **Ansprache:** Lockeres, klares **„Du“** (z. B. *„Melde dich mit deiner E-Mail-Adresse…“*, *„Bitte überprüfe deine Zugangsdaten.“*).
- **Button-Labels:** Kurz und handlungsorientiert im Infinitiv oder Substantiv (*„Speichern“*, *„Abbrechen“*, *„Rezept erstellen“*, *„Schaden melden“*, *„Filter zurücksetzen“*).
- **Button-Reihenfolge in Footern:** Links sekundäre/abbrechende Aktion (`ghost` oder `outline`), rechts Hauptaktion (`default` / `outline`).
- **Ehrliche, knappe Empty-States:** Ruhige, freundliche Sprache (gerne leicht locker, wie im Dashboard, aber im Arbeitskontext sachlich und hilfsbereit).

---

## 8. Do’s & Don’ts

| ✅ Do | ❌ Don’t |
| --- | --- |
| `PageHeader`, `AppModal`, `DataTable`, `EmptyState` wiederverwenden | Eigene Header-, Modal- oder Tabellen-Wrapper von Grund auf neu bauen |
| Für Akzente, Kategorien oder Highlights die drei App-Farben (Indigo, Mint/Grün, Amber/Pfirsich) aufgreifen | Neue, unpassende Fremdfarben einführen, wenn eine App-Farbe passt |
| Normalzustände ruhig halten (z. B. `Im Lager` ohne bunte Badge-Fläche) | Jedes Label und jeden Status knallig einfärben |
| Rahmenlose Tonal-Karten (`<Card variant="tonal">`) innerhalb der App nutzen | Schwere `shadow-lg`/`shadow-xl` oder unnötige Outlines auf normalen In-App-Karten |
| In Modals, Drawers & Listen mit Weißraum, Einrückung und Tonal-Hover strukturieren | Linien in Linien verschachteln (z. B. umrahmte Karten mit `border-b` & `divide-y` innerhalb eines Modals) |
| `TabsList`/`TabsTrigger` mit `variant="nav"` für Seiten-Navigation nutzen | Manuell umgestylte Tab-Leisten per `class="..."` |
| Reguläre `Button`-Komponenten mit solider Fläche (`bg-background` o. Ä.) und Standard-Radius (`rounded-md`/`rounded-lg`) verwenden | **Keine Blur-Buttons** (`backdrop-blur-*`) und **keine Pill-Buttons** (`rounded-full`) für normale Aktionen |
| Pastellfarben im Light Mode mit dunkler Schrift, im Dark Mode transparent (`/15`–`/30`) | Helle Schrift auf Pastell oder nicht angepasste Light-Hex-Farben im Dark Mode |
| Für tiefere Ebenen auf Mobile eine ganze Seite öffnen | Im Bottom-Sheet weiterblättern (Zurück-Pfeil) oder Sheets stapeln |
| Aktionen wie Löschen mit `AlertDialog` und `variant="destructive"` absichern | Destruktive Aktionen ohne Kontrast oder Rückfrage |

---

## 9. Bekannte Abweichungen im Ist-Stand (noch nicht nachbauen)

Folgende Punkte wurden bewusst belassen, bis entschieden wird, ob sie tokenisiert werden sollen:
- **`RecipeModal.vue`** nutzt für einzelne Zutaten-Kategorien eigene bunte Pastellfarben (`emerald`, `amber`, `yellow`, `orange`, `slate`).
- **`AppSidebar.vue`** nutzt `bg-white` für die Logo-Box (damit das Logo auf dunklen Hintergründen lesbar bleibt).
- **`NavUser.vue`** nutzt `bg-amber-500/10 text-amber-600` für einen einzelnen Status-/Warnhinweis.
- **`ScannerItemSheet.vue`** blättert bei „Aktion wählen“ und „Mangel melden“ im Sheet weiter (`showBack` in `MobileModal`). Das widerspricht der Regel „ein Sheet ist ein Schritt“ und soll umgebaut werden.
- **`TwoFactorModal.vue`** behält „Zurück“ wegen der Sicherheitsschritte.
