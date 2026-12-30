# P3 – Qualitäts- und Sicherheitsprüfung

Stand: 30.12.2026. Statischer Review des P3-Implementierungsstands auf Basis der acht Backlog-Aufgaben. Kein Penetrationstest oder Produktionsfreigabe.

| Aufgabe | Befund und Korrektur |
| --- | --- |
| Organisationsdaten | Globales Leserecht Organization.view / Organization.all in Liste und Logo berücksichtigt; Schreibrechte bleiben auf die Systemrolle PlatformAdmin begrenzt. Erwarteter Name, Slug und Beschreibung verhindern unbeabsichtigtes Überschreiben. Module erhalten ebenfalls einen erwarteten Zustand. |
| Archivieren/Sperren | Statuskonflikt bereits abgesichert. Account-Anträge sperren jetzt die aktive Organisationszeile; Freigabe und Ablehnung serialisieren mit administrativen Rollenänderungen. Gepufferte Live-Ereignisse prüfen den Modulstatus vor Zustellung. |
| Individuelle Rollen | Mandantenbindung, Schutz der Systemrollen, aktive Mitgliederzuweisung und Löschsperren geprüft; Backend-ProblemDetails im Editor anzeigen. |
| Rollenberechtigungen | Organisationskatalog, transaktionaler Soll-/Ist-Vergleich und Audit-Differenz vorhanden. Dialog während Speicherung schützen. Änderungen und Verbindungswechsel lösen Benutzeraktualisierung aus. |
| Globale Einstellungen | Getrennte Plattformrechte, Singleton, Revision und Registrierungssperre geprüft. Öffentlicher Endpunkt bleibt auf Registrierungsdaten beschränkt. |
| Audit-Log | Server-Scope und Detailprojektion geprüft. Bei 401/403 in Liste, Filtern oder Details lokale Audit-Daten verwerfen. Historische Zeitstempel ohne Zone bleiben unverändert. |
| Administrationsstartseite | Berechtigungsgefilterte Navigation beibehalten, Einstieg zu Stammdaten ergänzt. |
| Stammdaten | Lagerorte bleiben Vorschläge mit Revision und Archiv. Vorlagen verwenden bestehende Fachrechte. Zutatenerstellung, Änderung und Löschung benötigen das jeweilige Fachrecht; zentraler Editor sendet erwarteten Datensatz/Zeitstempel. Rezeptlernen überschreibt vorhandene Katalogwerte nicht. |

## API-Kompatibilität

Organisationsdetails-PUT erwartet jetzt zusätzlich `expected` (name, slug, description); Modul-PUT erwartet `{ settings, expected }`. Frontend und Backend gemeinsam deployen. Alte Clients ohne Snapshot können nicht mehr schreiben. Der bisherige Zutaten-Upsert bleibt kompatibel, prüft aber je nach Existenz das genaue Recht. Alte Zutaten-Löschaufrufe ohne erwarteten Zeitstempel bleiben möglich. Der zentrale Editor sendet ihn. Das 200er-Limit bleibt bestehen. Logoänderungen bleiben last-write-wins.

## Prüfgrenzen und nächste Abnahme

- Regressionstests für API-Verträge, Zugriffskontrolle und statische Backend-Invarianten ergänzt. Quelltextassertionen ersetzen keine Integrationstests.
- Keine neue Migration; bestehende Tabellen, Fremdschlüssel und Mandantenfilter werden weiterverwendet.
- Vollständige Builds, MariaDB-Integration (insbesondere parallele Transaktionen), Browserabnahme, vollständige Testausführung und reale Abfragepläne stehen aus.
- Ereignisbezogene Leserechte über alle Fachkanäle, Rollenentzug bei unterbrochenen Verbindungen sowie vollständige Durchsetzung der Katalogrechte in allen Fachmodulen separat im laufenden System prüfen.
- Negative Tests mit zwei Organisationen und getrennten Lese-/Schreibrechten, Sperren während Account-Anfrage, paralleles Speichern und Audit ohne Zugriff gehören zur Abnahme.
