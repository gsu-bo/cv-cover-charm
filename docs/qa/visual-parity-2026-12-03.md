# #227: Visual-Parity-Prüfung aller 39 Dossiervorlagen

Stand: 3. Dezember 2026. Geprüfter Dev-Commit [`16a97a4`](https://github.com/modebrecht/cv-cover-charm/commit/16a97a453f908117adf1b93d4805a1e6ebbae622).
[Messmatrix mit allen 117 Zeilen](visual-parity-2026-12-03/section-matrix.csv) ·
[Ledger-Beispiel mit Zusatzseite](visual-parity-2026-12-03/ledger-cv.webp) ·
[Historisches Vergleichsprotokoll](visual-parity-2026-12-01.md) ·
[GitHub-Issue #227](https://github.com/modebrecht/cv-cover-charm/issues/227).

| Prüfpunkt                          | Urteil                                        | Nachweis                                                                                                                                                                                 |
| ---------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web ↔ App-PDF                      | PASS                                          | 39/39 Vorlagen und 117/117 Seitenpaare; Mittelwert RGB-SSIM 0,993, Minimum 0,975.                                                                                                        |
| DOCX-Prüfabdeckung                 | PASS                                          | 117/117 zugeordnete Abschnitte: 23 aus regulärem Export bzw. bisherigen Vorschauen und 94 aus internen Einzelteil-Kandidaten.                                                            |
| DOCX-Layouttreue                   | PARTIAL                                       | 80 Einseitenpaare in Writer (TDF), 80 in Writer (Ubuntu); Schrift, Layout und Farbe sind nicht durchgehend gleich.                                                                       |
| DOCX-Seitenzahl                    | FAIL in 37 / 37 Abschnitten (TDF / Ubuntu)    | Sieben Titelblätter und 30 Lebensläufe haben mehr Writer-Seiten als das jeweilige einseitige App-PDF. Jede Zusatzseite wird gerendert; dafür gibt es keinen falsch gepaarten Rasterwert. |
| DOCX-Speichern/Wiederöffnen intern | TDF: 98/99 bestanden; Ubuntu: 98/99 bestanden | Prüfung auf sichtbaren Text, Seitenzahl und Feldkennungen; der reguläre Export ist separat regressionsgeprüft.                                                                           |
| Microsoft Word Desktop             | Nicht Teil dieses Matrixlaufs                 | Nur die [separat dokumentierten Word-Fälle](docx-writer-word-compatibility.md) sind Word-Evidenz.                                                                                        |

Das Audit ist abgeschlossen, nicht die Layoutkorrektur oder Produktfreigabe.
Die App meldet unverändert **1 regulären Download (Modern) und 38 Sperren**.
Ein interner Kandidat ist kein neuer Benutzerexport. Die 94 Dateien werden
je Teil aus denselben gespeicherten Eingaben wie Web/App-PDF gebaut, damit
eine zusätzliche CV-Seite nicht versehentlich mit einem Anschreiben
verglichen wird. Alle Seiten stammen aus synthetischen kurzen Testdossiers
mit demselben markierten Testfoto, nicht aus persönlichen Bewerbungen.

## Verifizierte Layoutbefunde

- **Kopf/Fuss und Fläche:** Für ausrichtbare Seiten misst die Matrix die oberen
  40 mm und unteren 27 mm separat und zeigt die Teilseiten nebeneinander. Beim
  Ledger-Anschreiben sind es beispielsweise 0,732 am Kopf
  und 0,883 am Fuss (App-PDF / Writer TDF, 1 bedeutet
  Rastergleichheit). Der Kopf weicht stärker ab. Auswertung und Korrekturen
  für das Layout von Bändern und Motiven bleiben separat in [#201](https://github.com/modebrecht/cv-cover-charm/issues/201).
- **Typografie und Abstände:** Die Matrix protokolliert Writer-Schriftnamen,
  Punktgrössen und Textbegrenzungen. Im Ledger-Anschreiben ist in der
  App-PDF-Textschicht Cabin enthalten, im Writer-PDF Noto Sans. Der
  Textbereich beginnt bei beiden bei rund 24 mm; seine Unterkante liegt
  im App-PDF bei 210,2 mm, in Writer einschliesslich Fusszeile bei 284,0 mm.
- **Foto und Zuschnitt:** Markierungen auf dem Ledger-Titelblatt
  liegen im App-PDF bei 18,25 / 51,04 / 64,53 / 97,59 mm, in Writer bei
  33,06 / 65,59 / 84,9 / 117,42 mm (links/oben/rechts/unten ab A4-Ursprung).
  Die Position und Grösse des Ausschnitts sind also nicht gleich. Die
  Farbmarken sind sichtbare Bildmesspunkte, kein Nachweis für den Erhalt
  der ursprünglichen Bilddatei oder aller Crop-Parameter. Weiteres jeweils
  unter [#198](https://github.com/modebrecht/cv-cover-charm/issues/198) und
  [#199](https://github.com/modebrecht/cv-cover-charm/issues/199).
- **Sidebar:** Die CSV gibt für die Fälle mit Web-Sidebar ihren sichtbaren
  Rahmen an; linke und rechte Bildbereiche werden getrennt gemessen.
  Modern, Kolumne und Studio 3 behalten ihre bereits ausgewerteten
  Sidebar-Quellen und werden nicht durch einen generischen Kandidaten ersetzt.
  Der Vergleich ist kein Nachweis für jede Sidebar-Variante ([#188](https://github.com/modebrecht/cv-cover-charm/issues/188)).
- **Umbrüche:** Beispielsweise hat Ledger im App-PDF einen einseitigen CV,
  in Writer zwei Seiten. Das ist ein Layout-Fail, kein fehlender Testfall.
  Einseitenpaare mit den niedrigsten Rasterwerten (App-PDF / Writer TDF):
  15-Neon Lebenslauf 0,551, 29-Warm-3 Lebenslauf 0,583, 28-Warm-2 Lebenslauf 0,586, 17-Verlauf Lebenslauf 0,614, 04-Warm Lebenslauf 0,616.
  Mehrseitige und weitere Umbruchfälle gehören zur [Pagination-Matrix #200](https://github.com/modebrecht/cv-cover-charm/issues/200).

### Native Zusatzseiten

| Fixture         | Abschnitt  | App-PDF | Writer TDF | Writer Ubuntu |
| --------------- | ---------- | ------: | ---------: | ------------: |
| 02-Editorial    | Titelblatt |       1 |          2 |             2 |
| 02-Editorial    | Lebenslauf |       1 |          2 |             2 |
| 05-Edel         | Titelblatt |       1 |          2 |             2 |
| 05-Edel         | Lebenslauf |       1 |          2 |             2 |
| 06-Colorful     | Lebenslauf |       1 |          2 |             2 |
| 07-Blockig      | Lebenslauf |       1 |          2 |             2 |
| 08-Serios       | Lebenslauf |       1 |          2 |             2 |
| 09-Human        | Lebenslauf |       1 |          2 |             2 |
| 10-Horizont     | Lebenslauf |       1 |          2 |             2 |
| 12-Rahmen       | Titelblatt |       1 |          2 |             2 |
| 12-Rahmen       | Lebenslauf |       1 |          2 |             2 |
| 13-Sonne        | Lebenslauf |       1 |          2 |             2 |
| 14-Studio       | Lebenslauf |       1 |          2 |             2 |
| 16-Aurora       | Lebenslauf |       1 |          2 |             2 |
| 18-Citrus       | Titelblatt |       1 |          2 |             2 |
| 18-Citrus       | Lebenslauf |       1 |          2 |             2 |
| 19-Edge         | Lebenslauf |       1 |          2 |             2 |
| 20-Glow         | Lebenslauf |       1 |          2 |             2 |
| 21-Mono-Luxe    | Lebenslauf |       1 |          2 |             2 |
| 22-Horizon      | Lebenslauf |       1 |          2 |             2 |
| 23-Sunrise      | Lebenslauf |       1 |          2 |             2 |
| 24-Forest-Flow  | Lebenslauf |       1 |          2 |             2 |
| 25-Violet-Pulse | Lebenslauf |       1 |          2 |             2 |
| 26-Studio-2     | Lebenslauf |       1 |          2 |             2 |
| 30-Verlauf-2    | Lebenslauf |       1 |          2 |             2 |
| 31-Verlauf-3    | Lebenslauf |       1 |          2 |             2 |
| 32-Ledger       | Lebenslauf |       1 |          2 |             2 |
| 33-Prism        | Lebenslauf |       1 |          2 |             2 |
| 34-Gallery      | Lebenslauf |       1 |          2 |             2 |
| 35-Orbit        | Titelblatt |       1 |          2 |             2 |
| 35-Orbit        | Lebenslauf |       1 |          2 |             2 |
| 36-Ribbon       | Lebenslauf |       1 |          2 |             2 |
| 37-Cove         | Titelblatt |       1 |          2 |             2 |
| 37-Cove         | Lebenslauf |       1 |          2 |             2 |
| 38-Diagonal     | Lebenslauf |       1 |          2 |             2 |
| 39-Edel-Dark    | Titelblatt |       1 |          2 |             2 |
| 39-Edel-Dark    | Lebenslauf |       1 |          2 |             2 |

## Plattformen und Speichern

- LibreOfficeKit 25.8.7.3 (30742500f2d3eb4366ac312fa33d3dcabdb3eba5): 98/99 bestanden.
- LibreOfficeKit 25.8.7.3 (580(Build:3)): 98/99 bestanden.

Beide Writer-Builds liefern pro Abschnitt dieselbe Seitenzahl. Das belegt keine identische Schriftmetrik und keine Desktop-Word-Äquivalenz.

Der eine strenge Save/Reopen-Fail in beiden Builds ist `18-Citrus--cover`.
Die zweite Seite enthält vor und nach dem Speichern keinen extrahierbaren
Text und nur den Seitenhintergrund. Auf Seite eins ist der sichtbare Text
in beiden Speicherständen gleich; alle 13 Feldkennungen bleiben erhalten.
Die Prüfung verlangt Inhalt auf jeder erwarteten Seite und bleibt für
diese leere Zusatzseite rot. Es handelt sich nicht um belegten Textverlust.

In den getrennten Desktop-Word-Belegen wurde Studio 3 mit Cabin als
dreiseitiger Bearbeitungsfall abgenommen. Beim früheren Sidebar-Word-Rücklauf
blieben Originalbild und Zuschnitt erhalten; ein separat untersuchter Writer-
Alpha-Build hatte einen Bildverlust. Das sind Einzelbefunde, keine Aussage
über dieselben 117 Matrixabschnitte. Weiteres unter [#202](https://github.com/modebrecht/cv-cover-charm/issues/202)
und [#203](https://github.com/modebrecht/cv-cover-charm/issues/203).

## Reproduktion

Am oben verlinkten Quellcommit den Workflow **Dossier Visual Parity** im
Modus `gallery` verwenden. Er erzeugt 39 Bildtafeln, den JSON-Bericht und
die Raster zusätzlicher nativer Seiten. Lokal werden dieselben Testfälle
mit `DOSSIER_VISUAL_PARITY_DIR`, `DOSSIER_VISUAL_PARITY_NATIVE_MATRIX=1`
und `tests/qa/playwright.web-pdf-gallery.config.ts` erzeugt. Anschliessend:

```sh
python scripts/dossier_visual_parity.py \
  --batch-dir <Galerieverzeichnis> --sha <geprüfter-Commit> \
  --require-native-matrix --out-dir <Bericht> \
  --libreofficekit <lo-kit> --verify-diagnostic-roundtrips
```

Ohne den optionalen Writer-Adapter laufen die Rendervergleiche mit der
installierten LibreOffice-CLI. Das separate Wiederöffnen benötigt den
Adapter. Die CSV verwendet Millimeter ab linkem oberen A4-Rand; leere
SSIM-Felder bei zusätzlichen Seiten sind beabsichtigt. Für die übrigen
Kopf-, Fuss- und Randbereiche ist SSIM eine Bildähnlichkeit, kein
Freigabeschwellenwert.
