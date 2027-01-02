# Empfohlene Entwicklungsreihenfolge
1. Berechtigungssystem und Organisationskontext
   Grundlage für die sichere Nutzung durch mehrere Stämme.
2. Benutzerprofil und Kontosicherheit
   Passwortänderung, Avatar und Profildaten; E-Mail-Themen und 2FA sind zurückgestellt.
3. Materialverwaltung und Materialgruppen
   Die zentrale fachliche Datenbasis des Tools.
4. Aktionen und Aktionsplaner
   Veranstaltungen, Teilnehmende, Arbeitskreise und Materialbuchungen.
5. Kochbuch und Einkaufslisten
   Rezepte und Verpflegungsplanung mit den Aktionen verbinden.
6. QR-Scanner, Schäden und Inventur
   Den gesamten Materialkreislauf vervollständigen.
7. Dashboard und erweiterte Administration
   Zusammenfassung und Verwaltung der tatsächlich verfügbaren Daten.


## P0 – Berechtigungen und Organisationskontext
- [x] AccessMap um sämtliche organisationsbezogenen Routen erweitern
- [x] Wildcard-Berechtigungen (*.all) zwischen Frontend und Backend vereinheitlichen
- [x] Organisationsadministration in der Sidebar für berechtigte Benutzer anzeigen
- [x] Modulkonfiguration pro Organisation speichern und serverseitig durchsetzen
- [x] Fachmodule an activeOrganizationId anbinden
- [x] Lokale Fachmoduldaten beim Organisations- und Benutzerwechsel sauber trennen
- [x] Organisationsübergreifende Zugriffs- und Berechtigungstests durchführen

## P1 – Benutzerprofil und Authentifizierung
- [x] Vor- und Nachname dauerhaft speichern
- [x] E-Mail-Adresse ändern und verifizieren
- [x] Ausgewählten Avatar dauerhaft speichern
- [x] Passwortänderung implementieren
- [x] Passwort-zurücksetzen-Funktion inklusive E-Mail-Versand implementieren
- [x] Account-Anfragen bzw. Registrierung implementieren
- [x] Registrierung mit tatsächlichen Organisationen verbinden
- [x] Passwortanforderungen im Frontend und Backend vereinheitlichen

### Zurückgestellt – nicht weiter bearbeiten
- Zwei-Faktor-Authentifizierung und Recovery-Codes: Code und Migration `011` vorhanden; `Auth:EnableTwoFactor=false` bleibt unverändert. Nicht als erledigt gewertet.
- E-Mail-Änderung/-Verifizierung, E-Mail-Versand/SMTP und Passwort-Wiederherstellung per E-Mail: vorhandene Implementierungen unverändert lassen; keine weitere Entwicklung, Aktivierung oder Konfigurationsänderung ohne ausdrückliche Freigabe.

## P1 – Materialverwaltung
- [x] Materialliste aus MariaDB laden
- [x] Material erstellen
- [x] Material bearbeiten
- [x] Material löschen
- [x] Materialstatus und Lagerbestand speichern
- [x] Materialcontainer und verschachtelte Materialien anbinden (bewusst auf Einzelmaterial beschränkt; Gruppen werden ausschließlich über Materialgruppen unter `/material/gruppen` verwaltet)
- [x] Materialvorlagen aus der Datenbank laden
- [x] Materialien aus Vorlagen dauerhaft erstellen
- [x] Materiallogbuch aus der API laden (automatische Audit-Historie)
- [x] Logbucheinträge erstellen, bearbeiten und löschen
- [x] Angeheftete Notizen und erledigte Einträge speichern
- [x] Letzten Inventur- und Prüfzeitpunkt aus der Datenbank laden (lädt den neuesten Prüf-/Rückgabezeitpunkt aus `material_log_entries` (`entry_type = 'check'`) und `material_returns` inkl. Person; formale Inventur-Sitzungen folgen mit P3)

## P1 – Materialgruppen
- [x] Materialkatalog aus der API laden
- [x] Materialgruppen aus der Datenbank laden
- [x] Materialgruppen erstellen, bearbeiten und löschen
- [x] Materialzuordnungen und Mengen speichern
- [x] Sperrstatus und Sperrgrund speichern
- [x] Buchungen und Materialverfügbarkeit anbinden
- [x] Gruppenlogbuch dauerhaft speichern
- [x] Automatisches Speichern an die API anbinden

