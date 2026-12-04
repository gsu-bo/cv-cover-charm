# Wiederholbare CV-Matrix: zwei Vorlagen, vier Layouts, zwei Seitenumfänge

Issue [#195](https://github.com/modebrecht/cv-cover-charm/issues/195). Der
GitHub-Check **CV template and layout fixtures** prüft 16 Kombinationen bei
Änderungen an `dev` oder Pull Requests nach `dev`. Produktcode wird nicht
verändert. Der Check ergänzt die bestehende
[39er-Matrix der Standardlayouts](one-page-template-matrix-29okt.md) und die
[kombinierten Dossier-Fotofälle](photo-circles-long-dossiers-2026-11-12.md).

- Vorlagen: **Modern** und **Studio 3**. Jede Vorlage wird mit **Klassisch**,
  **Masonry**, **Sidebar links** und **Sidebar rechts** geprüft.
- Jede Kombination erhält denselben kurzen CV als Einseiter und mit einer
  ausdrücklich auf Seite 2 platzierten Rubrik. Keine automatische Kalibrierung,
  die ein Regressionsergebnis durch geänderten Testinhalt kaschieren könnte.
- Reale Editorvorschau, kanonische Exportansicht und tatsächlich über das
  Download-Menü heruntergeladenes PDF: vollständiger Text, A4-Seitenzahl,
  Seitenzuordnung der Testmarker, Geometrie, Überlagerungen und abgeschnittene
  Textbereiche. Die seitenspezifische Rubrik und der Sidebar-Wechsel werden
  ausdrücklich geprüft.
- Auf Seite 1 erscheint ein asymmetrisches, synthetisches Bild mit festem
  Ausschnitt: Porträt im Einseiter, Kreis im Zweiseiter. Quelle und
  Bild-/Rahmengeometrie werden zwischen Web und kanonischem Export verglichen
  (0,3 mm). Im gerenderten Download werden bis zu 25 Innenproben an derselben
  Seitenposition verglichen. Fehlendes oder versetztes Foto muss im
  Negativtest scheitern.
- Eine fehlende Kombination, ein Skip, ein instabiler Test oder ein blockierter
  PDF-Download lässt den Check scheitern. GitHub bewahrt echte PDFs,
  Prüfbefunde, Quellen-/Fixture-Hashes und Bildbelege als Laufartefakt auf.

## Reproduktion

Mit Bun 1.3.13, Playwright 1.56.1, Chromium, Pillow 11.3.0 und PyMuPDF 1.26.4:

```sh
PAGINATION_QA_DIR=artifacts/cv-layout-fixture-matrix \
  playwright test --config tests/qa/playwright.cv-layout-fixture-matrix.config.ts
python scripts/cv_layout_fixture_matrix_report.py
```

Der lokale Abnahmelauf bestand mit 16/16 Browser- und Rasterfällen, ohne
Wiederholungen oder ausgelassene Tests. Alle 25 Fotopunkte pro Fall lagen
innerhalb der Toleranz (maximale Abweichung: 2 von 255 RGB-Stufen).

Der Gate-Status und die Messwerte sind im Job-Summary und in `summary.json`.
Das ist ein repräsentativer Test für die CV-/PDF-Komposition, keine vollständige
Kreuzung aller 39 Vorlagen, keine Prüfung der Foto-Kontur auf Pixelebene und
keine DOCX-/Word-Freigabe. Die umfassende Produktabnahme bleibt in
[#189](https://github.com/modebrecht/cv-cover-charm/issues/189).
