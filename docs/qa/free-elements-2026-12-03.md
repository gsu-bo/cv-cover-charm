# Freie Elemente in Lebenslauf und Anschreiben (#229)

Das Anschreiben verwendet die Elementauswahl, das Platzierungswerkzeug und die
Bearbeitungsleiste des Titelblatts. Es kann mehrere Textfelder, Bilder, Linien
und Formen unabhängig vom Brieftext auf den vorhandenen A4-Seiten platzieren.
Vorhandene, an den Text gekoppelte Briefbilder bleiben davon getrennt.

Die Seitenzuordnung ist eine absolute Seitennummer, kein Textanker. Wird das
Anschreiben nachträglich kürzer, bleibt ein Element auf einer entfallenen Seite
im Dossier gespeichert. Die Leiste nennt diese Elemente und bietet eine neue
Zuweisung an. Der PDF-Export darf sie bis dahin nicht unbemerkt fallen lassen.

Im Lebenslauf bleibt «+ Element» beim Bearbeiten eines Elements offen zugänglich.
Die freie Ebene fängt nur Eingaben auf den Elementen ab; darunterliegende
Rubriken bleiben auswählbar. Das Titelblatt behält seine bisherige Oberfläche.
Dossiers ohne freie Elemente behalten ihr Drucklayout.

## Dateiformate

- JSON: Die freien Briefelemente sind eine optionale Ergänzung des bestehenden
  Formats. Ältere Backups benötigen keine Migration.
- PDF: Standalone und Dossier prüfen Inhalt, zugeordnete Seite und Druckrand.
  Bewusst gesetzte Ebenen bleiben erhalten.
- DOCX: Dort, wo freie Elemente nicht bearbeitbar darstellbar sind, verweist die
  App auf PDF. Der neue Briefelement-Typ ersetzt keine vorhandenen DOCX-Gates.

Import vom Titelblatt und Synchronisierung sind nicht Bestandteil dieses
Issues. Das gezielte Kopieren ist separat in #230 beschrieben.

## Reproduzieren

```sh
bun run check:release
node_modules/.bin/tsc --noEmit -p tests/qa/tsconfig.json
node_modules/.bin/playwright test -c tests/qa/playwright.free-elements.config.ts
```
