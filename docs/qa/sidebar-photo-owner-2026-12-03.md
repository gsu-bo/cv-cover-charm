# DOCX: Sidebar-Fotobesitzer links/rechts (#191)

**Entscheid: keine Freigabe.** Die vorhandene Sidebar-Body-Story bleibt
unverändert. Keine der beiden geprüften Varianten hält das vollständige Bild
im zugehörigen nativen Picture-Control über beide Writer-Speichervorgänge.
Der reguläre Modern-DOCX-Download ist von diesem internen Brief-Versuch getrennt.

## Gepaarter Vergleich

22 synthetische Dossierfälle je Variante und Writer-Build, davon neun mit Foto.
Der [vorherige Kontrolllauf](sidebar-matrix-2026-12-03.md) verwendet die
verschachtelte typed-picture-Struktur. Auf `448aed15b949ddf30ff572eb974c2cde5c6390f4`
wurden das vorhandene direkte Picture-Control und die vorhandene
Rich-Text-Kachel-Variante neu exportiert und jeweils zweimal erneut als DOCX
gespeichert. Beide Kandidaten wurden in TDF und Ubuntu Writer 25.8.7.3 geprüft.
Die normalisierten Browser-PNGs waren bytegleich zum Kontrolllauf. Nur
`word/document.xml` ändert sich, in genau vier Fotoquellen. Die übrigen 18
Dossiers sind beim Export in jeder Variante bytegleich zur Kontrolle.

| Variante                                                | Text, Feld-Tags, Seitenzahl | Exakte Textposition / tabellarisches Raster | Vollständiges Bild im Paket nach beiden Saves | Vollständiges Bild im gültigen Picture-Control |
| ------------------------------------------------------- | --------------------------- | ------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| Verschachteltes Picture-Control (Kontrolle)             | 22/22                       | 14/22 / 14/22                               | 0/9                                           | 0/9                                            |
| Direktes Picture-Control                                | 22/22                       | 18/22 / 18/22                               | 0/9                                           | 0/9                                            |
| Direkter Rich-Text-Besitzer mit gekachelter Bildfüllung | 22/22                       | 14/22 / 18/22                               | 4/9                                           | 0/9                                            |

Die Ergebnisse sind für beide Builds gleich. Das direkte Picture-Control
verhindert zusätzliche Verschiebungen in vier freien Foto-Fällen, aber
Writer ersetzt weiterhin die Originalpixel. Die Kachel-Variante erhält die
120 × 180 Originalpixel für `free-main`, `free-low`, `free-portrait` und
`free-chrome`. Sie verwendet dort jedoch eine Formfüllung statt eines nativen
Bildes und einen unsichtbaren Zeichenanker im ungetypten Control. Zusätzlich ist
die sichtbare Textgeometrie in diesen vier Fällen nicht stabil. Die reine
Anwesenheit der Originalpixel belegt daher weder unveränderte Darstellung
noch native Zuschneide- oder Ersetzungsfunktionen.

Die drei automatischen Fotos und die zwei freien Sidebar-Fotos (`free-side`
und `free-mirrored-side`) nutzen in diesen Experimenten weiterhin ihren
bisherigen Pfad. Die historische Rundung der vier gespiegelten Tabellen bleibt
getrennt: etwa ein Twip horizontal pro Save, kein Wechsel der Seitenzahl oder
Wortreihenfolge. Die Bildverluste treten auch abseits des Rundungsbefunds auf.

## Reproduktion und Grenze

```sh
python scripts/docx-next-fixture-images.py artifacts/sidebar-direct/source/images.json
bun scripts/docx-next-sidebar-body-probe.ts artifacts/sidebar-direct/source --direct-picture-ownership
bun scripts/docx-next-sidebar-body-probe.ts artifacts/sidebar-tile/source \
  --normalized-cache artifacts/sidebar-direct/source --direct-picture-variant=rich-text-tile
python scripts/docx-next-sidebar-matrix-audit.py artifacts/sidebar-direct \
  --writer tdf=/path/to/tdf/lo-kit --writer ubuntu=/path/to/ubuntu/lo-kit
python scripts/docx-next-sidebar-matrix-audit.py artifacts/sidebar-tile \
  --writer tdf=/path/to/tdf/lo-kit --writer ubuntu=/path/to/ubuntu/lo-kit
```

