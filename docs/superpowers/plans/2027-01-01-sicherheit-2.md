# Sicherheit 2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tool-Admins erreichen fremde Organisationen nur noch mit Begründung, Frist, Protokoll und Benachrichtigung; Admins bestätigen vorher einen Sicherheitshinweis.

**Architecture:** Ein globaler Action-Filter schützt alle Endpunkte mit `[RequirePasswordConfirmation]`: erst Hinweis, dann Freigabe, dann Protokolleintrag vor der Ausführung. Freigaben liegen in einer eigenen Tabelle; Trigger schützen Freigaben und `audit_logs`. Im Frontend öffnet ein Composable ein einziges, global eingebundenes Zugriffsmodal.

**Tech Stack:** ASP.NET Core (.NET 10), MySqlConnector, MariaDB, Nuxt 4, Vue 3, shadcn-vue, `node --test`.

**Spec:** `docs/superpowers/specs/2027-01-01-sicherheit-2-design.md`

## Global Constraints

- **Nicht committen oder pushen** (`AGENTS.md`). Jede Aufgabe endet mit grünen Tests statt mit einem Commit. Im selben Arbeitsverzeichnis laufen parallele Änderungen am Aufgabenbereich (`app/components/inbox/Task*`, `MaterialIssueList.vue`, `app/pages/tasks/`, zugehörige Helfer und Tests): nicht anfassen und vor jeder Aufgabe `git status` prüfen.
- Fremde Organisation = keine Mitgliedschaft mit `status = 'active'`. Die Freigabe erweitert keine Rechte.
- Dauer genau 30, 60 oder 240 Minuten. Grund nach `Trim()` 10 bis 500 Zeichen.
- Zugriffsdaten 12 Monate, IPs fehlgeschlagener Logins 30 Tage.
- Gelesene Inhalte, Suchbegriffe und Request-Bodies nie protokollieren.
- Keine E-Mail, kein Export, keine Zustimmung.
- UI-Texte Deutsch, Bezeichner Englisch, nur Tokens, `@lucide/vue`, keine sichtbare Subline in Modals (`DialogDescription` als `sr-only`).
- Zeitpunkte der Freigaben in UTC (`UTC_TIMESTAMP(6)`), Ausgabe mit `Z`.
- .NET 10 liegt unter `%LOCALAPPDATA%\Microsoft\dotnet\dotnet.exe` (10.0.405); das `dotnet` im PATH ist 9.0.306. Für alle `dotnet`-Befehle die 10er-Installation verwenden. Docker Desktop muss laufen.

## Review Focus

- Freigabe läuft ab, während die Seite offen ist: nächste Anfrage 403, Modal erscheint erneut (Tasks 3, 6).
- Gesperrte oder eingeladene statt aktive Mitgliedschaft: gilt als fremd (Task 3).
- Doppelklick oder zwei Tabs: höchstens eine aktive Freigabe je Person und Organisation (Task 2).
- Hinweistext wird geändert, während jemand ihn liest: Bestätigung der alten Fassung ergibt 409 (Task 4).
- Protokolleintrag schlägt fehl: Zugriff wird nicht ausgeführt (Task 3).

---

### Task 1: Datenbankschema und Manipulationsschutz

**Files:**
- Create: `backend/sql/migrations/046_security_access.sql`
- Create: `tests/OrganizationAccessSmoke/OrganizationAccessSmoke.csproj`, `Program.cs`, `TestDatabase.cs`
- Modify: `README.md` (Testbefehl, Hinweis: Migration braucht das Administratorkonto)

**Interfaces:**
- Produces:
  - `organization_access_grants(id, organization_id, user_id, reason VARCHAR(500), created_at, expires_at, ended_at NULL)`, Index `(user_id, organization_id, expires_at)` und `(organization_id, id)`
  - `admin_notice_acknowledgements(user_id, revision, acknowledged_at)`, Primärschlüssel `(user_id, revision)`
  - Dokument `admin-hinweis` in `platform_legal_documents`
  - `TestDatabase.CreateAsync()`: importiert Basisschema und alle Migrationen in eine frische Datenbank `materialtool_test_<guid>` und liefert deren Verbindungszeichenfolge