## P2 – Aktionen
- [x] Aktionsliste aus der API laden
- [x] Aktionen erstellen, bearbeiten und löschen
- [x] Anlegen-Dialog mit vorausgewähltem Kalendermonat umsetzen
- [x] Aktionsname, Zeitraum und Erscheinungsbild speichern
- [x] Aktionsort dauerhaft speichern
- [x] Teilnehmende und Helfende laden
- [x] Arbeitskreise anlegen und Mitglieder zuordnen
- [x] Aktionsnotizen speichern
- [x] Aufgaben und ToDos speichern
- [x] Dateianhänge dauerhaft speichern
- [x] Aktionsbezogene Materialliste anbinden

## P2 – Aktionsplaner
- [x] Planertage aus dem Aktionszeitraum generieren
- [x] Planerblöcke aus der API laden
- [x] Planerblöcke erstellen, bearbeiten, verschieben und löschen
- [x] Echte Benutzer im Personen-Picker anzeigen
- [x] Arbeitskreiszuordnungen übernehmen
- [x] Teilnehmer- und Helfendenanzahl ermitteln
- [x] Materialbuchungen pro Planerblock speichern
- [x] Materialverfügbarkeit über den gesamten Aktionszeitraum prüfen
- [x] Rezepte dauerhaft mit Planerblöcken verknüpfen

## P2 – Kochbuch und Einkaufslisten
- [x] Rezeptliste aus der Datenbank laden
- [x] Rezepte erstellen, bearbeiten und löschen
- [x] Rezepte für alle Organisationen teilen (lesen und einplanen überall; bearbeiten und löschen nur, wer das Rezept erstellt hat)
- [x] Rezeptbilder speichern
- [x] Zutaten und Zubereitungsschritte speichern
- [x] Zutatenkatalog an das Backend anbinden
- [x] Benutzerdefinierte Zutaten dauerhaft speichern
- [x] Rezept-Einsatzhistorie aus vergangenen Aktionen laden
- [x] Einkaufslisten erstellen und speichern
- [x] Portionsanpassungen und zusätzliche Einkaufsartikel speichern
- [x] Abgehakte Einkaufsartikel organisationsweit synchronisieren
- [x] Einkaufs-Schnellzugriff mit echten Aktionsdaten verbinden

## P2 – QR-Scanner und Schäden
- [x] Material über QR-Code aus der Datenbank abrufen
- [x] QR-Codes Materialien eindeutig zuordnen
- [x] Materialrückgabe dauerhaft speichern
- [x] Materialstatus bei Rückgabe aktualisieren
- [x] Schadensfotos dauerhaft speichern
- [x] Schadensmeldungen organisationsbezogen laden
- [x] Reparaturstatus speichern
- [x] Aktionsbezogene Materialrückgabe anbinden
- [x] Rückgabeverlauf laden und fehlerhafte Einträge korrigieren
- [x] Demo-Daten und Simulationsfunktionen aus dem Produktivmodus entfernen

