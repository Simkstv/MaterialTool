# Sicherheit 2.0 – Design

Status: Ansatz und Design am 2027-01-01 freigegeben (Variante A). Grundlage: `docs/backlog.md`, Abschnitt „P2 – Sicherheit 2.0“.

## Ziel

Organisationen sollen sich darauf verlassen können, dass niemand unbemerkt und ohne Grund in ihre Daten schaut. (Lesart des Entwurfs, nicht wörtlich vom Auftraggeber.)

## Ist-Stand

- Tool-Admins (`PlatformAdmin`) erreichen ohne Mitgliedschaft Daten, Module, Mitglieder und Protokoll jeder aktiven Organisation. Aktionen, Material und Kochbuch verlangen eine aktive Mitgliedschaft.
- Ein Tool-Admin kann sich selbst als Mitglied oder Organisations-Admin eintragen.
- Globale Benutzerverwaltung und globales Protokoll zeigen Daten fremder Organisationen.
- Änderungen werden protokolliert, reine Lesezugriffe nicht. Laut README hat das Datenbankkonto der App `UPDATE` und `DELETE`.

## Ansätze

- **A – Selbstfreigabe mit Begründung (gewählt):** sofortiger Zugriff, Benachrichtigung der Organisations-Admins. Funktioniert auch, wenn dort niemand erreichbar ist; beruht auf Nachvollziehbarkeit statt Zustimmung.
- **B – Vorherige Zustimmung eines Organisations-Admins:** mehr Kontrolle, aber Wartezeit und ein zusätzlicher Notfallweg.

## Verhalten

1. **Hinweis:** Plattform- und Organisations-Admins bestätigen den Datenschutz- und Sicherheitshinweis, bevor sie Verwaltungsbereiche nutzen, und nach jeder Textänderung erneut. Der Text wird unter „Inhalte und Rechtstexte“ gepflegt. Der Server erzwingt die Bestätigung.
2. **Warnung, Grund, Frist:** Beim Öffnen einer fremden Organisation (keine aktive Mitgliedschaft) erscheint ein Warnfenster mit Pflichtbegründung (mindestens 10 Zeichen) und Dauer: 30 Minuten, 1 Stunde oder 4 Stunden. Die Freigabe gilt nur für diese Person und Organisation, wird serverseitig geprüft und ist vorzeitig beendbar.
3. **Umgehung:** Niemand trägt sich selbst in eine fremde Organisation ein, auch nicht mit Freigabe. Globale Listen bleiben nutzbar; organisationsbezogene Details und Änderungen brauchen eine Freigabe. Name und E-Mail eines Kontos ändert ein Tool-Admin nur mit Freigabe für jede fremde Organisation, zu der das Konto gehört; Sperren und Löschen bleiben global möglich, außer beim letzten aktiven Organisations-Admin einer aktiven Organisation: dafür braucht es zuerst einen Nachfolger (Entscheidung vom 2027-01-01, schließt die Kontoübernahme über die E-Mail-Adresse).
4. **Protokoll:** Lesen, Ändern und Löschen während der Freigabe werden mit ihr verknüpft. Gelesene Inhalte werden nicht gespeichert.
5. **Benachrichtigung:** Organisations-Admins sehen Person, Grund und Zeitpunkt in der App. Keine E-Mail.
6. **Historie:** Bereich „Zugriffe“ in der Stammesverwaltung, nur für Organisations-Admins.
7. **Aufbewahrung und Schutz:** Zugriffsdaten 12 Monate, IPs fehlgeschlagener Logins weiter 30 Tage. Die Datenbank blockiert Änderungen und vorzeitiges Löschen.
8. **Tests:** Jede Grenze, auch abgelaufene Freigabe, falsche Organisation und Selbsteintragung.

## Nicht-Ziele

- Zustimmungsverfahren, E-Mail-Benachrichtigung, Export.
- Schutz vor Personen mit vollem Datenbankzugang.
- Neue Zugriffe auf Aktionen, Material oder Kochbuch: Eine Freigabe erweitert keine Rechte.

## Randbedingungen

- `AGENTS.md` und `docs/design-language.md` gelten: bestehende Komponenten, Tokens, deutsche UI-Texte, keine sichtbaren Sublines in Modals.
- Die Passwortbestätigung in der Verwaltung bleibt unverändert und zusätzlich bestehen.

## Offen

- 12 Monate Aufbewahrung und der Hinweistext brauchen eine datenschutzrechtliche Prüfung.

## Der Umsetzung überlassen

Tabellen- und Endpunktnamen, Aufteilung der Komponenten, technische Form des Manipulationsschutzes.

## Ergänzung 2027-01-02: Temporärer Adminzugriff auf die ganze Organisation

Entscheidung des Auftraggebers: Mit laufender Freigabe arbeitet ein Tool-Admin in der fremden Organisation wie ein temporäres Mitglied mit Adminrechten (sehen, ändern, löschen).

**Gewählter Weg:** Die Rechte werden bei jeder Anfrage aus der laufenden Freigabe abgeleitet. Es entsteht kein Eintrag in `organization_members` oder `organization_member_roles`. **Verworfen:** echte Mitgliedschaft mit Ablaufdatum. Sie könnte nach Ablauf stehen bleiben, erschiene in Mitgliederlisten und als letzter Admin, und der Zugriffsschutz hielte die Person für ein normales Mitglied und protokollierte nichts.

- Voraussetzung ist bei jeder Anfrage: aktives Konto, Systemrolle `PlatformAdmin`, Freigabe weder beendet noch abgelaufen, Organisation `active`. Fehlt eines davon, endet der Zugriff sofort, auch bei Live-Updates (spätestens nach 25 Sekunden).
- Umfang: genau die Rechte der Systemrolle `OrganizationAdmin` dieser Organisation. Abgeschaltete Module bleiben abgeschaltet.
- Die Person erscheint nicht in Mitgliederlisten, ist nicht zuweisbar, kann keiner Aktion als Teilnehmende beitreten und zählt nie als (letzter) Organisationsadmin. Angelegte oder geänderte Inhalte bleiben nach dem Ende bestehen.
- „Fremd“ bedeutet weiterhin: keine echte aktive Mitgliedschaft. Warnfenster, Freigabe, Verbot der Selbstzuordnung und Protokoll gelten unverändert. Der Tab „Zugriffe“ und die Meldungen darüber bleiben echten Organisationsadmins vorbehalten.
- Protokoll in allen Bereichen der Organisation: jede Änderung und Löschung einzeln, jedes Lesen einmal je Freigabe, Route und Ziel. Der Eintrag entsteht vor der Ausführung; schlägt er fehl, läuft die Aktion nicht. Keine gelesenen Inhalte, Suchbegriffe oder Anfragedaten. Die technische Live-Verbindung wird nicht protokolliert.
- Oberfläche: „Organisation öffnen“ auf der Organisationsseite (nur aktive Organisationen), Organisation in der Auswahl als temporär erkennbar, überall Restzeit und „Zugriff beenden“. Nach Ablauf wird der Inhalt verborgen und die Verlängerung angeboten; Abbrechen und Beenden führen zurück in die eigene Organisation. Der Warntext nennt das Sehen und Ändern aller Daten.