Das Testprojekt (net10.0) referenziert `Backend.csproj` und `Microsoft.AspNetCore.Mvc.Testing`, mit `Equal`-Helfer wie in `tests/ActionTasksSmoke/Program.cs`. Es liest `MATERIALTOOL_TEST_CONNECTION` und bricht ohne die Variable oder bei einem Host außer `localhost`/`127.0.0.1` ab. Datenbank: eigener Wegwerf-Container mit Port 3399, niemals die Entwicklungsdatenbank:

```bash
docker run -d --name materialtool-sec-test -e MARIADB_ROOT_PASSWORD=test -p 127.0.0.1:3399:3306 mariadb:11
```

- [ ] **Step 1: Failing Tests schreiben** (je ein SQL-Aufruf, `45000` = SQLSTATE des Triggers)
  - `UPDATE audit_logs SET action='x'` → `45000`; `DELETE` eines beliebigen neuen Eintrags → `45000`
  - `details = NULL` bei `Auth.login.failed`: 31 Tage alt → erlaubt, 1 Tag alt → `45000`
  - `DELETE` von `OrganizationAccess.read`: 13 Monate alt → erlaubt, 11 Monate alt → `45000`; `User.edit`, 13 Monate alt → `45000`
  - Freigabe: `ended_at` einmal von `NULL` setzen → erlaubt; erneut ändern, `reason`, `expires_at` oder `user_id` ändern → `45000`; Löschen nur ab 12 Monaten
- [ ] **Step 2:** `dotnet run --project tests/OrganizationAccessSmoke` → FAIL (Tabelle fehlt)
- [ ] **Step 3: Migration schreiben.** `BEFORE UPDATE`- und `BEFORE DELETE`-Trigger auf beiden Tabellen, `DELIMITER $$` wie im Basisschema. Den CHECK `ck_platform_legal_document_key` um `admin-hinweis` erweitern. Startinhalt:

```text
> Vorläufiger Entwurf – vor dem Produktivbetrieb datenschutzrechtlich prüfen.

Als Administrator siehst du personenbezogene Daten anderer Menschen, auch von Kindern und Jugendlichen.

- Nutze diese Daten nur für deine Verwaltungsaufgaben.
- Gib Daten und Zugangsdaten nicht an Unbefugte weiter.
- Greife nur auf andere Organisationen zu, wenn es einen konkreten Anlass gibt.
- Melde Sicherheitsvorfälle sofort den Verantwortlichen.

Zugriffe auf fremde Organisationen werden mit Grund protokolliert und den dortigen Administratoren angezeigt.
```

- [ ] **Step 4:** Testlauf → alle Prüfungen grün; `npm test` → `migration-encoding.test.mjs` grün

### Task 2: Freigaben anlegen, lesen, beenden

**Files:**
- Create: `backend/services/OrganizationAccessPolicy.cs`, `backend/Repositories/OrganizationAccessRepository.cs`, `backend/DTOs/Organization/OrganizationAccessDtos.cs`, `backend/Controllers/OrganizationAccessController.cs`
- Modify: `backend/Program.cs`
- Test: `tests/OrganizationAccessSmoke/Program.cs`

**Interfaces:**
- Consumes: Tabellen aus Task 1
- Produces:

```csharp
public static class OrganizationAccessPolicy {
  public const string RequiredCode = "ORGANIZATION_ACCESS_REQUIRED";
  public static string NormalizeReason(string? reason);   // 400 INVALID_ACCESS_REASON
  public static int RequireMinutes(int? minutes);         // 400 INVALID_ACCESS_DURATION
  public static string AuditAction(string httpMethod);    // OrganizationAccess.read | .change | .delete
}
public sealed record CreateAccessGrantRequest(string? Reason, int? Minutes);
public sealed record AccessGrantDto(string Id, string OrganizationId, string Reason, string CreatedAt, string ExpiresAt, int RemainingSeconds);
// OrganizationAccessRepository
Task<AccessGrantDto> CreateAsync(ulong actor, ulong org, string reason, int minutes, CancellationToken ct);
Task<AccessGrantDto[]> ListActiveAsync(ulong actor, CancellationToken ct);
Task EndAsync(ulong actor, ulong org, CancellationToken ct);
Task<bool> IsForeignPlatformAccessAsync(ulong actor, ulong org, CancellationToken ct);
Task<ulong?> FindActiveGrantAsync(ulong actor, ulong org, CancellationToken ct);
```

Routen, alle mit `[RequirePasswordConfirmation]`: `POST` und `DELETE api/platform/organizations/{organizationId}/access-grant`, `GET api/platform/access-grants`.