## P3 – Administration und Stammdaten
- [x] Organisationsdaten nachträglich bearbeiten (Plattformadministration: Name, Slug, Beschreibung und Logo; Laufzeitprüfung noch offen)
- [x] Organisationen archivieren bzw. sperren (reversible Statuswechsel mit serverseitiger Autorisierung und Audit-Einträgen; Laufzeitprüfung noch offen)
- [x] Individuelle Organisationsrollen verwalten (Liste, Neuanlage, Umbenennen, Löschen unzugewiesener Rollen und Mitgliederzuweisung/-entzug; Standard-/Systemrollen geschützt, Audit-Einträge; Laufzeitprüfung noch offen)
- [x] Rollenberechtigungen verwalten (gruppierter Organisationskatalog, direkte Rechte und .all-Hinweise, geschützte Standard-/Systemrollen, transaktionaler Konfliktschutz, Audit-Differenz und Live-Aktualisierung; Laufzeitprüfung und vollständige Durchsetzung aller Katalogrechte in noch offenen Modulen ausstehend)
- [x] Globale Systemeinstellungen speichern (Migration 025, öffentliche Account-Anfragen und Registrierungshinweis mit tatsächlicher Anwendung, getrennte Plattform-Lese-/Schreibrechte, Versionskonfliktschutz und Audit-Log; Laufzeitprüfung noch offen, weitere Betriebsparameter separat spezifizieren)
- [x] Audit-Log im Frontend anzeigen (Plattform-/Organisationsansicht, dedizierte Leserechte, Organisations-/Aktions-/Datumsfilter, Suche, Cursor-Pagination, datensparsame Details; Laufzeitprüfung und historische Zeitzonenbereinigung offen)
- [x] Organisationsadministrations-Startseite fertigstellen (Stammesverwaltung mit Organisationsübersicht, Modulstatus und Verlinkung der Mitgliederverwaltung; Browserprüfung noch offen)
- [x] Stammdatenverwaltung fertigstellen (Lagerortkatalog mit Migration 026 und Materialdialog-Anbindung; Materialvorlagenverwaltung über bestehende API mit Revision und Audit; zentrale benutzerdefinierte Zutatenverwaltung über Kochbuch-API mit Audit, bestehendes 200er-Limit, getrennte Erstell-/Änderungs-/Löschrechte, Konfliktschutz im zentralen Editor und nicht überschreibendes Rezeptlernen; feste Systemkategorien/Status nicht editierbar; Laufzeitprüfung und ggf. erweiterter Stammdatenkatalog separat offen)

### P3 – Qualitätsprüfung und Abnahme
- [x] Statische Sicherheits- und Paritätsprüfung aller acht Administrationsaufgaben; Korrekturen und Regressionstests siehe [Prüfbericht](docs/p3-quality-review.md).
- [ ] Produktions-Build, vollständige Testsuite, MariaDB-Integration und Browserabnahme (einschließlich negativer Mandanten-/Rollen- und Parallelzugriffstests).
- [ ] Ereignisbezogene Leserechte für alle Live-Kanäle sowie vollständige Durchsetzung sämtlicher Katalogberechtigungen in den jeweiligen Fachmodulen verifizieren.

## P3 – Inventur und Dashboard
- [x] Materialbestände prüfen und abgleichen
- [x] Dashboard mit tatsächlichen Kennzahlen füllen
- [x] Kommende Aktionen auf dem Dashboard anzeigen
- [ ] (ZURÜCKGESTELLT) Inventurübersicht implementieren 
- [ ] (ZURÜCKGESTELLT) Inventursitzungen starten und abschließen
- [ ] (ZURÜCKGESTELLT) Inventurhistorie speichern
- [ ] Offene Schäden und Materialengpässe anzeigen,


