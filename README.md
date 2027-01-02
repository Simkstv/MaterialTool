# VatiPlani – MaterialTool

VatiPlani ist eine Webanwendung zur Organisation von Pfadfinderstämmen und deren Aktivitäten. Das Projekt entsteht für die DPSG Don Bosco und soll Materialverwaltung, Aktionsplanung und organisationsbezogene Benutzer- und Rechteverwaltung zentral zusammenführen.

> Das Projekt befindet sich in aktiver Entwicklung. Nicht alle geplanten Funktionen sind bereits vollständig implementiert.

## Tech Stack

| Bereich | Technologie |
| --- | --- |
| Frontend | Nuxt 4, Vue 3, TypeScript |
| UI | Tailwind CSS 4, shadcn-vue, Lucide |
| Backend | ASP.NET Core Web API (.NET 10, C#) |
| Datenbank | MariaDB, MySqlConnector |
| Paketverwaltung | npm, NuGet |
| Versionsverwaltung | Git / GitHub |

## 1. Voraussetzungen

Installiere vor dem ersten Start folgende Programme:

| Software | Version / Hinweis |
| --- | --- |
| [Git](https://git-scm.com/downloads) | Zum Klonen des Repositorys |
| [Node.js](https://nodejs.org/) | Empfohlen: 24 LTS, mindestens 24.15.0 innerhalb der 24er-Reihe |
| npm | Wird mit Node.js installiert |
| [.NET SDK](https://dotnet.microsoft.com/download/dotnet/10.0) | 10.0.x, bisherige Entwicklungsumgebung: 10.0.405 |
| [MariaDB](https://mariadb.org/download/) | 10.6+ bzw. 11.x; vorzugsweise eine gepflegte 11.x-Version |
| [Visual Studio Code](https://code.visualstudio.com/) | Empfohlen, nicht zwingend erforderlich |

Alternativ kann für die Datenbank eine bereits vorhandene lokale MariaDB-Installation mit phpMyAdmin genutzt werden. phpMyAdmin selbst ist keine Voraussetzung.

Die installierten Versionen lassen sich im Terminal prüfen:

```bash
node --version
npm --version
dotnet --version
git --version
```

## 2. Repository klonen

Bei einem privaten Repository benötigst du vorher Zugriff über GitHub.

```bash
git clone https://github.com/Simkstv/MaterialTool.git
cd MaterialTool
```

Alternativ mit einem bei GitHub hinterlegten SSH-Schlüssel:

```bash
git clone git@github.com:Simkstv/MaterialTool.git
cd MaterialTool
```

## 3. Datenbank einrichten

Starte zunächst deinen lokalen MariaDB-Dienst. Melde dich anschließend mit einem lokalen Datenbank-Administratorkonto an, beispielsweise über phpMyAdmin oder den MariaDB-Client.

### 3.1 Datenbank erstellen

```sql
CREATE DATABASE IF NOT EXISTS materialtool
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

### 3.2 Schema und Migrationen importieren

Importiere in die leere Datenbank `materialtool` zuerst das Basisschema und danach alle Migrationen in numerischer Reihenfolge:

1. `backend/sql/materialtool.sql`
2. `backend/sql/migrations/001_*.sql` bis zur höchsten vorhandenen Nummer

Linux / macOS (Bash oder Zsh), im Hauptordner des Repositorys:

```bash
export MYSQL_PWD='DEIN_ADMIN_PASSWORT'
mariadb --default-character-set=utf8mb4 -u root materialtool < backend/sql/materialtool.sql
for file in backend/sql/migrations/*.sql; do
  mariadb --default-character-set=utf8mb4 -u root materialtool < "$file" || break
done
unset MYSQL_PWD
```

Mit phpMyAdmin importierst du die Dateien einzeln in derselben Reihenfolge. `001_add_password_hash.sql` ist leer und kann dabei übersprungen werden, weil die Spalte bereits im Basisschema enthalten ist.

Das Basisschema legt Benutzer, Organisationen, Mitgliedschaften, Rollen und Berechtigungen einschließlich der Rollen- und Berechtigungsdaten an. Material, Aktionen, Kochbuch und alle weiteren Module kommen über die Migrationen dazu.

**Achtung:** `materialtool.sql` ist nur für eine leere Datenbank vorgesehen. Verwende für den Import ein Administratorkonto, da das Skript Views und eine Stored Procedure mit dem Definer `root@localhost` erstellt. In einer bestehenden Datenbank führst du nur die Migrationen aus, die dort noch fehlen.

`047_security_access.sql` muss auch in bestehenden Datenbanken mit dem Administratorkonto eingespielt werden, weil sie Trigger anlegt. Die Trigger hindern das Anwendungskonto aus 3.3 daran, Protokoll und Zugriffsfreigaben nachträglich zu ändern oder vorzeitig zu löschen. Es erhält dafür keine zusätzlichen Rechte. Die Grenzen dieses Schutzes stehen in 3.5.

`048_temporary_organization_access.sql` braucht ebenfalls das Administratorkonto, weil sie Sichten anlegt und ersetzt. Sie gibt einem Tool-Admin mit laufender Zugriffsfreigabe für deren Dauer die Rechte eines Organisations-Admins, ohne eine Mitgliedschaft zu speichern. Spiele sie ein, bevor du das zugehörige Backend startest.

### 3.3 Datenbankbenutzer erstellen

Erstelle einen eigenen Benutzer für das Backend. Ersetze den Platzhalter durch ein individuelles lokales Passwort. Das Administratorkonto soll nicht als Anwendungsbenutzer verwendet werden.

```sql
CREATE USER 'materialtool_user'@'localhost'
  IDENTIFIED BY 'DEIN_LOKALES_PASSWORT';

GRANT SELECT, INSERT, UPDATE, DELETE
  ON materialtool.* TO 'materialtool_user'@'localhost';
```

Falls der Benutzer bereits existiert, verwende bei Bedarf `ALTER USER` statt `CREATE USER`.

Weitere Rechte, etwa `EXECUTE` für eine später vom Backend verwendete Stored Procedure, sollen nur bei tatsächlichem Bedarf gezielt vergeben werden.

### 3.4 Ersten Administrator anlegen

Der SQL-Import enthält bewusst kein Benutzerkonto. Den ersten Plattform-Administrator legst du selbst an.

Speichere dazu außerhalb des Repositorys die folgende Datei als `passwort-hash.cs`:

```csharp
#:sdk Microsoft.NET.Sdk.Web
#:property PublishAot=false
using Microsoft.AspNetCore.Identity;

Console.Write("Passwort (mindestens 15 Zeichen): ");
var password = Console.ReadLine() ?? "";
if (password.Length < 15) throw new ArgumentException("Das Passwort ist zu kurz.");
Console.WriteLine(new PasswordHasher<object>().HashPassword(new object(), password));
```

Führe sie mit `dotnet run passwort-hash.cs` aus und setze den ausgegebenen Hash hier ein:

```sql
INSERT INTO users (firstname, lastname, email, password_hash)
VALUES ('Vorname', 'Nachname', 'admin@example.org', 'DEIN_PASSWORT_HASH');

INSERT INTO user_platform_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN platform_roles r ON r.role_key = 'PlatformAdmin'
WHERE u.email = 'admin@example.org';
```

Weitere Benutzer und Organisationen lassen sich danach in der App über „Tool-Verwaltung“ im Fenster „Profil & Einstellungen“ anlegen. Committe weder den Hash noch einen Datenbankexport mit Benutzerdaten.

### 3.5 Update einer bestehenden Installation

Halte beim Update auf „Sicherheit 2.0“ diese Reihenfolge ein:

1. Sichere die Datenbank.
2. Spiele von den Migrationen `046` bis `048` die fehlenden in numerischer Reihenfolge mit dem Administratorkonto der Datenbank ein.
3. Aktualisiere danach Backend und Frontend gemeinsam.

Sonst fallen Teile der App aus:

- Ohne `048` schlagen das Laden des Kontos und alle Organisationsrouten für alle Mitglieder fehl.
- Ohne `047` schlägt die Verwaltung fehl.
- Ein altes Frontend mit neuem Backend sperrt die Verwaltung, weil es den Admin-Hinweis nicht anzeigen und bestätigen kann.

**Admin-Hinweis:** Der mitgelieferte Text ist nur ein „Vorläufiger Entwurf“. Ein Tool-Admin muss ihn vor dem Produktivbetrieb prüfen und ersetzen: „Tool-Verwaltung“ → „Inhalte“ → „Admin-Hinweis“. Nach jeder Änderung müssen alle Administratoren den Hinweis erneut bestätigen.

**Aufbewahrung:** Das Backend löscht Zugriffsdaten (Freigaben und zugehörige Protokolleinträge) nach 12 Monaten und IP-Adressen fehlgeschlagener Anmeldungen nach 30 Tagen. Es prüft das beim Start und danach alle 6 Stunden.

**Grenzen der Trigger:** Sie schützen nicht vor Personen mit vollem Datenbankzugriff und nicht, wenn das Anwendungskonto die Rechte `TRIGGER`, `DROP` oder `ALL` besitzt. Vergib nur die Rechte aus 3.3.

**Einstellungen des Datenbankservers:**

- Starte MariaDB nicht mit `--sysdate-is-now`. Sonst lassen sich die Fristen der Trigger über die Sitzungszeit umgehen.
- Verwende bei eingeschaltetem Binärlog nicht `binlog_format=STATEMENT`. Die Trigger verursachen damit Warnungen, und MariaDB lehnt Schreibvorgänge in Transaktionen mit `READ COMMITTED` ab, die das Backend verwendet. `MIXED` (Standard) und `ROW` sind geeignet.

## 4. Backend einrichten und starten

Öffne ein Terminal im Projektordner:

```bash
cd backend
dotnet restore
```

### 4.1 Lokale Datenbankverbindung konfigurieren

Das Backend liest die Verbindungsdaten aus `ConnectionStrings:MaterialTool`. Das Projekt besitzt bereits eine `UserSecretsId`. Daher kann jeder Entwickler seine eigenen Zugangsdaten lokal hinterlegen, ohne sie ins Repository zu schreiben.

```bash
dotnet user-secrets set "ConnectionStrings:MaterialTool" "Server=localhost;Port=3306;Database=materialtool;User ID=materialtool_user;Password=DEIN_LOKALES_PASSWORT;"
```

Passe den Host, Port und das Passwort an deine lokale Datenbankinstallation an. Bei Passwörtern mit Sonderzeichen muss die Connection-String-Syntax entsprechend berücksichtigt werden.

**Wichtig:** User Secrets sind nur für die lokale Entwicklung gedacht und werden nicht verschlüsselt gespeichert. Verwende keine produktiven Zugangsdaten.

### 4.2 Backend starten

**Windows (PowerShell):**

```powershell
$env:ASPNETCORE_ENVIRONMENT = "Development"
dotnet run --no-launch-profile --urls http://localhost:5000
```

**Linux / macOS (Bash oder Zsh):**

```bash
ASPNETCORE_ENVIRONMENT=Development dotnet run --no-launch-profile --urls http://localhost:5000
```

Das Backend muss für die aktuelle Nuxt-Proxy-Konfiguration auf Port **5000** erreichbar sein. Die Option `--no-launch-profile` verhindert, dass das vorhandene Launch-Profil den Port 5019 verwendet. Die Umgebung `Development` aktiviert User Secrets und die Entwicklungsendpunkte.

### 4.3 Backend überprüfen

Öffne folgende Adressen im Browser, während das Backend läuft:

| URL | Erwartung |
| --- | --- |
| [localhost:5000/api/health](http://localhost:5000/api/health) | JSON mit `status: online` |
| [localhost:5000/api/database/status](http://localhost:5000/api/database/status) | JSON mit `status: connected` und Datenbankname (nur angemeldet, sonst `401`) |
| [localhost:5000/openapi/v1.json](http://localhost:5000/openapi/v1.json) | OpenAPI-Dokument (Development) |

Der Health-Endpunkt prüft nur, ob die API läuft. Der Datenbank-Endpunkt prüft zusätzlich die Datenbankverbindung und steht ausschließlich in der Entwicklungsumgebung und nur nach Anmeldung zur Verfügung. Melde dich dafür zuerst in der App an und öffne [localhost:3000/api/database/status](http://localhost:3000/api/database/status).

## 5. Frontend einrichten und starten

Öffne ein **zweites Terminal** im Hauptordner des Repositorys (`MaterialTool`, nicht `backend`).

```bash
npm ci
npm run dev
```

`npm ci` installiert die im Repository festgeschriebenen Versionen aus `package-lock.json`. Eine zusätzliche manuelle Installation von Nuxt, Vue oder Tailwind ist nicht erforderlich.

Das Frontend ist anschließend unter [http://localhost:3000](http://localhost:3000) erreichbar. Lasse beide Terminals während der Entwicklung geöffnet.

API-Aufrufe leitet Nuxt über `server/api/[...].ts` an das Backend weiter. Das Ziel lässt sich mit `NUXT_API_PROXY_TARGET` ändern (Standard: `http://127.0.0.1:5000`):

```text
Browser → Nuxt (localhost:3000) → ASP.NET Core (localhost:5000) → MariaDB (localhost:3306)
```

Für Link-Titel ruft Nuxt fremde Webseiten ab. Die öffentliche IPv4-Adresse und die Domain des eigenen Servers werden dabei über die Umgebung gesperrt, durch Komma getrennt:

```bash
NUXT_LINK_TITLE_BLOCKED_HOSTS=203.0.113.10,example.org
```

Für die Login-Begrenzung je Client reicht Nuxt die Client-IP per `X-Forwarded-For` weiter. Steht davor ein Nginx, muss er die Adresse ergänzen:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

Das Backend vertraut dem Header nur von Proxys auf demselben Rechner. Laufen Nginx, Nuxt oder Backend auf verschiedenen Rechnern oder in Containern, müssen deren Adressen in `ForwardedHeadersOptions` (`backend/Program.cs`) ergänzt werden. Ohne übermittelte Client-IP teilen sich alle Nutzer eine gemeinsame Grenze.

Zum Testen des Proxys kann auch [localhost:3000/api/health](http://localhost:3000/api/health) geöffnet werden.

Für reine UI-Arbeit ohne Backend und Datenbank startet `npm run dev:frontend` das Frontend mit Demo-Daten.

## 6. Projektstruktur

```text
MaterialTool/
├── app/
│   ├── assets/           # CSS, Bilder und weitere Assets
│   ├── components/       # Wiederverwendbare Vue-Komponenten
│   │   └── ui/           # shadcn-vue-Komponenten
│   ├── composables/      # Wiederverwendbare Vue-Logik
│   ├── layouts/          # Seitenlayouts
│   ├── lib/              # Hilfsfunktionen und Konfigurationen
│   ├── middleware/       # Nuxt Route Middleware
│   ├── mocks/            # Demo-Daten für den Frontend-Only-Modus
│   ├── pages/            # Dateibasiertes Routing
│   ├── services/         # API-Aufrufe
│   ├── types/            # Gemeinsame TypeScript-Typen
│   └── app.vue
├── backend/
│   ├── Controllers/      # API-Endpunkte
│   ├── Data/             # Datenbankverbindungen
│   ├── DTOs/             # Request- und Response-Typen
│   ├── Exceptions/       # Anwendungsausnahmen
│   ├── Middleware/       # Globales Error Handling
│   ├── Models/           # Datenmodelle
│   ├── Repositories/     # Datenzugriff
│   ├── services/         # Backend-Services
│   ├── sql/              # Basisschema (materialtool.sql) und migrations/
│   ├── Backend.csproj
│   └── Program.cs
├── config/               # Umgebung für den Frontend-Only-Modus
├── docs/                 # Backlog, Designsprache und Prüfberichte
├── server/               # Nuxt-Server-Routen und Backend-Proxy
├── tests/                # Node-Tests
├── AGENTS.md             # Arbeitsregeln für Coding-Agents
├── components.json       # shadcn-Konfiguration
├── nuxt.config.ts        # Nuxt-Konfiguration
├── package.json
├── package-lock.json
└── README.md
```

## 7. Entwicklung

### Frontend

Die Benutzeroberfläche verwendet Vue Single File Components mit TypeScript und `<script setup lang="ts">`. Verwende nach Möglichkeit die bereits vorhandenen UI-Komponenten, Layouts und Composables.

Neue shadcn-vue-Komponenten lassen sich aus dem Projekt-Hauptordner installieren:

```bash
npx shadcn-vue@latest add <component>
```

Beispiel:

```bash
npx shadcn-vue@latest add table
```

Prüfe generierte Dateien und Abhängigkeitsänderungen vor dem Commit. Bestehende, angepasste Komponenten nicht ungeprüft überschreiben.

### Backend

Neue API-Endpunkte werden in `backend/Controllers/` angelegt. Geschäftslogik gehört in Services, Datenzugriff in die dafür vorgesehenen Datenbank- und Repository-Klassen. Nutze das vorhandene zentrale Error Handling.

Bei neuen organisationsbezogenen Funktionen müssen Berechtigungen und Organisationszugehörigkeit serverseitig geprüft werden. Frontend-Middleware allein ist kein ausreichender Zugriffsschutz.

### Häufig verwendete Befehle

| Befehl | Verzeichnis | Beschreibung |
| --- | --- | --- |
| `npm ci` | Hauptordner | Abhängigkeiten installieren |
| `npm run dev` | Hauptordner | Nuxt-Entwicklungsserver starten |
| `npm run dev:frontend` | Hauptordner | Frontend ohne Backend mit Demo-Daten starten |
| `node --test tests/*.test.mjs` | Hauptordner | Tests ausführen |
| `npm run build` | Hauptordner | Frontend-Build erzeugen |
| `npm run preview` | Hauptordner | Erstellten Build lokal prüfen |
| `dotnet restore` | `backend/` | NuGet-Abhängigkeiten installieren |
| `dotnet build` | `backend/` | Backend kompilieren |
| `dotnet run --project tests/OrganizationAccessSmoke` | Hauptordner | Datenbanktests zum Zugriffsschutz (siehe unten) |

`OrganizationAccessSmoke` braucht das .NET-10-SDK und einen Wegwerf-MariaDB-Server. Jeder Lauf legt eine eigene Datenbank `materialtool_test_…` an, importiert Basisschema und Migrationen und löscht sie danach wieder. Verwende dafür nie die Entwicklungsdatenbank; Hosts außer `localhost` und `127.0.0.1` werden abgelehnt.

```bash
docker run -d --name materialtool-sec-test -e MARIADB_ROOT_PASSWORD=test -p 127.0.0.1:3399:3306 mariadb:11
export MATERIALTOOL_TEST_CONNECTION="Server=127.0.0.1;Port=3399;User ID=root;Password=test"
dotnet run --project tests/OrganizationAccessSmoke
```

Unter Windows PowerShell setzt du die Variable mit `$env:MATERIALTOOL_TEST_CONNECTION = "…"`.

### Empfohlene Visual-Studio-Code-Erweiterungen

- [Vue – Official](https://marketplace.visualstudio.com/items?itemName=Vue.volar)
- [Tailwind CSS IntelliSense](https://marketplace.visualstudio.com/items?itemName=bradlc.vscode-tailwindcss)
- [C# Dev Kit](https://marketplace.visualstudio.com/items?itemName=ms-dotnettools.csdevkit)
- [Better Comments](https://marketplace.visualstudio.com/items?itemName=aaron-bond.better-comments) (optional)

Optional: Wer die Tailwind-Hinweise zu kanonischen Klassen deaktivieren möchte, kann in VS Code `Tailwind CSS › Lint: Suggest Canonical Classes` auf `ignore` setzen.

## 8. Zusammenarbeit mit Git

Empfohlener Workflow: Änderungen auf einem separaten Feature- oder Fix-Branch entwickeln und anschließend über einen Pull Request zur Prüfung einreichen.

```bash
git switch main
git pull --ff-only origin main
git switch -c feature/aktionsplaner
```

Nach Abschluss der Änderungen die betroffenen Dateien prüfen und gezielt stagen:

```bash
git status
git add <dateien>
git commit -m "feat: add action planner"
git push -u origin feature/aktionsplaner
```

Erstelle danach einen Pull Request auf `main`. Größere Architekturänderungen und Änderungen am Datenbankschema sollten vorher im Team abgestimmt werden.

Empfohlene Commit-Präfixe: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`.

**Nicht ins Repository aufnehmen:** Passwörter, Connection Strings mit Zugangsdaten, `.env`-Dateien mit Geheimnissen, lokale Datenbankexporte mit personenbezogenen Daten sowie generierte Ordner wie `node_modules/`, `.nuxt/`, `.output/`, `bin/` und `obj/`.

## 9. Fehlerbehebung

| Problem | Lösung |
| --- | --- |
| `NETSDK1045` | .NET 10 SDK installieren und mit `dotnet --version` prüfen. |
| Node.js wird nicht unterstützt | Node.js 24 LTS ab 24.15.0 nutzen; danach `npm ci` erneut ausführen. |
| Frontend meldet API-Fehler / 502 | Backend starten und sicherstellen, dass Port 5000 verwendet wird. |
| `Datenbankverbindung wurde nicht konfiguriert.` | User Secret `ConnectionStrings:MaterialTool` setzen und Backend im Modus `Development` starten. |
| `Access denied for user` | MariaDB-Benutzer, Passwort, Host und Rechte kontrollieren. |
| Datenbank-Endpunkt meldet 404 | Backend in `Development` starten. |
| Datenbank-Endpunkt meldet 401 | Zuerst in der App anmelden (siehe Abschnitt 4.3). |
| Nuxt-Aliase oder Typen werden nicht erkannt | Im Hauptordner `npm ci` bzw. `npx nuxt prepare` ausführen und den TypeScript-Server neu starten. |
| shadcn-vue findet `components.json` nicht | Befehl im Repository-Hauptordner ausführen. |
| Nuxt startet auf einem anderen Port | Port 3000 freigeben oder Proxy-/CORS-Konfiguration bewusst anpassen. |

## 10. Aktueller Entwicklungsstand

Material, Materialgruppen, Aktionen und Planer, Kochbuch, QR-Scanner, Schäden sowie die Administration sind an das Backend angebunden. Inventur ist noch ein Platzhalter. Den aktuellen Stand und die offenen Prüfungen führt [docs/backlog.md](docs/backlog.md).

Für die Entwicklung ausschließlich lokale Testdaten verwenden. Keine produktiven Datenbankzugänge oder personenbezogenen Daten anderer Personen in die lokale Entwicklungsumgebung übernehmen.