- [ ] **Step 1: Failing Tests** über `WebApplicationFactory<Program>` mit echtem Login und Passwortbestätigung. Testdaten: Tool-Admin T, Organisations-Admin A in Org 1, einfaches Mitglied M, Org 2 ohne T.
  - 9 Zeichen, nur Leerzeichen, 501 Zeichen, Steuerzeichen → 400; 10 und 500 Zeichen → 201
  - Minuten `null`, 0, 29, 31, 241 → 400; 30, 60, 240 → 201 mit passendem `RemainingSeconds`
  - A und M → 403; unbekannte Organisation → 404; eigene Organisation von T → 409 `ORGANIZATION_ACCESS_NOT_NEEDED`; gesperrte Organisation → 201
  - Zwei parallele `POST` → genau eine aktive Freigabe; die neuere ersetzt die ältere (`ended_at` gesetzt)
  - `DELETE` → 204, danach leere Liste, zweites `DELETE` → 204
  - Je Anlage ein Eintrag `OrganizationAccess.grant`, je Beendigung `OrganizationAccess.end`, `details = {"grantId":"…"}` ohne Grundtext
- [ ] **Step 2:** Testlauf → FAIL (404)
- [ ] **Step 3: Implementieren.** `CreateAsync` sperrt die `users`-Zeile mit `FOR UPDATE`, prüft die Rolle `PlatformAdmin` in derselben Transaktion und schreibt Freigabe und Protokoll gemeinsam.
- [ ] **Step 4:** Testlauf → grün

### Task 3: Serverseitige Sperre und Zugriffsprotokoll

**Files:**
- Create: `backend/services/OrganizationAccessFilter.cs`
- Modify: `backend/Program.cs` (globaler Filter), `backend/Repositories/UserRepository.Management.cs` (`AddExistingMemberAsync`), `backend/Repositories/OrganizationAccessRepository.cs`
- Test: `tests/OrganizationAccessSmoke/Program.cs`, `tests/organization-access.test.mjs`

**Interfaces:**
- Consumes: Repository und Policy aus Task 2
- Produces:

```csharp
public sealed class OrganizationAccessFilter : IAsyncActionFilter;
[AttributeUsage(AttributeTargets.Method)] public sealed class AllowWithoutOrganizationAccessAttribute : Attribute;
Task RecordAccessAsync(ulong actor, ulong org, ulong grantId, string action, string route, string? targetId, CancellationToken ct);
Task<ulong?> FindAccountRequestOrganizationAsync(ulong requestId, CancellationToken ct);
Task<ulong?> FindAuditOrganizationAsync(ulong auditId, CancellationToken ct);
```

Der Filter gilt für Aktionen mit `[RequirePasswordConfirmation]`, außer mit `IAllowAnonymous`, `AllowWithoutPasswordConfirmation` oder `AllowWithoutOrganizationAccess` (nur die drei Routen aus Task 2). Die Organisation kommt der Reihe nach aus: Route `organizationId`, Query `organizationId`, `CreateUserRequest.OrganizationId`, Account-Anfrage (`api/platform/account-requests/{requestId}…`), Protokolleintrag (`api/platform/audit-log/{id}`). Ohne Organisation läuft die Anfrage weiter.

Bewusst ohne Freigabe: globale Listen, Anlegen einer Organisation, Anfragen für neue Organisationen sowie globale Kontoaktionen unter `api/platform/users/{id}`.

- [ ] **Step 1: Failing Tests**
  - Für T ohne Freigabe liefert jede dieser Gruppen für Org 2 403 `ORGANIZATION_ACCESS_REQUIRED`: Details, Logo ändern, Status, Module, Mitglieder, Rollen, Account-Anfragen, Protokoll mit `organizationId`, Protokolldetail, Benutzer mit `organizationId` anlegen, bestehendes Konto zuordnen
  - Mit Freigabe für Org 2: 200 dort, weiterhin 403 für Org 3
  - Ablauf: Freigabe mit `expires_at` in der Vergangenheit direkt einfügen → 403; beendete Freigabe → 403
  - Mitgliedschaft von T mit anderem Status als `active` → 403; aktive Mitgliedschaft → 200 ohne Zugriffseintrag
  - T trägt sich selbst in Org 2 ein → 409 `SELF_ASSIGNMENT_BLOCKED`, auch mit Freigabe
  - Freigabe erweitert nichts: Material, Kochbuch und Aktionen von Org 2 bleiben für T 403
  - GET → `read`, POST/PUT/PATCH → `change`, DELETE → `delete`; Details enthalten genau `grantId`, `method`, `route` (Routenvorlage ohne Query)
  - Zugriffsprotokoll wirft → 500, und die Änderung ist nicht in der Datenbank
  - `organization-access.test.mjs`: jede Controller-Route mit `{organizationId}` unter einem Controller mit `[RequirePasswordConfirmation]` ist abgedeckt; `AllowWithoutOrganizationAccess` kommt genau dreimal vor
