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
3. **Umgehung:** Niemand trägt sich selbst in eine fremde Organisation ein, auch nicht mit Freigabe. Globale Listen bleiben nutzbar; organisationsbezogene Details und Änderungen brauchen eine Freigabe.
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
