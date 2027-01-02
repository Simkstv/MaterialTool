# Backlog

Nur offene und zurückgestellte Punkte. Erledigtes steht in der Git-Historie dieser Datei.

## Zurückgestellt – nicht weiter bearbeiten
- Zwei-Faktor-Authentifizierung und Recovery-Codes: Code und Migration `011` vorhanden; `Auth:EnableTwoFactor=false` bleibt unverändert. Nicht als erledigt gewertet.
- E-Mail-Änderung/-Verifizierung, E-Mail-Versand/SMTP und Passwort-Wiederherstellung per E-Mail: vorhandene Implementierungen unverändert lassen; keine weitere Entwicklung, Aktivierung oder Konfigurationsänderung ohne ausdrückliche Freigabe.

## Entscheidungen und Handgriffe des Betreibers
- [ ] **Dringend:** SSH-Schlüssel `MaterialTool` austauschen. Der private Schlüssel steht seit Commit `a947c35` in der Historie von `main`, das Entfernen in `273936d` macht ihn nicht ungültig. Öffentlichen Teil auf allen Servern und bei GitHub entfernen, neuen Schlüssel erzeugen.
- [ ] Datenschutz: sieben offene Entscheidungen in [data-rules.md](security/data-rules.md#5-offene-entscheidungen), vor allem Kontolöschung (Name und E-Mail bleiben bisher gespeichert) und Löschfrist für archivierte Inhalte.

## P0 – QR-Scanner & Schadensmeldungen
- [ ] Flow erstellen und umsetzen. @benni

## P1 – Stammes- und Toolverwaltung
- [ ] Doppelte Funktionen identifizieren und auf ihre Notwendigkeit überprüfen.

## P3 – Administration und Stammdaten
- [ ] Produktions-Build, vollständige Testsuite, MariaDB-Integration und Browserabnahme (einschließlich negativer Mandanten-/Rollen- und Parallelzugriffstests).
- [ ] Ereignisbezogene Leserechte für alle Live-Kanäle sowie vollständige Durchsetzung sämtlicher Katalogberechtigungen in den jeweiligen Fachmodulen verifizieren.
- [ ] Laufzeitprüfung der Administration: Organisationsdaten, Archivieren/Sperren, Organisationsrollen, Rollenberechtigungen, Systemeinstellungen, Audit-Log, Startseite der Stammesverwaltung und Stammdaten.
- [ ] Audit-Log: historische Zeitzonen bereinigen.
- [ ] Weitere Betriebsparameter für die globalen Systemeinstellungen spezifizieren.
- [ ] Erweiterten Stammdatenkatalog bei Bedarf festlegen.

## P3 – Inventur und Dashboard
- [ ] (ZURÜCKGESTELLT) Inventurübersicht implementieren
- [ ] (ZURÜCKGESTELLT) Inventursitzungen starten und abschließen
- [ ] (ZURÜCKGESTELLT) Inventurhistorie speichern
- [ ] Offene Schäden und Materialengpässe anzeigen (Ort klären: Die Dashboard-Seite gibt es nicht mehr, `/dashboard` leitet auf die Startseite weiter.)

## P4 - Fixes bestehender Features
- [ ] Planer: Uploads und Links schon beim Anlegen eines Blocks erlauben. Bisher geht das erst bei gespeicherten Blöcken.

## P2 – Sicherheit 2.0
- [ ] Hinweistext und Aufbewahrungsfristen datenschutzrechtlich prüfen.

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