- [ ] **Step 2:** beide Testläufe → FAIL
- [ ] **Step 3: Implementieren.** `RecordAccessAsync` läuft vor `next()` und fängt keine Fehler ab.
- [ ] **Step 4:** Smoke-Test und `npm test` → grün

### Task 4: Sicherheitshinweis für Admins

**Files:**
- Create: `backend/Controllers/AdminNoticeController.cs`, `backend/Repositories/UserRepository.AdminNotice.cs`, `backend/DTOs/Settings/AdminNoticeDtos.cs`, `app/services/adminNoticeApi.ts`, `app/composables/useAdminNotice.ts`, `app/components/administration/AdminNoticeGate.vue`
- Modify: `backend/services/OrganizationAccessFilter.cs`, `backend/Repositories/UserRepository.PlatformContent.cs`, `app/lib/legalDocuments.ts`, `app/lib/administrationTabs.ts`, `app/services/platformContentApi.ts`, `app/components/administration/PlatformContentPanel.vue`, `app/components/administration/LegalDocumentForm.vue`, `app/components/administration/AdministrationPage.vue`
- Test: Smoke-Test, `tests/platform-content.test.mjs`, `tests/administration-tabs.test.mjs`

**Interfaces:**
- Produces: `GET api/admin-notice` → `AdminNoticeDto(bool Required, string Body, uint Revision)`; `POST api/admin-notice/acknowledge` mit `{ revision }` → 204; `AdminNoticeRequiredAsync(ulong actor, CancellationToken ct): Task<bool>`; Fehlercode `ADMIN_NOTICE_REQUIRED`; `useAdminNotice(): { notice, load, acknowledge }`; `editableLegalDocumentKeys` (alle Schlüssel einschließlich `admin-hinweis`), während `legalDocumentKeys` nur öffentliche Texte enthält

- [ ] **Step 1: Failing Tests**
  - T und A ohne Bestätigung → 403 `ADMIN_NOTICE_REQUIRED` an Verwaltungsendpunkten; M bleibt unberührt
  - Nach Bestätigung frei; nach Textänderung wieder 403; Bestätigung einer alten Fassung → 409 `ADMIN_NOTICE_CHANGED`
  - Neu vergebene Adminrolle → Hinweis erforderlich
  - `GET api/public/legal/admin-hinweis` → 404; Tool-Admin kann den Text bearbeiten
  - `legalDocumentKeys` enthält `admin-hinweis` nicht, der Tab „Inhalte“ enthält den Bereich „Admin-Hinweis“
- [ ] **Step 2:** Testläufe → FAIL
- [ ] **Step 3: Backend implementieren.** Der Filter prüft den Hinweis vor der Freigabe. `AdminNoticeController` braucht Anmeldung, aber keine Passwortbestätigung.
- [ ] **Step 4: Frontend implementieren.** `AdminNoticeGate` umschließt den Inhalts-Slot der `AdministrationPage`, sodass vorher kein Panel lädt. `AppModal` mit `preventClose`, Titel „Datenschutz und Sicherheit“, Text über das bestehende Legal-Markup, Checkbox „Ich habe den Hinweis gelesen und halte mich daran.“, Knopf „Bestätigen“. Bei 409 neu laden und Checkbox leeren. Zusätzlich ein Weg „Zur Startseite“.
- [ ] **Step 5:** Smoke-Test, `npm test`, `npm run typecheck` → grün

### Task 5: Historie, Benachrichtigung und Aufbewahrung