## P1 - Aktionen und Zugriffsrechte
- [ ] Nach erstellen von Aktionen soll diese nicht geöffnet werden
- [ ] Helfende müssen durch Ersteller aktion zugewiesen werden, Aktionsersteller ist automatisch im AK-Leitung
- [ ] Sofern keine weiter aktionsleitung definiert ist, kann der ersteller sich nicht aus dem projekt ziehen.
- [ ] AK-Leitung wird in jeder Aktion fest eingebaut und erhält rechte zum hinzugfügen und entfernen von Personen aus der Aktion (aus den AK's)
- [ ] Personen in AK-Leitung haben vollen zugriff auf die Teilnehmerliste, Personen die nicht teil der AK-Leitung sind, dürfen nur einen ausschnitt der Teilnehmerliste sehen.
- [ ] Personen berechtigungen innerhalb der Aktion managen durch AK-Leitung, losgelöst von den bestehen den berechtigungnen. 
- [ ] Generelle AK-Berechtigungen sollen abgeschafft werden, außer bei AK-Leitung! 

## P4 - Fixes bestehender Features
- Im Planer müssen uploads erlaubt werden und funktionieren
- [x] Backend-Parität für neue Aktionsfarben (`yellow`, `cosmos`, `ember`, `holo`) nachziehen:
  - `backend/DTOs/Action/ActionDtos.cs` (Farb-Allowlist in `ActionValidation` um `"yellow"`, `"cosmos"`, `"ember"`, `"holo"` erweitern)
  - Neue SQL-Migration für das `ck_action_color` `CHECK`-Constraint in `backend/sql/migrations/014_actions.sql` anlegen (bisher nur `'indigo', 'mint', 'amber', 'blue', 'rose'`)


## Security Audit & Hardening

Quelle: Security-Checkliste aus dem bereitgestellten Instagram-Reel, ergänzt um projektspezifische Prüfungen. Offene Punkte sind Prüfaufträge, keine bestätigten Schwachstellen. P0 vor weiteren Feature-Erweiterungen prüfen. Bestehende Schutzmaßnahmen zuerst verifizieren; keine Doppelimplementierungen.

### P0 – Kritische Sicherheitsprüfungen
- [ ] SEC-001 – Secrets: API-Keys ausschließlich serverseitig halten; Frontend-Bundles und Git-Historie prüfen; kompromittierte Zugangsdaten bei Bedarf koordiniert rotieren.
- [ ] SEC-002 – HTTPS: HTTP-Weiterleitung, TLS-Konfiguration und verschlüsselte Verbindungen prüfen.
- [ ] SEC-003 – Eingabevalidierung: Datentypen, Wertebereiche und manipulierte API-Anfragen serverseitig validieren.
- [ ] SEC-004 – XSS und SSTI (Server-side Templates injection): Benutzereingaben, Notizen, Beschreibungen und HTML-Rendering auf sichere Ausgabe prüfen.
- [ ] SEC-005 – Authentifizierung und Autorisierung: administrative und fachliche API-Endpunkte serverseitig absichern; unberechtigte Direktaufrufe testen.
- [ ] SEC-006 – SQL-Injection: Datenbankabfragen auf Parametrisierung und sichere dynamische SQL-Bestandteile prüfen.
- [ ] SEC-009 – Sessions und Cookies: HttpOnly, Secure und SameSite sowie Session-Verhalten prüfen.
- [ ] SEC-011 – Datei-Uploads: erlaubte Typen, Größenlimits, tatsächliche Dateiinhalte und Ablehnung unzulässiger Dateien prüfen.
- [ ] SEC-014 – Öffentliche Ressourcen: Konfigurationen, Backups, interne Verzeichnisse und Entwicklungsendpunkte gegen öffentlichen Zugriff absichern.
- [ ] SEC-016 – Mandantentrennung: bestehende organisationsübergreifende Berechtigungstests erneut ausführen und Abdeckung prüfen.
- [ ] SEC-017 – IDOR: objektbezogene Zugriffsprüfungen bei manipulierten IDs organisationsübergreifend testen.
- [ ] SEC-018 – Archivierte bzw. gesperrte Organisationen: Zugriffe und Lifecycle-Berechtigungen prüfen.
- [ ] SEC-019 – Planer-Dateianhänge: Upload, Download und Löschen auf Organisations- und Objektberechtigungen prüfen.
- [ ] SEC-020 – CSRF: Schutz zustandsändernder Requests entsprechend dem Authentifizierungsverfahren prüfen.

### P1 – Hardening und Qualitätssicherung
- [ ] SEC-007 – Rate Limiting: API und Login gegen übermäßige Anfragen und Brute Force absichern; HTTP 429 testen.
- [ ] SEC-008 – CORS: Origins, Methoden und Header auf notwendige Freigaben begrenzen.
- [ ] SEC-012 – Produktionskonfiguration: Debug-Ausgaben und öffentliche Stacktraces verhindern; interne Fehler sicher protokollieren.
- [ ] SEC-013 – Abhängigkeiten: npm- und NuGet-Pakete auf bekannte Schwachstellen prüfen und betroffene Pakete gezielt aktualisieren.
- [ ] SEC-021 – MariaDB: Rechte des Anwendungsbenutzers nach Least Privilege prüfen.
- [ ] SEC-022 – Nginx: CSP und weitere Security-Header auf Wirksamkeit und Anwendungskompatibilität prüfen.
- [ ] SEC-023 – Infrastruktur: offene Ports, Firewall und öffentlich erreichbare Dienste prüfen.
- [ ] SEC-024 – Audit-Logging: sicherheitsrelevante Aktionen nachvollziehbar und ohne Secrets protokollieren.
- [ ] SEC-025 – CI/CD: automatisierte Security- und Dependency-Checks in GitHub Actions integrieren.
- [ ] SEC-026 – Backups: Wiederherstellung in isolierter Umgebung testen.
- [ ] SEC-015 – Abschlussaudit: Authentifizierung, Berechtigungen, Datenbankzugriffe, Uploads und Security-Header unabhängig überprüfen; Befunde und Fixes dokumentieren.

### Zurückgestellt – nur nach ausdrücklicher Freigabe
- [ ] SEC-010 (P1) – Passwort-Reset: Ablaufzeit, Einmalverwendung und Ablehnung ungültiger Tokens prüfen. Keine Weiterentwicklung oder Aktivierung der E-Mail-Wiederherstellung ohne Freigabe.
- [ ] SEC-027 (P2) – 2FA und Recovery-Codes: vorhandene Implementierung nach Freigabe prüfen und gegebenenfalls aktivieren; bis dahin `Auth:EnableTwoFactor=false` unverändert lassen.

### P0/P1 – Sicherheitsdokumentation und Release-Freigabe
- [ ] SEC-028 (P0) – Security Rules: `docs/security/security-rules.md` erstellen; Eingabevalidierung, Passwort- und Secret-Handling, Brute-Force-Schutz, HTTPS und Sicherheitsupdates verbindlich dokumentieren. Bestehende technische SEC-Aufgaben referenzieren.
- [ ] SEC-029 (P0) – Login Rules: `docs/security/login-rules.md` erstellen; Rollen- und Berechtigungsmatrix, Organisations- und Modulzugriffe, administrative Rechte, Session-Laufzeiten und Inaktivitätsregeln dokumentieren. Grenzwerte begründen und abstimmen.
- [ ] SEC-030 (P0) – Data Rules: `docs/security/data-rules.md` erstellen; personenbezogene Daten, Verarbeitungszwecke, Aufbewahrung und Löschung, Verschlüsselung bei Übertragung und Speicherung, Datenminimierung und DSGVO-Anforderungen dokumentieren; offene rechtliche Entscheidungen kennzeichnen.
- [ ] SEC-031 (P0) – Threat Map: `docs/security/threat-map.md` erstellen; Architektur, Datenflüsse, Vertrauensgrenzen, Login, Registrierung, API, Uploads, Administration und Mandantentrennung erfassen; Risiken nach Wahrscheinlichkeit und Auswirkung bewerten, Schutzmaßnahmen zuordnen und autorisierte Sicherheitstests sowie Restrisiken dokumentieren.
- [ ] SEC-032 (P1) – Launch Checklist: `docs/security/launch-checklist.md` erstellen; Sicherheitsregeln, Authentifizierung, Berechtigungen, Verschlüsselung, Bedrohungsmodell und Testergebnisse vor künftigen Produktionsfreigaben prüfen; kritische Befunde beheben und technische sowie projektverantwortliche Freigabe dokumentieren.

Die Dokumente unterscheiden nachgewiesenen Ist-Stand, Soll-Regeln und offene Entscheidungen. SEC-028 bis SEC-031 bilden die Grundlage für SEC-032; technische Umsetzung und Tests bleiben in den bestehenden SEC-Aufgaben. 2FA, SMTP und E-Mail-bezogene Weiterentwicklung bleiben zurückgestellt. Keine Secrets oder personenbezogenen Echtdaten in die Dokumentation aufnehmen.

### Arbeitsaufteilung und Abnahme
- Agent 1: Authentifizierung, Sessions, Rollen, Mandantentrennung.
- Agent 2: API, Validierung, SQL-Injection, Rate Limiting.
- Agent 3: Frontend, XSS, CORS, CSRF.
- Agent 4: Uploads, Dateizugriffe und Datenschutz.
- Agent 5: Server, Nginx, TLS, MariaDB und Backups.
- Agent 6: Secrets, Git-Historie, Abhängigkeiten und CI/CD.
- Review-Agent: unabhängige Prüfung der Ergebnisse und Abschlussaudit.

Definition of Done: Ist-Stand und Befund dokumentiert; erforderliche Korrektur umgesetzt; positive und negative Sicherheitstests bestanden; unabhängiges Review und Regressionstests durchgeführt; AGENTS.md und bei UI-Änderungen docs/design-language.md eingehalten; Änderungen dokumentiert und nach Freigabe in Git übernommen. Bereits vorhandene Schutzmaßnahmen können nach belegter Prüfung ohne Codeänderung abgenommen werden.

## P0 - QR-Scanner & Schadensmeldungen Flow erstellen und umsetzen. @benni

# P1 – Stammes- und Toolverwaltung
## P1.1 – Stammesverwaltung
- [ ] Bestehende Verwaltungsbereiche hinsichtlich ihrer Zuständigkeiten überprüfen und neu strukturieren.
- [ ] Stammesdaten und Organisationseinstellungen zusammenführen.
- [ ] Mitgliederverwaltung und Account-Anfragen sinnvoll gruppieren.
- [ ] Rollen- und Berechtigungsverwaltung zusammenführen.
- [ ] Stammdatenverwaltung übersichtlich strukturieren.
- [ ] Organisationsbezogenes Audit-Log integrieren.
- [ ] Aktuell ausgewählte Organisation eindeutig kenntlich machen.
## P1.2 – Toolverwaltung
- [ ] Globale Systemeinstellungen strukturieren.
- [ ] Plattformbranding, Logo und Favicon zentral verwalten.
- [ ] Stammesverwaltung auf Plattformebene in „Organisationsverwaltung“ umbenennen, um Verwechslungen zu vermeiden.
- [ ] Plattformweite Benutzerverwaltung strukturieren.
- [ ] Account- und Organisationsanfragen sinnvoll gruppieren.
- [ ] Globale Inhaltsverwaltung überprüfen und strukturieren.
- [ ] Plattformweites Audit-Log integrieren.
## P1.3 – Übergreifende Anforderungen
- [ ] Zuständigkeiten und Berechtigungen beider Verwaltungsbereiche eindeutig voneinander abgrenzen.
- [ ] Doppelte Funktionen identifizieren und auf ihre Notwendigkeit überprüfen.
- [ ] Navigation, Tabs und Seitenstruktur vereinheitlichen.
- [ ] Frontend, Backend und Berechtigungsprüfungen abgleichen.
- [ ] Bestehende Funktionen durch Regressionstests absichern.
- [ ] Kompatibilität mit P2 – Sicherheit 2.0 sicherstellen.


## P2 – Sicherheit 2.0
- [x] Datenschutz- und Sicherheitshinweis: Verpflichtende Kenntnisnahme der Datenschutz- und Vertraulichkeitspflichten durch Plattform- und Organisationsadministratoren bei erstmaliger Rollenzuweisung sowie bei Änderungen des Hinweises.
- [x] Organisationsübergreifende Zugriffswarnung: Warnmodal für Plattformadministratoren beim Zugriff auf Organisationen außerhalb ihrer persönlichen Zuweisung.
- [x] Verpflichtende Zugriffsbegründung: Angabe eines nachvollziehbaren dienstlichen Grundes vor der Zugriffsfreigabe.
- [x] Temporäre Zugriffsfreigabe: Zeitlich begrenzter, organisationsbezogener Zugriff mit serverseitiger Berechtigungsprüfung.
- [x] Erweitertes Audit-Logging: Protokollierung organisationsübergreifender Zugriffe sowie durchgeführter Lese-, Änderungs- und Löschvorgänge.
- [x] Benachrichtigung: Automatische systeminterne Benachrichtigung der zuständigen Organisationsadministratoren über organisationsfremde administrative Zugriffe einschließlich Zugriffsgrund und Zeitpunkt.
- [x] Zugriffshistorie: Organisationsbezogene Einsicht in die protokollierten administrativen Aktivitäten.
- [x] Datenschutzgerechte Protokollierung: Festlegung von Aufbewahrungsfristen, Einsichtsberechtigungen und Schutz vor nachträglicher Manipulation.
  - Hinweistext und Aufbewahrungsfristen müssen noch datenschutzrechtlich geprüft werden.
- [x] Sicherheits- und Regressionstests: Überprüfung der Berechtigungsgrenzen, Zugriffsfreigaben, Protokollierung und Benachrichtigungen.