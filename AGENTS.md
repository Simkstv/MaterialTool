# AGENTS.md — MaterialTool (VatiPlani)

Diese Datei definiert die verbindlichen Arbeitsregeln für alle Coding-Agents in diesem Repository, damit UI, Code und Figma-Designs dauerhaft konsistent bleiben.

## 1. Projektüberblick & Tech Stack

- **Frontend:** Nuxt 4, Vue 3 (`<script setup lang="ts">`), TypeScript
- **UI & Styling:** `shadcn-vue` (`new-york`, `neutral`, CSS Variables), Tailwind CSS v4, `tw-animate-css`, `class-variance-authority` (`cva`), `@lucide/vue` (Icons), `reka-ui`
- **Backend:** ASP.NET Core Web API (.NET 10, C#) mit MariaDB in `backend/`
- **Design-System / Vorlage:** Figma
  - **Design-File:** [Design-File](https://www.figma.com/design/sSzsdRHwXVL7Bm6qm8ERkr/Design-File) (`fileKey`: `sSzsdRHwXVL7Bm6qm8ERkr`)
  - **Planer-Drawer-Node:** `297:36244` ([Node in Figma](https://www.figma.com/design/sSzsdRHwXVL7Bm6qm8ERkr/Design-File?node-id=297-36244))
  - **Lokaler MCP-Server:** `.mcp.json` unter `http://127.0.0.1:3845/mcp` (bzw. Remote-Figma-MCP)

### Wichtige Verzeichnisse

| Pfad | Zweck |
| --- | --- |
| `app/assets/css/tailwind.css` | Zentrale Design-Tokens (`@theme inline`, `:root`, `.dark`, Radii, Farben) |
| `app/components/ui/` | Installierte `shadcn-vue`-Komponenten (Basis-Bibliothek) |
| `app/components/common/` | Projektweite wiederverwendbare Komponenten (`AppModal`, `PageHeader`, `DataTable`, `EmptyState`, `MenuScrollContainer`) |
| `app/components/<feature>/` | Feature-spezifische Komponenten (z. B. `aktionen/`, `material/`, `cookbook/`, `auth/`, `layout/`, `navigation/`, `user/`, `drawer/`) |
| `app/composables/` | Gemeinsame Vue-Composables (`useCurrentUser`, `useNavigation`, `usePermissions`, `useEmptyState`, …) |
| `app/lib/` | Hilfsfunktionen & Konfiguration (`utils.ts` mit `cn()`, `accessMap.ts`, `commonVariables.ts`, …) |
| `app/pages/` | Nuxt-Routen / Seiten |
| `app/layouts/` | Layouts (`default.vue`, `auth.vue`) |
| `components.json` | `shadcn-vue`-Konfiguration und Pfad-Aliase |

---

## 2. Design-System- & Figma-Konsistenz (Single Source of Truth)

**Grundregel:** Variablen und Komponenten in Code und Figma müssen **identisch** benannt und genutzt werden.

- **Tokens statt Hardcoding:** Farben, Rahmen, Radii und Typografie immer über die semantischen Tailwind-/CSS-Variablen aus `app/assets/css/tailwind.css` verwenden (z. B. `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `text-primary-foreground`, `border-border`, `bg-muted`, `bg-accent`, `text-destructive`, `rounded-md` / `--radius`).
- **Keine freien Hex-/RGB-/Arbitrary-Werte**, wenn ein passendes Token existiert (Ausnahmen nur, wenn explizit in Figma vorgegeben und als Token noch nicht vorhanden — dann kurz beim User nachfragen, ob ein neues Token in `tailwind.css` angelegt werden soll).
- **Light & Dark Mode:** Keine Farben verwenden, die im `.dark`-Modus kaputtgehen; semantische Tokens funktionieren automatisch in beiden Modi.
- **Icons:** Ausschließlich `@lucide/vue` verwenden (keine gemischten Icon-Libraries).
- **Figma-Abgleich:** Wenn ein Figma-Link oder Node vorhanden ist, zuerst Design-Kontext/Variablen/Screenshot über Figma MCP abrufen und gegen die bestehenden `shadcn-vue`-Komponenten und Tokens mappen.
- **Figma-Versionierung (immer duplizieren):** Vor jeder Änderung an einem bestehenden Figma-Screen diesen zuerst **duplizieren** (`clone()`), daneben platzieren und Änderungen ausschließlich am **Duplikat** vornehmen — damit die Historie jederzeit nachvollziehbar bleibt.
- **Figma-Aufbau & Sauberkeit (Screens & Components):**
  - **Reihenfolge (unten → oben):** Neue Screen-Sections immer **oberhalb** der bisherigen Stände anlegen (unten = älteste Version, oben = neueste Version).
  - **Cleane Screens:** Mobile-/Desktop-Screen-Frames **nie** mit `cornerRadius` (immer `0`) und **nie** mit Outline/`strokes` anlegen — reiner, cleaner Screen.
  - **Kein abgeschnittener Content:** Screen-Höhe passend zum Inhalt mitwachsen lassen (`HUG`), damit nichts durch Clipping abgeschnitten wird.
  - **Keine weißen Blöcke hinter Text:** Text-Nodes und transparente Layout-Wrapper **nie** versehentlich mit weißen `SOLID`-Fills versehen (`fills: []`), damit keine unsauberen Blöcke oder Flecken entstehen.
  - **Components auf `HUG`:** Buttons, Badges, Chips und Pills immer auf **`HUG`** (`AUTO` auf beiden Achsen) stellen.
  - **Konzentrische Rundungen:** Wenn ein gerundetes Element (z. B. Button, Tab-Pill, Foto) innerhalb eines gerundeten Containers/Karte liegt, gilt **`äußerer Radius = innerer Radius + Padding`** (bei vollen Stadium-Pills entsprechend `9999 px`).
  - **Mobile-Basis wiederverwenden:** Für Mobile-Screens die Komponenten aus `Extra Components` (`06 · Mobile Komponenten (M3-Tonal)`, u. a. `MobileScreen`, `MobileAppBar`, `MobileTabNav`, `MobileFAB`, `MobileBottomNav`) und die `Mobile · Spacing`-Tokens (`mobile/padding-x = 16 px`) verwenden.
- **Designsprache beachten:** Die abgeleitete visuelle und funktionale Stilrichtung (Layout, Abstände, Radii, Farbhierarchie, Status-/Planer-Farben, Tonalität, Do’s & Don’ts) ist in [docs/design-language.md](docs/design-language.md) dokumentiert und bei neuen Views/Komponenten verbindlich einzuhalten.

---

## 3. Komponenten-Workflow & Props-Regel

**Grundregel (Components statt Kopien / DRY):** Identische oder sehr ähnliche UI-Bausteine, Eingabefelder, Picker und zugehörige Hilfslogik **niemals** zwischen Dateien (z. B. Modal und Drawer) kopieren. Sobald ein Baustein an mehr als einer Stelle benötigt wird, muss er als **gemeinsame Komponente** (bzw. Composable/Lib-Helper für reine Logik/Daten) angelegt und überall wiederverwendet werden — damit Verhalten, Styling und Bugfixes dauerhaft synchron bleiben.

Vor dem Schreiben neuer UI-Elemente immer diese Reihenfolge einhalten:

1. **Zuerst prüfen, was schon da ist:**
   - In `app/components/common/` prüfen, ob es bereits eine projektweite Wrapper-Komponente gibt (z. B. `AppModal`, `PageHeader`, `DataTable`, `EmptyState`).
   - In `app/components/ui/` prüfen, ob die passende `shadcn-vue`-Komponente bereits installiert ist.
2. **Wenn nicht im Projekt: `shadcn-vue` prüfen:**
   - Prüfen, ob es die gewünschte Komponente offiziell bei `shadcn-vue` gibt. Wenn ja, diese verwenden/nachinstallieren statt sie selbst nachzubauen.
3. **Nur wenn es nichts von `shadcn-vue` gibt: Eigene Komponente bauen:**
   - Wiederverwendbare UI-Komponente mit klar typisierten **Props** (und ggf. `cva`-Varianten + `defineModel` / `emits`) erstellen.
   - Projektweite Bausteine nach `app/components/common/`, feature-spezifische Bausteine nach `app/components/<feature>/`.
4. **Nur über Props steuern:**
   - Beim Einsatz von Komponenten möglichst **ausschließlich die definierten Props** (z. B. `variant`, `size`, `disabled`, `title`, …) verwenden.
   - **Keine Ad-hoc-Styling-Overrides** über `class="..."`, um Komponenten zu verbiegen (Layout-Positionierung/Spacing wie `w-full`, `mt-4`, `shrink-0` ist okay; visuelle Varianten gehören in Props/`cva`).
5. **Fehlende Props → Rückfrage:**
   - Wenn eine Variante, Farbe, Größe oder ein Verhalten noch **nicht als Prop existiert**, nicht stillschweigend per CSS-Override lösen oder einfach blind die Basis-Komponente ändern.
   - Wenn das Muster **mehrfach verwendet wird** (oder voraussichtlich wiederverwendet wird): **kurz beim User nachfragen**, ob ein neues Prop / eine neue Variante angelegt werden soll (z. B. ähnlich wie `variant="nav"` bei `TabsList`/`TabsTrigger`).
6. **`app/components/ui/` sauber halten:**
   - Bestehende `shadcn-vue`-Basiskomponenten nur mit Grund und möglichst kompatibel zu den `shadcn-vue`-Konventionen anpassen, damit spätere Updates und Figma-Parität erhalten bleiben.

---

## 4. Code-Konventionen

- **Vue:** Immer `<script setup lang="ts">`, `defineProps` / `defineEmits` / `defineModel` sauber mit TypeScript typisieren.
- **Imports:** `@/`-Aliase gemäß `components.json` nutzen (`@/components/ui/...`, `@/components/common/...`, `@/lib/utils`).
  - Hinweis: `shadcn-nuxt` ist zwar mit `prefix: 'Ui'` registriert, im Repo werden `shadcn-vue`-Komponenten jedoch überwiegend explizit importiert (z. B. `import { Button } from '@/components/ui/button'`). Bestehendem Stil der jeweiligen Datei folgen.
- **Klassen kombinieren:** `cn()` aus `@/lib/utils` für bedingte oder zusammengeführte Klassen nutzen.
- **Sprache:**
  - UI-Texte, Labels, Aria-Labels und Fehlertexte für Nutzer: **Deutsch**
  - Code-Bezeichner (Dateinamen, Props, Variablen, Funktionen, Interfaces): **Englisch** (oder konsistent zum jeweiligen Feature-Ordner)
- **Zustände berücksichtigen:** Wo sinnvoll Loading-, Empty-, Disabled- und Error-Zustände mitdenken (z. B. `EmptyState`, `Skeleton`, `Spinner`).
- **Barrierefreiheit (A11y):** Icon-Buttons immer mit `aria-label` versehen; Fokus-Zustände (`focus-visible`) und Keyboard-Bedienung nicht deaktivieren; Dialoge brauchen `DialogTitle` und `DialogDescription` (bei Modals **ohne** sichtbare Subline — `DialogDescription` ggf. `sr-only`).
- **Keine Sublines in Modals:** In Modal-/Dialog-Headern keine sichtbaren Beschreibungstexte/Sublines unter dem Titel anzeigen (weder in Figma-Entwürfen noch im Code). Für Barrierefreiheit `DialogDescription` ggf. als `sr-only` belassen.

---

## 5. Verifikation nach jeder Umsetzung

Nach jeder Code- oder UI-Änderung **nicht einfach aufhören**, sondern aktiv prüfen:

1. **Lauffähigkeit prüfen:**
   - Build / Typprüfung / Dev-Server testen (z. B. `npm run build` oder laufenden Dev-Server mit `npm run dev` / `npm run dev:frontend` prüfen).
   - Prüfen, dass keine TypeScript-, Vite-, Nuxt- oder Browser-Console-Fehler auftreten.
2. **Visuelle & Figma-Prüfung:**
   - **Browser-Präferenz (je nach Betriebssystem):** Für Browser-Tests und visuelle Prüfungen auf **macOS** immer den **Dia Browser** verwenden, auf **Windows** immer **Google Chrome**.
     - **Zugriff über MCP:** Direkt über den MCP-Server `chrome_devtools_9222` arbeiten (`list_pages`, `take_snapshot`, `take_screenshot`, `click`, `evaluate_script`, `list_console_messages` usw. über `call_mcp_tool`). **Nicht** den `browser`-Subagent starten — dieser sucht fest nach Google Chromes `DevToolsActivePort` und schlägt bei Dia fehl.
     - **Einrichtung unter Windows:** Der Eintrag in `.mcp.json` enthält den macOS-Pfad zu Dia. Unter Windows den Server deshalb einmalig lokal überschreiben (`.mcp.json` nicht ändern): `claude mcp add chrome_devtools_9222 --scope local -- cmd /c npx -y chrome-devtools-mcp@latest --autoConnect`. Danach in Chrome unter `chrome://inspect/#remote-debugging` Remote Debugging aktivieren und die Sitzung neu starten.
     - Falls `chrome_devtools_9222` nicht erreichbar ist, nicht blind einen Browser starten oder wiederholt abfragen, sondern transparent melden.
   - Bei UI-Änderungen die umgesetzte Ansicht im Browser prüfen (inkl. Responsiveness, Spacing, Kontrast, Light/Dark Mode, Hover-/Active-/Focus-Zustände).
   - Wenn eine Figma-Vorlage existiert: Screenshot bzw. Design-Details direkt mit der umgesetzten UI vergleichen und Abweichungen beheben (oder transparent benennen).
3. **Ehrlich berichten:**
   - Im Abschluss kurz nennen, **was** geändert wurde, **was** geprüft wurde und ob etwas **nicht** geprüft werden konnte (z. B. wenn das Backend oder der Figma-MCP nicht läuft).

---

## 6. Arbeitsweise & Schutzregeln

- **Platzhalter- & Backend-Parität vorab prüfen:** Bevor ein Feature ans Backend angebunden oder als „fertig“ gemeldet wird, aktiv nach **Platzhalter-Content, Mock-Daten, UI-only-Zuständen und Demo-Fallbacks** im Frontend suchen (z. B. `frontendOnly`-Branches, `TODO`/`toast.info`-Bail-outs, lokale `blob:`-URLs, feste Limits, rein lokale Arrays/IDs, stumm verworfene Felder beim Mapping, fehlende Endpoints/Spalten oder deaktivierte Menüpunkte) — und Abweichungen zwischen Frontend-UI und Backend-Vertrag/DB-Schema **vor der Umsetzung** klar benennen.
- **Nichts eigenmächtig erfinden oder umgestalten:** Beim Backend-Build / der Backend-Anbindung das bestehende Frontend (UI, Felder, Flows, Abläufe) **1:1 als Vorgabe** übernehmen. Keine zusätzlichen Elemente, Funktionen oder Neugestaltungen ohne Rücksprache einbauen — bei Ideen für Ergänzungen oder Anpassungen **immer vorher den User fragen**, ob sie umgesetzt werden sollen.
- **Minimaler Scope:** Nur Dateien ändern, die für die Aufgabe nötig sind. Keine unaufgeforderten Refaktorierungen oder Formatierungsänderungen an fremden Dateien.
- **Backend & Datenbank:** `backend/` und SQL-Dateien nur anfassen, wenn die Aufgabe das ausdrücklich verlangt.
- **Keine Secrets committen:** `.env`-Dateien, Passwörter oder lokale Configs nicht in Git oder Code ablegen.
- **Git:** Nicht selbstständig committen oder pushen, außer der User bittet explizit darum.

---

## 7. Nützliche Befehle

```bash
# Frontend mit Backend-Proxy starten (http://localhost:3000 -> Proxy auf :5000)
npm run dev

# Frontend isoliert ohne Backend starten (nutzt config/frontend.env)
npm run dev:frontend

# Produktions-Build (prüft Nuxt/Vite-Bundling)
npm run build

# Backend starten (.NET 10)
cd backend && dotnet run --no-launch-profile --urls http://localhost:5000
```

---

## 8. Checkliste vor Abschluss einer Aufgabe

- [ ] Platzhalter-Content, Mock-/UI-only-Zustände und Frontend↔Backend-Parität (Felder, Limits, Endpoints, Schema) vorab geprüft
- [ ] Bestehende `common/`- und `ui/`-Komponenten (`shadcn-vue`) geprüft und wiederverwendet
- [ ] Keine UI- oder Logik-Duplikate kopiert — wiederkehrende Muster als gemeinsame Komponente/Helper angelegt
- [ ] Ausschließlich definierte Props genutzt (oder User nach fehlenden Props gefragt)
- [ ] Farben, Radii und Typografie über CSS-Variablen / Tokens aus `app/assets/css/tailwind.css`
- [ ] Icons nur aus `@lucide/vue`
- [ ] Keine neuen Console-, Build- oder offensichtlichen TypeScript-Fehler
- [ ] UI-Änderung visuell geprüft (und bei Vorlage mit Figma abgeglichen)
- [ ] Light/Dark Mode und `aria-label` bei Icon-Buttons bedacht