**Files:**
- Modify: `backend/Repositories/OrganizationAccessRepository.cs`, `backend/Controllers/OrganizationAccessController.cs`, `backend/Repositories/NewsRepository.cs`, `backend/Repositories/UserRepository.AuditRead.cs`, `backend/services/ClientIpRetentionService.cs`, `app/lib/news.ts`, `app/components/inbox/NewsList.vue`, `app/lib/administrationTabs.ts`, `app/lib/accessMap.ts`, `app/pages/admin/index.vue`
- Create: `app/services/organizationAccessApi.ts`, `app/components/administration/OrganizationAccessHistory.vue`
- Test: Smoke-Test, `tests/news.test.mjs`, `tests/administration-tabs.test.mjs`

**Interfaces:**
- Produces:

```csharp
public sealed record AccessHistoryItemDto(string Id, string PersonName, string Reason, string CreatedAt, string ExpiresAt, string? EndedAt, int ActivityCount);
public sealed record AccessActivityDto(string Id, string Kind, string Area, string? TargetId, string CreatedAt); // Kind: read|change|delete
public sealed record AccessPageDto<T>(T[] Items, string? NextCursor);
Task DeleteExpiredAccessDataAsync(CancellationToken ct);
```

  - `GET api/organizations/{organizationId}/access-history?beforeId=` und `GET …/access-history/{grantId}/activities?beforeId=`, je 50 Einträge
  - `organizationAccessApi`: `create`, `listActive`, `end`, `history`, `activities`

- [ ] **Step 1: Failing Tests**
  - A sieht Historie und Aktivitäten von Org 1; M, A bei Org 2 und T mit Freigabe → 403; fremde `grantId` → 404
  - Einträge `OrganizationAccess.*` fehlen im Organisationsprotokoll, stehen aber im globalen Protokoll
  - Neue Freigabe erscheint bei A in den Neuigkeiten mit Person, Grund, Zeitpunkt und Link `/admin?tab=zugriffe`; M sieht sie nicht
  - Ungelesene Freigaben bleiben trotz 30 neuerer Neuigkeiten und bei abgeschalteten Modulen sichtbar
  - Aufbewahrung: 13 Monate alte Freigaben und Aktivitäten verschwinden, 11 Monate alte bleiben, `User.edit` bleibt immer
- [ ] **Step 2:** Testläufe → FAIL
- [ ] **Step 3: Backend implementieren.** Freigaben getrennt von den Protokollzeilen laden, vor den übrigen Neuigkeiten einsortieren, Art `access`, IDs mit Präfix `access:`.
- [ ] **Step 4: Frontend implementieren.** Tab „Zugriffe“ (`/admin/AccessHistory`, `requiredOrganizationRole: 'OrganizationAdmin'`, ohne `allowPlatformAdmin`) mit `DataTable`, aufrufbaren Aktivitäten, Lade-, Leer- und Fehlerzustand. Neuigkeiten-Icon `ShieldAlert`.
- [ ] **Step 5:** Smoke-Test, `npm test`, `npm run typecheck` → grün

### Task 6: Warnfenster und laufender Zugriff

**Files:**
- Create: `app/lib/organizationAccess.ts`, `app/composables/useOrganizationAccess.ts`, `app/components/administration/OrganizationAccessModal.vue`, `app/components/administration/OrganizationAccessStatus.vue`
- Modify: `app/layouts/default.vue`, `app/pages/toolverwaltung/organisationen/[id].vue`, `app/components/administration/PlatformOrganizationsPanel.vue`, `app/components/administration/AccountRequestsView.vue`, `app/components/administration/AuditLogView.vue`, `app/components/user-management/UserManagementView.vue`
- Test: `tests/organization-access.test.mjs`

**Interfaces:**
- Consumes: `organizationAccessApi` aus Task 5
- Produces:

```ts
export const accessDurations = [{ minutes: 30, label: '30 Minuten' }, { minutes: 60, label: '1 Stunde' }, { minutes: 240, label: '4 Stunden' }] as const
export function accessReasonError(reason: string): string | null
export function isForeignOrganization(organizationId: string, memberOrganizationIds: readonly string[]): boolean
// Composable: true bei Mitgliedschaft oder gültiger Freigabe, sonst Modal; false bei Abbruch
ensureAccess(organization: { id: string; name: string }): Promise<boolean>
remainingSeconds(organizationId: string): number
endAccess(organizationId: string): Promise<void>
```

