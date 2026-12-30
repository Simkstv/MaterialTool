-- Program data and legal texts, editable by platform administrators.
-- Legal texts use the light markup documented in app/lib/legalMarkup.ts.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS platform_program_data (
    id TINYINT UNSIGNED NOT NULL,
    program_name VARCHAR(60) NOT NULL,
    program_description VARCHAR(200) NOT NULL DEFAULT '',
    program_version VARCHAR(40) NOT NULL DEFAULT '',
    program_developer VARCHAR(120) NOT NULL DEFAULT '',
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_platform_program_data_singleton CHECK (id = 1),
    CONSTRAINT ck_platform_program_data_revision CHECK (revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_program_data (id, program_name, program_description, program_version, program_developer)
VALUES (1, 'VatiPlani', 'Materialverwaltung für Pfadfinder', 'dev_0.5.1', 'DPSG Stamm Don Bosco Berlin')
ON DUPLICATE KEY UPDATE id = id;

CREATE TABLE IF NOT EXISTS platform_legal_documents (
    document_key VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    body MEDIUMTEXT NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (document_key),
    CONSTRAINT ck_platform_legal_document_key CHECK (document_key IN ('datenschutz', 'nutzungsbedingungen', 'impressum')),
    CONSTRAINT ck_platform_legal_document_revision CHECK (revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing texts are never overwritten when the migration runs again.
INSERT INTO platform_legal_documents (document_key, body) VALUES
('datenschutz', '> Vorläufiger Entwurf – {Programmname} befindet sich derzeit in der Entwicklung.

## 1. Verantwortlicher

Verantwortlich für die Verarbeitung personenbezogener Daten ist:

[Name des rechtlichen Betreibers]
[Straße und Hausnummer]
[Postleitzahl und Ort]
E-Mail: [Kontaktadresse]

## 2. Zweck der Anwendung

{Programmname} dient der Organisation von Pfadfindergruppen, insbesondere der Planung von Aktionen, der Verwaltung von Materialien und Lagerbeständen sowie der Durchführung von Inventuren.

## 3. Verarbeitung personenbezogener Daten

Im Rahmen der vorgesehenen Funktionen können folgende personenbezogene Daten verarbeitet werden:

- Vor- und Nachname
- E-Mail-Adresse
- Gruppen- oder Stammeszugehörigkeit
- Benutzerrollen und Berechtigungen
- Profilbild
- Passwort-Hash
- Anmelde- und Änderungszeitpunkte
- Technische Verbindungsdaten

Die Verarbeitung dient insbesondere der Bereitstellung der Anwendung, der Benutzerverwaltung und der Gewährleistung der Systemsicherheit.

## 4. Rechtsgrundlagen

[Rechtsgrundlagen für die jeweiligen Verarbeitungszwecke ergänzen.]

## 5. Registrierung und Benutzerkonto

Für die Nutzung geschützter Funktionen ist ein Benutzerkonto erforderlich. Die Registrierung erfolgt über eine Account-Anfrage, die durch berechtigte Personen geprüft und freigegeben werden kann.

## 6. Cookies und Authentifizierung

Für die Anmeldung sind technisch erforderliche Authentifizierungs-Cookies vorgesehen. Diese dienen der Aufrechterhaltung der Benutzersitzung.

[Cookie-Namen, Speicherdauer und gegebenenfalls weitere eingesetzte Technologien ergänzen.]

## 7. Hosting und Datenweitergabe

[Hosting-Anbieter, Serverstandort, Empfänger, E-Mail-Dienstleister und gegebenenfalls Drittlandübermittlungen ergänzen.]

## 8. Speicherdauer

Personenbezogene Daten sollen nur so lange gespeichert werden, wie dies für den jeweiligen Verarbeitungszweck erforderlich ist oder gesetzliche Aufbewahrungspflichten bestehen.

IP-Adressen fehlgeschlagener Anmeldeversuche werden zum Schutz vor Missbrauch protokolliert und nach 30 Tagen automatisch gelöscht.

[Weitere Löschfristen und Kriterien ergänzen.]

## 9. Datensicherheit

Zum Schutz personenbezogener Daten sind unter anderem verschlüsselte Verbindungen, sichere Passwort-Hashes sowie ein rollenbasiertes Berechtigungssystem vorgesehen.

## 10. Rechte betroffener Personen

Nach Maßgabe der anwendbaren Datenschutzvorschriften bestehen insbesondere folgende Rechte:

- Recht auf Auskunft
- Recht auf Berichtigung
- Recht auf Löschung
- Recht auf Einschränkung der Verarbeitung
- Recht auf Datenübertragbarkeit
- Recht auf Widerspruch
- Recht auf Widerruf erteilter Einwilligungen
- Beschwerderecht bei der zuständigen Aufsicht

[Zuständige Datenschutzaufsicht und gegebenenfalls Datenschutzbeauftragte ergänzen.]

## 11. Kontakt

Bei Fragen zum Datenschutz kannst du dich an folgende Kontaktadresse wenden:

[Datenschutz-Kontaktadresse]

Version 0.1 · Entwicklungsentwurf'),
('nutzungsbedingungen', '> Vorläufiger Entwurf – {Programmname} befindet sich derzeit in der Entwicklung.

## 1. Geltungsbereich

Diese Nutzungsbedingungen regeln die Verwendung der digitalen Organisationsplattform {Programmname} durch registrierte Benutzer.

## 2. Zweck der Plattform

{Programmname} dient der Unterstützung organisatorischer Aufgaben innerhalb von Pfadfindergruppen.

Die Plattform umfasst insbesondere folgende Funktionsbereiche:

- Aktions- und Lagerplanung
- Kochbuch und Rezeptverwaltung
- Materialverwaltung
- Lagerverwaltung
- QR-Code-basierte Materialerfassung
- Schadensmeldungen
- Inventur
- Stammdatenverwaltung

## 3. Registrierung und Benutzerkonto

Die Nutzung geschützter Funktionen setzt ein persönliches Benutzerkonto voraus.

Account-Anfragen können durch berechtigte Administratoren geprüft und freigegeben werden. Benutzer sind verpflichtet, bei der Registrierung zutreffende Angaben zu machen.

Zugangsdaten sind vertraulich zu behandeln und dürfen nicht an unberechtigte Personen weitergegeben werden.

## 4. Rollen und Berechtigungen

Der Zugriff auf einzelne Funktionen und Daten richtet sich nach den zugewiesenen Rollen und Berechtigungen.

Benutzer dürfen ausschließlich auf Informationen und Funktionen zugreifen, für die sie autorisiert sind.

## 5. Pflichten der Benutzer

Benutzer verpflichten sich insbesondere:

- Die Plattform bestimmungsgemäß zu verwenden.
- Informationen korrekt und sorgfältig einzutragen.
- Die Rechte anderer Personen zu respektieren.
- Vertrauliche Informationen zu schützen.
- Keine rechtswidrigen Inhalte einzustellen.
- Keine Sicherheitsmechanismen zu umgehen.
- Technische Störungen und Missbrauch zu melden.

## 6. Materialverwaltung

Eintragungen zu Materialbeständen, Ausleihen, Reservierungen und Schäden sind sorgfältig und nach bestem Wissen vorzunehmen.

Die digitale Materialverwaltung ersetzt nicht die tatsächliche Kontrolle des Materials und seines Zustands.

## 7. Verfügbarkeit

Aufgrund von Wartungsarbeiten, technischen Störungen oder Weiterentwicklungen kann die Plattform zeitweise eingeschränkt oder nicht verfügbar sein.

## 8. Haftung

Für die Haftung gelten die anwendbaren gesetzlichen Vorschriften.

## 9. Sperrung und Beendigung des Benutzerkontos

Bei schwerwiegenden Verstößen gegen die Nutzungsbedingungen oder bei Sicherheitsrisiken kann der Zugang unter Berücksichtigung der berechtigten Interessen der Beteiligten eingeschränkt oder gesperrt werden.

Benutzer können sich bezüglich der Beendigung ihres Benutzerkontos an die zuständige Administration wenden.

## 10. Datenschutz

Informationen zur Verarbeitung personenbezogener Daten findest du in unserer [Datenschutzerklärung](/rechtliches/datenschutz).

## 11. Änderungen der Nutzungsbedingungen

Die Nutzungsbedingungen können im Rahmen der Weiterentwicklung von {Programmname} angepasst werden. Änderungen erfolgen unter Beachtung der gesetzlichen Anforderungen.

## 12. Kontakt

Bei Fragen zur Nutzung von {Programmname} wende dich bitte an die zuständige Administration.

E-Mail: [Kontaktadresse]

Version 0.1 · Entwicklungsentwurf'),
('impressum', '> Vorläufiger Entwurf – Bitte die Angaben in eckigen Klammern ergänzen.

## Diensteanbieter

[Name des rechtlichen Betreibers]
[Straße und Hausnummer]
[Postleitzahl und Ort]

## Vertreten durch

[Vor- und Nachname der vertretungsberechtigten Person]

## Kontakt

E-Mail: [Kontaktadresse]
Telefon: [Telefonnummer]

## Registereintrag

[Registergericht und Registernummer ergänzen oder Abschnitt entfernen.]

## Redaktionell verantwortlich

[Vor- und Nachname, Anschrift oder Abschnitt entfernen.]')
ON DUPLICATE KEY UPDATE document_key = VALUES(document_key);
