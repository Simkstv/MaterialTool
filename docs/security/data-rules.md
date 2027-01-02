# Data Rules – Umgang mit Daten (SEC-030)

Stand: 2027-01-02. Grundlage: Datenbankschema bis Migration 049 und Quellcode. Technische Bestandsaufnahme, keine Rechtsberatung.

Kennzeichnung: **Ist** = im Code belegt, **Regel** = verbindliches Soll, **Offen** = Entscheidung des Betreibers nötig.

## 1. Gespeicherte personenbezogene Daten (Ist)

| Daten | Ort | Zweck |
| --- | --- | --- |
| Vorname, Nachname, E-Mail, Passwort-Hash, letzte Anmeldung | `users` | Konto und Anmeldung |
| Name, E-Mail, Passwort-Hash, Organisationswunsch | `account_requests` | Registrierung prüfen |
| Mitgliedschaft, Rollen | `organization_members`, `organization_member_roles` | Berechtigungen |
| Teilnehmende und Arbeitskreise einer Aktion | `actions.participants_json`, `action_workgroup_members`, `action_planner_block_people` | Aktionsplanung |
| Freitexte, Fotos, Dateien | Notizen, Planer, Logbuch, Schäden, Anhänge | Planung und Materialpflege; können Angaben über Dritte enthalten |
| Handelnde Person, Aktion, Ziel, Zeitpunkt | `audit_logs` | Nachvollziehbarkeit |
| IP-Adresse fehlgeschlagener Anmeldungen | `audit_logs.details` | Missbrauchserkennung |
| Grund und Dauer eines Zugriffs auf fremde Organisationen | `organization_access_grants` | Kontrolle der Tool-Admins |

Browser-Speicher: [cookies.md](../cookies.md).

## 2. Empfänger außerhalb der Anwendung (Ist)

| Empfänger | Auslöser | Übermittelt |
| --- | --- | --- |
| `photon.komoot.io` | Ortssuche, über den Server | Suchtext, IP des Servers |
| Verlinkte Webseiten | Titelabruf beim Einfügen eines Links, über den Server | Adresse des Links, IP des Servers |
| Google Drive | Vorschaubild eines Google-Links, direkt im Browser | IP und Browserdaten der Person |

## 3. Aufbewahrung und Löschung

| Daten | Ist | Status |
| --- | --- | --- |
| IP fehlgeschlagener Anmeldungen | nach 30 Tagen gelöscht | Frist rechtlich bestätigen |
| Zugriffe auf fremde Organisationen | nach 12 Monaten gelöscht, vorher durch Trigger geschützt | Frist rechtlich bestätigen |
| Übrige Protokolleinträge | unbegrenzt | **Offen** |
| Gelöschtes Konto | deaktiviert, Passwort-Hash und Mitgliedschaften entfernt; **Name und E-Mail bleiben** | **Offen**, siehe 5.1 |
| Entschiedene Kontoanfragen | Passwort-Hash geleert, Name und E-Mail bleiben | **Offen** |
| Gelöschte Notizen, Blöcke, Anhänge, Fotos | nur archiviert, Inhalt bleibt in der Datenbank | **Offen**, siehe 5.2 |
| Datenbanksicherungen | nicht im Repository geregelt | **Offen** |

## 4. Verbindliche Regeln

1. **Datenminimierung:** Ein neues Personenfeld braucht einen benannten Zweck und eine Löschregel in Abschnitt 3, bevor die Migration entsteht.
2. **Keine besonderen Kategorien:** Gesundheitsdaten, Allergien einzelner Personen und Ähnliches gehören nicht in Freitexte oder Anhänge. Die Anwendung ist dafür nicht ausgelegt.
3. **Minderjährige:** Zu Teilnehmenden nur erfassen, was für die Planung nötig ist.
4. **Übertragung:** In Produktion ausschließlich HTTPS. Das Sitzungscookie wird dort nur mit `Secure` gesetzt.
5. **Speicherung:** Passwörter nur als Hash (ASP.NET Core `PasswordHasher`). Dateien und Fotos liegen unverschlüsselt in der Datenbank, der Zugriff auf Server und Sicherungen ist deshalb der maßgebliche Schutz.
6. **Protokolle:** Keine Passwörter, Codes, Tokens, Suchbegriffe oder gelesenen Inhalte.
7. **Externe Dienste:** Jeder neue Empfänger wird zuerst in Abschnitt 2 und in der Datenschutzerklärung eingetragen.
8. **Entwicklung:** Keine Echtdaten in Testdatenbanken, Fehlerberichten oder Dokumentation.

## 5. Offene Entscheidungen

1. **Kontolöschung:** Sollen Name und E-Mail beim Löschen unumkehrbar anonymisiert werden? Empfehlung: ja, mit Anzeige „Gelöschtes Konto“ in alten Einträgen.
2. **Archivierte Inhalte:** Nach welcher Frist werden sie endgültig gelöscht? Empfehlung: eine feste Frist mit Löschlauf wie bei den IP-Adressen.
3. **Allgemeines Protokoll:** Welche Frist gilt?
4. **Verschlüsselung ruhender Daten:** Sind Datenträger und Sicherungen des Servers verschlüsselt?
5. **Google-Vorschaubilder:** Weglassen, erst auf Klick laden oder beibehalten und in der Datenschutzerklärung nennen?
6. **Betroffenenrechte:** Auskunft und Export gibt es nicht als Funktion. Wer bearbeitet Anfragen, und wie?
7. **Rechtliche Prüfung:** Rechtsgrundlagen je Zweck, Verzeichnis der Verarbeitungstätigkeiten, Auftragsverarbeitung mit dem Hoster, Admin-Hinweis sowie die Fristen von 30 Tagen und 12 Monaten.