[Strukturierte Messwerte](sidebar-photo-owner-2026-12-03.json). Der Schalter
erweitert nur das Diagnoseskript. Die Produktquelle und die strikte Prüfung des
nativen Bildbesitzers bleiben unverändert.

Der [historische echte Word-Rücklauf](docx-next-sidebar-word-return-24okt.md)
belegt Bild, exakten Zuschnitt und semantischen Besitzer für **einen** linken
automatischen Fall. Er zeigt zugleich die eingeschränkte freie Positionierung.
Das ist weder ein Word-Bildverlust noch eine Freigabe der gespiegelten und
freien Fälle. Sechs Desktop-Word-Prüffälle sind in diesem Durchlauf nicht
abgenommen; Writer ersetzt sie nicht. Die nächste Word-Prüfung lohnt sich
erst für einen Kandidaten, der Originalbild, sichtbare Position und native
Bearbeitbarkeit gleichzeitig plausibel absichert. Kein Tabellen-Neubau und
keine Freigabe über eine gelockerte Bildprüfung.

## Letzter Versuch: Modern-Bildfallback im internen Sidebar-Modell

Auf `5325f4de7e6308666939901eaeeada6ea899a62b` wurde zusätzlich geprüft, ob sich
der bereits vorhandene Modern-Zuschnittsfallback übertragen lässt. Im
isolierten Diagnoseexport nutzte ausschliesslich `cv.person.photo` dieselbe
`pictureWithCropFallback`-Logik: eine reguläre DrawingML-Bildwahl und eine
gekachelte Bildfüllung als Kompatibilitätsalternative. Modell, Fotoquelle,
Zuschnitt, Koordinaten, Texte und Tabellen blieben unverändert. Alle neun
direkten Foto-Kontrollen ohne Fallback reproduzierten ihre bisherigen
Quell-Hashes; der Fallback änderte nur `word/document.xml` in den neun
Foto-DOCX. Die 13 Dateien ohne Foto blieben bytegleich.

Beide stabilen Writer-Builds lieferten nach zwei Speicherzyklen dieselben
Ergebnisse: **9 von 9 Originalfotos im Paket, 0 von 9 im gültigen nativen
Bildfeld**. Die Formfüllung oder eine ungebundene Zeichnung wird nicht als
normales bearbeitbares Bild akzeptiert. Text, Feldkennungen und Seitenzahl
blieben in allen 22 Fällen erhalten; exakt stabile Textpositionen sanken von
18/22 beim direkten Kontrolllauf auf 11/22 mit Fallback. Das unveränderte
Tabellenraster erklärt diese zusätzlichen Positionsänderungen somit nicht.
[Messwerte des Fallback-Versuchs](sidebar-photo-compat-2026-12-03.json).

Der Kandidat bleibt abgelehnt: Originaldaten irgendwo im Paket ersetzen
kein bearbeitbares Originalbild im zugehörigen nativen Bildfeld. Kein neuer
Word-Desktop-Nachweis. Die alte Word-Beobachtung eines linken automatischen
Fotos wird dadurch weder widerrufen noch auf andere Fälle übertragen.

**Abschluss #191:** Die experimentelle Sidebar-Variante wird nicht in den
regulären Export übernommen. Der vorhandene Modern-DOCX-Download mit linker
oder rechter Sidebar bleibt unverändert. Voraussetzung für eine Wiederaufnahme
ist ein konkreter Kandidat, der Originalfoto, Bildfeld und Platzierung
gemeinsam erhält; die separate breitere DOCX-Freigabe bleibt in
[#192](https://github.com/modebrecht/cv-cover-charm/issues/192). Kein neuer
manueller Word-Test und kein Tabellen-Neubau für diesen Versuch.

Zu reproduzieren in einer Wegwerf-Arbeitskopie: In `pictureRun` des
oben genannten Commits den bisherigen `cropAsset`-Wert für
`value.id === "cv.person.photo"` mit `sources.get(value.source)?.asset`
ergänzen, ausschliesslich bei `options.allowUnacceptedModelIssues`.
Den normalen direkten Diagnoseexport mit `--direct-picture-ownership`
und die Matrix wie oben ausführen. Danach die lokale Renderer-Änderung
verwerfen; sie gehört nicht zur Produktquelle.
