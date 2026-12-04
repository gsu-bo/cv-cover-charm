# #198: Porträtausschnitt im Modern/Masonry-DOCX

Stand: 3. Dezember 2026 · [GitHub #198](https://github.com/modebrecht/cv-cover-charm/issues/198)
· Produktfix nur auf `dev`.

## Fehler und Korrektur

Im regulären zweiseitigen Modern/Masonry-CV (auch im Dossier) war das
34 × 42,5 mm grosse PNG-Porträt beim ersten Öffnen sichtbar. Beim Speichern
schrieb Writer ein auf 120 × 150 Pixel gekürztes Bild statt der originalen
120 × 180 Pixel und fehlerhafte Streckwerte. Beim Wiederöffnen erschienen
senkrechte Streifen im sichtbaren Rahmen. Der Fehler war schon vor #200
vorhanden und liess sich in beiden Writer-Builds reproduzieren.

Nur der bestehende Classic/Masonry-Export verwendet jetzt für einen
geeigneten gerundeten Ausschnitt den vorhandenen Bild-Fallback. Word bekommt
weiterhin ein natives Bild mit `srcRect`; Writer verwendet dieselbe
Bilddatei samt Ausschnitt und Rahmen als Bildfüllung. Der Anker,
das Bildmedium und die bearbeitbaren CV-Textfelder bleiben erhalten.
Porträts ohne Zuschnitt behalten die bisherige Darstellung. Der
Generator exportiert weder zusätzliche Layouts noch vorab zugeschnittene
Ersatzbilder. Der begrenzte Fallback wird nicht für Geometrien verwendet,
die Writer nur mit zu grosser Rundungsabweichung oder Bildwiederholung
darstellen könnte.

## Verifiziert

Echte App-Downloads, jeweils zweimal gespeichert und wieder geöffnet:
LibreOffice 25.8.7.3 (TDF und Ubuntu-Build). **7 Dateien × 2 Zyklen × 2 Builds.**
Für jede Ausgabe wurden Seitenzahl, Wörter pro Seite und alle CV-Feld-IDs
im Dokumentkörper verglichen. Für alle sechs Bildfälle wurden zusätzlich
dekodierte Originalpixel, Form, Rahmenfarbe/-stärke sowie gerenderte
Ausschnitt-Stichproben geprüft.

| Download | Seiten | Bildfall                                                      |
| -------- | -----: | ------------------------------------------------------------- |
| CV       |      1 | Negativkontrolle ohne Foto, Originaldatei bytegleich          |
| CV       |      2 | Ursprünglicher Fehlerfall: mittiges PNG-Hochformat, 120 × 180 |
| Dossier  |      4 | Identischer Fehlerfall im CV-Teil auf Seite 3                 |
| CV       |      1 | JPEG-Querformat, Quadrat, stark verschoben, 0,7-mm-Rahmen     |
| CV       |      1 | WebP, Kreis, gezoomt und verschoben, 0,3-mm-Rahmen            |
| CV       |      1 | PNG-Hochformat ohne Zuschnitt, unveränderte Bilddarstellung   |
| CV       |      1 | PNG-Hochformat, Rechteck, Zoom am Rand, 1,2-mm-Rahmen         |

In beiden ursprünglichen Fehlerfällen ändern sich ausschliesslich die
Porträtelemente in `word/document.xml`. Die anderen ZIP-Bestandteile
(einschliesslich der Originalbilder) sind unverändert. Die gerasterten
regulären App-PDFs sind im Vorher-/Nachher-Vergleich pixelgleich.

Writer speichert den Ausschnitt als Bildfüllung. Die Werte sind daher nicht
als identische Word-`srcRect`-Attribute vergleichbar. Das Vollbild bleibt
mit exakt denselben dekodierten Pixeln in der gespeicherten Datei vorhanden.
Die vier zusätzlichen Foto-Referenzen zeigten nach beiden Save/Reopen-Zyklen
keine Abweichung in den 25 gerenderten Farbstichproben; der Originalfehlerfall
lag bei durchschnittlich 4,227 von 255 Kanalstufen Abweichung (ohne Streifen).
Die Massprüfung ist unabhängig von der Bounding Box des unbeschnittenen Bildes.

## Grenze

Kein neuer Word-Desktop-Test, keine Aussage über nicht geprüfte Familien,
freie Positionen oder andere Seitengestaltungen. Die allgemeine
Foto-Matrix bleibt unter #198 nachvollziehbar; Foto-SDT und übrige
Save/Reopen-Identität stehen getrennt in
[#187](https://github.com/modebrecht/cv-cover-charm/issues/187) und
[#202](https://github.com/modebrecht/cv-cover-charm/issues/202). Keine
Freigabe für automatisch seitenübergreifende Masonry-Blöcke, kein Deployment.

## Erneut prüfen

```sh
npx playwright test --config tests/qa/playwright.smart-fit.config.ts \
  --grep 'classic Masonry DOCX'
python scripts/masonry_portrait_roundtrip.py artifacts/smart-fit-29okt \
  --engine /path/to/lo-kit --output /tmp/masonry-portrait-roundtrip
```

Der Python-Test benötigt Pillow, NumPy und PyMuPDF. Er behält ursprüngliche
und wieder geöffnete PDFs/DOCXs für den Vergleich und schreibt einen
JSON-Bericht, wenn alle Fälle bestehen.