- [ ] **Step 1: Failing Tests:** 9 Zeichen und reine Leerzeichen ergeben einen Fehler, 10 und 500 nicht, 501 wieder; genau drei Dauern; `isForeignOrganization` für eigene und fremde ID; `ensureAccess` öffnet bei zwei gleichzeitigen Aufrufen nur ein Modal; nach Ablauf öffnet es erneut; ein Kontowechsel leert den Zustand
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: Modal implementieren.** Titel „Zugriff auf fremde Organisation“, `Alert` mit „Du bist kein Mitglied von {Name}. Dein Zugriff wird protokolliert und den Administratoren dort angezeigt.“, Pflichtfeld „Grund“ (`Textarea`), Auswahl „Dauer“ (Vorgabe 30 Minuten), Knopf „Zugriff starten“. Eingaben bleiben bei einem Fehler erhalten.
- [ ] **Step 4: Einbinden.** Die Organisationsseite lädt erst nach `ensureAccess`; Abbruch führt zurück zur Liste. Globale Ansichten rufen es vor jeder Aktion auf, die laut Task 3 eine Freigabe braucht. Ein 403 `ORGANIZATION_ACCESS_REQUIRED` verwirft die lokale Freigabe und öffnet das Modal. `OrganizationAccessStatus` zeigt Restzeit und „Zugriff beenden“ im Seitenkopf.
- [ ] **Step 5:** `npm test`, `npm run typecheck`, `npm run build` → grün

### Task 7: Gesamtprüfung und Dokumentation

**Files:**
- Modify: `docs/backlog.md` (nur nachweislich erfüllte Punkte unter „P2 – Sicherheit 2.0“ abhaken), `README.md`

- [ ] **Step 1:** Smoke-Tests `OrganizationAccessSmoke`, `SecuritySmoke`, `ActionTasksSmoke`, `MaterialDepthSmoke` sowie `npm test`, `npm run typecheck`, `npm run build` ausführen → alle grün; vorher schon fehlschlagende Prüfungen getrennt benennen
- [ ] **Step 2:** Backend gegen die Testdatenbank starten und in Chrome über `chrome_devtools_9222` prüfen: Hinweis, Warnfenster, Abbruch, Ablauf, vorzeitiges Beenden, Neuigkeit, Historie; jeweils Desktop, 390 px, hell, dunkel und nur mit Tastatur; Konsole ohne neue Fehler
- [ ] **Step 3:** README um Aufbewahrung, Trigger und die Grenze „kein Schutz vor vollem Datenbankzugang“ ergänzen
- [ ] **Step 4:** Nur den selbst gestarteten Container `materialtool-sec-test` entfernen und offene Punkte (Rechtstext, 12 Monate) im Abschluss nennen

### Task 8: Temporärer Adminzugriff auf die ganze Organisation

Nachtrag vom 2027-01-02, Spezifikation: Abschnitt „Ergänzung 2027-01-02“. Zwei Teile, 8a Backend und 8b Frontend.

#### Task 8a: Backend

**Files:**
- Create: `backend/sql/migrations/048_temporary_organization_access.sql`, `tests/OrganizationAccessSmoke/TemporaryAccessChecks.cs`
- Modify: `backend/services/OrganizationAccess.cs`, `backend/services/OrganizationAccessFilter.cs`, `backend/Repositories/OrganizationAccessRepository.cs`, `backend/Repositories/ActionRepository.cs`, `backend/Repositories/ActionPlannerRepository.cs`, `backend/Repositories/UserRepository.MasterLocations.cs`, `backend/Repositories/UserRepository.Organizations.cs`, `backend/Repositories/UserRepository.OrganizationLogo.cs`, `backend/Controllers/RealtimeEventsController.cs`, `backend/DTOs/Organization/` (OrganizationMembershipDto), README-Liste der Migrationen, `app/lib/auditLabels.ts` nur bei neuem Schlüssel

**Interfaces – Produces:**
- Sicht `active_organization_access(organization_id, user_id, grant_id, expires_at)`: laufende Freigaben, deren Person aktiv und PlatformAdmin ist und deren Organisation aktiv ist, ohne Personen mit echter aktiver Mitgliedschaft.
- Sicht `effective_organization_permissions` (gleiche Spalten): bisheriger Inhalt UNION die Rechte der Systemrolle `OrganizationAdmin` derselben Organisation für jede Zeile aus `active_organization_access`.
- `/api/auth/me`, Feld `organizations[]`: zusätzlich `temporaryAccessSeconds: number | null`. `null` = echte Mitgliedschaft. Temporäre Einträge: `roles: ["OrganizationAdmin"]`, `permissions` = Rechte der Systemrolle, `temporaryAccessSeconds` = aufgerundete Restsekunden.

