# Anschreiben in einem Feld (#228)

Neue Anschreiben speichern `bodyMode: "unified-v1"`. Die Briefzeilen stehen
zusammen im bisherigen Editor: Anrede, Inhalt, Gruss und der eingetippte Name.
Empfänger, Absender, Datum, Betreff und Beilagen bleiben ausserhalb des Textes.
Einfügen nutzt den Klartext aus der Zwischenablage. Zeilen und Leerzeilen bleiben
erhalten, auch wenn Word oder Docs zusätzlich HTML mit anderen Schriften liefert.
Es wird keine Anrede oder Signatur automatisch ergänzt.

Vorhandene lokale Entwürfe werden beim Öffnen nicht automatisch umgeschrieben.
Der JSON-Dateiimport legt bei gewöhnlichen übernommenen Briefen die
zusammengeführte Fassung als `importedBody` ab (`imported-unified-v1`).
Vorschau und Exporte verwenden bis zur ersten Änderung am Brieffeld weiterhin
die alten Rollen für das bereits gespeicherte Layout. Beim Bearbeiten des
zusammengeführten Textes wird der Text ohne getrennte Anrede, Gruss oder
Namenszeile fortgeschrieben. Ein Export und erneuter Import einer bereits
migrierten Datei führt die Migration nicht ein zweites Mal aus.

Individuelle Rollen-Typografie, abweichende Abstände und vorhandene Bilder
bleiben bewusst im alten Modus, mit Hinweis im Editor. Diese Kombinationen
werden nicht still in einen ähnlichen, aber anderen Umbruch umgewandelt.
Das bestehende Layout, die Einstellungen, Dateien und Feldwerte bleiben
erhalten. Die Original-JSON-Datei wird beim Import nicht überschrieben.

## Prüfung und Reichweite

- Browser-Prüfung mit neuem und lokal vorhandenem Entwurf, altem Rich Text,
  JSON-Dateiimport, Export und Reimport sowie dem Sonderfall mit Bild und
  angepasster Typografie.
- Plain Clipboard und Clipboard mit zusätzlichem Word-/Docs-artigem HTML:
  ein- und zweiseitiges Anschreiben, echte PDF- und DOCX-Downloads, ein
  vollständiges vierseitiges Dossier-PDF und reguläre DOCX-Dossiers. Die
  eingefügten Zeilen stehen in der erwarteten Reihenfolge genau einmal im Brief.
- Die neue Browser-Suite läuft in der Dossier-Regression. Mit gesetztem
  `CV_QA_LO_KIT` prüft sie zusätzlich, dass Writer nach Save/Reopen die
  Feldkennungen sowie die sichtbaren Zeilen erhält. Lokal auf LibreOffice
  25.8.7.3 (TDF und Ubuntu) für zwei Einzelbriefe und zwei Dossiers geprüft.

```sh
npx playwright test --config tests/qa/playwright.letter-complete-body.config.ts
CV_QA_LO_KIT=/pfad/zum/adapter npx playwright test --config tests/qa/playwright.letter-complete-body.config.ts
```

Der native Export übernimmt das neue Klartext-Format nur für die bereits
unterstützten Modern-Profile. Vorhandene Gates für freies Rich-Text-Layout,
Bilder und andere Vorlagen bleiben unverändert. Kein neuer Desktop-Word-Test
und keine neue Freigabe ausserhalb des hier geprüften Pfads.

## Nachprüfung: Tabellen im Textfeld

Die Prüfung des gesamten Editorablaufs fand einen zusätzlichen Randfall:
Eine leere eingefügte Tabelle und ihre technische Caret-Zeile erschienen als
reine Tabs/Leerzeilen in der gespeicherten Klartextkopie. Der strukturierte
Tabelleninhalt bleibt im Brief-HTML erhalten, leere Hilfsstruktur wird nur bei
der Klartextextraktion ausgelassen. Echte Leerzeilen zwischen Absätzen bleiben
unverändert, ebenso der Text ausgefüllter Zellen.

Der neue Browserfall prüft beide Tabellenzustände und eine bewusst eingefügte
Leerzeile. Die vorhandenen Browserfälle zum Formatieren und Einfügen einer
Tabelle über die Toolbar prüfen das tatsächliche Verhalten des Editors erneut.
