# Standard-Dossier: Vorschau, PDF und DOCX

Die Matrix prüft je ein kurzes A4-Dossier pro aktiver Vorlage mit drei
Dokumentteilen (Titelblatt, Anschreiben, klassischer Lebenslauf). Sie
importiert dieselben synthetischen Daten, setzt die geprüfte DOCX-Schrift
und kompakte Kopf-/Fussleisten und nutzt die sichtbaren App-Downloads.
Automatische Fotos erhalten ein synthetisches dreifarbiges Motiv. Das
Projekt darf sich beim Export nicht ändern.

```sh
CVCC_VISUAL_OUT=artifacts/export-visual \
  npx playwright test -c tests/qa/playwright.export-visual.config.ts
python scripts/compare-standard-exports.py artifacts/export-visual
```

Der zweite Schritt benötigt LibreOffice Writer (`soffice`), PyMuPDF,
Pillow, NumPy und SciPy. Optional setzt `CVCC_SOFFICE` den Pfad zu einer
bestimmten Writer-Version. Die App-Vorschau bleibt die Referenz. Der
Bericht enthält die durchschnittliche RGB-SSIM (die gleiche
Analyseauflösung wie die Projekt-Galerie) und separat die Fläche
ohne grössere Farbabweichung (>32 Einheiten in einem Kanal nach
leichter Glättung). Alle 117 Seiten werden gleich gewichtet.
Der Flächenwert ersetzt keine Prüfung auf abgeschnittene oder vom Foto
verdeckte Texte. Screenshots stammen aus dem Browser; DOCX wird in
Writer geprüft, nicht in Microsoft Word Desktop.

Für Vorher/Nachher-Läufe separate, leere Ausgabeordner verwenden.
Die Prüfung ist kein Nachweis für gemischte Vorlagen, abweichende
Layouts, eigene Farben, freie Elemente oder mehrseitige Dossiers.
