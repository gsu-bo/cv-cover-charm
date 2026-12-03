# #198: Modern-Titelblatt und zweiseitige Seitenleiste

Stand: 3. Dezember 2026 · [GitHub #198](https://github.com/modebrecht/cv-cover-charm/issues/198)

Der [Masonry-Fix](masonry-portrait-2026-12-03.md) war bereits auf `dev`.
Die anschliessende Prüfung auf dessen Commit `a64d1ca` hat dieselbe
Writer-Streckverzerrung in zwei weiteren regulären Downloadpfaden gefunden:

- Zweiseitiger Modern-CV mit Seitenleiste links oder rechts und der
  entsprechende CV-Teil im Dossier: Writer schnitt das 120 × 180 Pixel
  grosse Bild beim Speichern auf 120 × 150 Pixel zu. Beim Wiederöffnen
  erschienen Streifen im Rahmen.
- Rundes Bild auf dem Modern-Titelblatt im Dossier: 160 × 200 wurde beim
  Speichern zu 160 × 160 Pixeln; beim erneuten Öffnen verzerrte es ebenfalls.
- Der einseitige Seitenleisten-CV erhielt das Originalfoto bereits,
  links wie rechts. Keine Änderung an diesem CV-Bildpfad.

Die vorhandene begrenzte Bildfüllungs-Alternative für Writer gilt jetzt
auch für den zweiseitigen Sidebar-CV und für das seitengenau verankerte
Modern-Titelbild im regulären Dossier. Die primäre Word-Zeichnung bleibt ein
natives Bild. Beide Darstellungen verwenden dasselbe Originalbild.
Die Anker, Seitenlogik, Exportfreigaben und Diagnosevarianten bleiben
unverändert. Beim Vorher-/Nachher-Abgleich der vier vorhandenen
zweiseitigen CV- und Dossier-Referenzen unterscheidet sich ausschliesslich
der Porträtanker in `word/document.xml`; alle anderen ZIP-Teile sind identisch.

## Ergebnis

Sieben reguläre Downloads mit insgesamt acht Porträts, pro Datei zwei
Save/Reopen-Zyklen in beiden stabilen LibreOffice-25.8.7.3-Builds (TDF und
Ubuntu). **28 Datei- bzw. 32 Foto-Prüfungen bestanden.** Bei jeder Datei
stimmen Seitenzahl, Wörter pro Seite nach Normalisierung der Aufzählungszeichen
und CV-Feldkennungen im Dokumentkörper. Für jedes Porträt stimmen die
vollständigen dekodierten Originalpixel, Form und Rahmen. Alle CV-Ausschnitte
blieben in den 25 Farbstichproben identisch. Beim Titelbild beträgt die
mittlere Veränderung 0,08 von 255 Kanalstufen.

| Download                                                   | Seiten | Schwerpunkt                             |
| ---------------------------------------------------------- | -----: | --------------------------------------- |
| CV links / CV rechts                                       |   je 1 | Zwei Kontrollfälle mit zoomfähigem Bild |
| Dossier                                                    |      3 | Rundes Titelbild und CV-Porträt         |
| CV links / CV rechts                                       |   je 2 | Korrigierter Hochformat-Zuschnitt       |
| Dossier, Rubrikpaare im Hauptbereich / in der Seitenleiste |   je 4 | Korrigiertes CV-Porträt auf Seite 3     |

Zusätzlich wurde im TDF-Build ein CV-Eintrag im rechten zweiseitigen
CV und im dreiseitigen Dossier tatsächlich bearbeitet. Beim Speichern und
Wiederöffnen blieben der geänderte Text, Seitenzahl, CV-Feldkennungen
und alle betroffenen Originalbilder und sichtbaren Ausschnitte erhalten.

Nicht geprüft: weitere freie Sidebar-Fotopositionen, noch nicht
freigegebene Vorlagen und Word Desktop. Keine neue Exportfreigabe,
kein Deployment. Foto-SDT und übrige Save/Reopen-Kompatibilität bleiben
getrennt in [#187](https://github.com/modebrecht/cv-cover-charm/issues/187)
und [#202](https://github.com/modebrecht/cv-cover-charm/issues/202).

## Wiederholen

```sh
npx playwright test --config tests/qa/playwright.lo-product-roundtrip.config.ts
npx playwright test --config tests/qa/playwright.two-page-fit.config.ts \
  --grep 'two-page Word download'
python scripts/modern_sidebar_portrait_roundtrip.py \
  artifacts/lo-product-roundtrip artifacts/two-page-fit \
  --engine /path/to/lo-kit --output /tmp/modern-sidebar-portraits
```

Der native Test benötigt Pillow, NumPy und PyMuPDF. Im Ausgabeordner
bleiben gerenderte PDFs, gespeicherte DOCXs und der JSON-Prüfbericht.
