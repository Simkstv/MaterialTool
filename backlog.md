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
- [ ] Materialcontainer und verschachtelte Materialien anbinden (DB/API-Basis vorhanden; in der Materialliste bewusst auf Einzelmaterial beschränkt, Gruppen nur auf `/material/gruppen`)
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
- [ ] Organisationsdaten nachträglich bearbeiten
- [ ] Organisationen archivieren bzw. sperren
- [ ] Individuelle Organisationsrollen verwalten
- [ ] Rollenberechtigungen verwalten
- [ ] Globale Systemeinstellungen speichern
- [ ] Audit-Log im Frontend anzeigen
- [ ] Organisationsadministrations-Startseite fertigstellen
- [ ] Stammdatenverwaltung fertigstellen

## P3 – Inventur und Dashboard
- [ ] Inventurübersicht implementieren
- [ ] Inventursitzungen starten und abschließen
- [ ] Materialbestände prüfen und abgleichen
- [ ] Inventurhistorie speichern
- [ ] Dashboard mit tatsächlichen Kennzahlen füllen
- [ ] Kommende Aktionen auf dem Dashboard anzeigen
- [ ] Offene Schäden und Materialengpässe anzeigen


## P4 - Fixes bestehender Features
- Im Planer müssen uploads erlaubt werden und funktionieren 