- [ ] **Step 1: Tests in `TemporaryAccessChecks.cs` (vorher rot).** Für jeden Punkt ein Test mit echter HTTP-Anfrage:
  - ohne Freigabe 403 auf Aktionen, Planer, Material, Kochbuch, Stammdaten-Lagerorte und Live-Updates; mit Freigabe lesbar; nach Beenden und nach Ablauf wieder 403
  - Anlegen, Ändern und Löschen einer Aktion und eines Materials mit Freigabe; Inhalt besteht danach weiter
  - Entzug von `PlatformAdmin`, Sperren des Kontos und Sperren der Organisation beenden den Zugriff trotz laufender Freigabe
  - eine Freigabe für Organisation A öffnet B nicht; abgeschaltetes Modul bleibt zu
  - keine Zeile in `organization_members`/`organization_member_roles`; nicht in Mitglieder- und Personenlisten; Zuweisung und Beitritt werden abgelehnt; letzter Organisationsadmin bleibt geschützt
  - Tab „Zugriffe“ und Zugriffsmeldungen bleiben der Person verwehrt
  - Protokoll: zweimal dieselbe Liste lesen = ein Eintrag, andere Aktion = weiterer Eintrag, zwei Änderungen = zwei Einträge, neue Freigabe = neuer Eintrag; `details` enthält nur `grantId`, `method`, `route`
  - echte Mitglieder: Rechte, `/me` und Protokoll unverändert
- [ ] **Step 2: Migration 048.** Wiederholbar (`CREATE OR REPLACE VIEW`), Zeitvergleich mit `UTC_TIMESTAMP(6)`, `SQL SECURITY DEFINER` wie bisher, lauffähig ab MariaDB 10.6.
- [ ] **Step 3: Prüfungen der handelnden Person** erweitern (Mitgliedschaft oder Zeile in `active_organization_access`), über einen gemeinsamen SQL-Baustein. Abfragen, die andere Personen auflisten, zählen oder zuweisen, bleiben bei `organization_members`.
- [ ] **Step 4: Protokoll.** Der globale Filter erfasst alle Aktionen unter `api/organizations/{organizationId}`. Bereits geschützte Endpunkte verhalten sich unverändert. Für die übrigen wird nur bei laufender Freigabe protokolliert; ohne Freigabe entscheidet die bestehende Prüfung.
- [ ] **Step 5:** `OrganizationAccessSmoke` auf 11.8 (3399) und 10.6 (3398), `SecuritySmoke`, `ActionTasksSmoke`, `MaterialDepthSmoke`, `npm test` grün.

#### Task 8b: Frontend

**Files:**
- Modify: `app/composables/useCurrentUser.ts`, `app/composables/useOrganizationAccess.ts`, `app/layouts/default.vue`, `app/pages/toolverwaltung/organisationen/[id].vue`, `app/components/administration/OrganizationAccessStatus.vue`, `app/components/administration/OrganizationAccessModal.vue`, Organisationsauswahl der Seitenleiste, zugehörige Typen
- Test: `tests/organization-access.test.mjs`

**Interfaces – Consumes:** `temporaryAccessSeconds` aus 8a.

- [ ] **Step 1: Tests (vorher rot):** temporäre Organisation gilt nirgends als echte Mitgliedschaft (Warnfenster, Selbstzuordnung, Bearbeiten von Konten); „Organisation öffnen“ wählt sie aus und führt zur Startseite; Ablauf verbirgt den Inhalt und bietet die Verlängerung an; Abbrechen und Beenden wählen wieder die eigene Organisation; ohne eigene Organisation führt der Weg zur Tool-Verwaltung; Entwürfe werden vor Beenden erfragt.
- [ ] **Step 2: Umsetzen** mit vorhandenen Bausteinen. Texte: Knopf „Organisation öffnen“, Kennzeichnung „Temporärer Zugriff“, Warntext „Du bist kein Mitglied von {Name}. Mit dem Zugriff kannst du alle Daten dieser Organisation sehen, ändern und löschen. Er wird protokolliert und den Administratoren dort angezeigt.“
- [ ] **Step 3:** `npm test`, Typprüfung; Browserprüfung durch den Auftraggeber-Agenten in Task 7.
