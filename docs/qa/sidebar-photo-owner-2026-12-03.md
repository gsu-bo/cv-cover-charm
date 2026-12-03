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
