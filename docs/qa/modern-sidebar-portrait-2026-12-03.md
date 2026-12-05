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

## Ergänzung: frei platzierte Sidebar-Porträts

Ein zusätzlicher Check auf `0bf739a` zeigte einen davon unabhängigen Fehler:
Die vollständigen Bildpixel blieben zwar erhalten, Writer verschob das frei
platzierte Porträt aber schon beim ersten Öffnen um rund 52 mm nach unten.
Im gespiegelten Fall kamen horizontal 20 mm dazu. Das Bild konnte somit
nach Save/Reopen stabil, aber an der falschen Stelle stehen.

Die regulären Sidebar-Downloads projizieren den frei gespeicherten Punkt
jetzt auf passende Word-Anker relativ zum Seitenrand. Freie Bilder bleiben
wie im Web über dem Layout positioniert; kein Textumfluss klemmt negative
Abstände oberhalb des Textbereichs auf dessen Oberkante. Automatisch
platzierte Bilder, bereits gemessene Anker und Classic/Masonry bleiben
unverändert.

Geprüft wurden zwei gespeicherte Positionen (im linken Seitenstreifen
bei 12/38 mm und im Hauptbereich des gespiegelten zweiseitigen CV bei
22/70 mm). Beide wurden als CV und als Gesamtdossier heruntergeladen.
**Vier Dateien, zweimal Save/Reopen in je zwei Writer-Builds: 16 bestanden.**
Die Ausschnittposition wich höchstens 0,14 mm von der gemessenen Web-Position
ab; kein Unterschied vor/nach Speichern in 25 Farbstichproben.
Vollständige Originalpixel, Rahmen, Seitenzahl, Wörter pro Seite und
CV-Feldkennungen blieben erhalten. Andere freie Positionen, andere
Vorlagen und Word Desktop sind nicht pauschal freigegeben.

```sh
npx playwright test --config tests/qa/playwright.two-page-fit.config.ts \
  --grep 'actual sidebar free portrait'
python scripts/modern_sidebar_free_photo_roundtrip.py artifacts/sidebar-free-photo \
  --engine /path/to/lo-kit --output /tmp/modern-sidebar-free-portraits
```
