# DOCX-Schriften, Gewichte und Ersatzschriften (#199)

Geprüft auf `1b535dff33256d0939321eada8e8a7c62b74b958`. Das sind synthetische
native Anschreiben aus dem internen Brief-Modell, keine neu freigegebenen
Downloads. Die [bestehende Schriftregel](../docx-next/fonts.md) bleibt unverändert.

## Was im PDF wirklich gerendert wird

16 DOCX pro Writer-Build: acht Schriftwahlen, jeweils eine Datei mit der
angeforderten Microsoft-Schrift und deklarierter Alternative sowie eine Datei
mit explizit ausgewählter Ersatzschrift. Jeder Brief enthält exakt denselben
mehrseitigen Text in vier Schnitten: normal, fett, kursiv und fett-kursiv.
Schriften und Schnitte wurden gegen die DOCX-Läufe geprüft, anschliessend die
tatsächlich gerenderten Font-Namen, Schnittmerkmale, Zeilenumbrüche,
Grundlinienabstände und Seitengrenzen aus den PDFs gelesen. Der Test entdeckt
auch einen geänderten Umbruch bei gleich vielen Seiten oder Zeilen.

| Auswahl      | Angefordert → tatsächliches Writer-PDF (Seiten)              | Explizit angefragt → tatsächliches Writer-PDF (Seiten)                 |
| ------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Sans         | Arial → Liberation Sans (3)                                  | Liberation Sans → Liberation Sans (3)                                  |
| Serif        | Georgia → Noto Serif (4)                                     | Liberation Serif → Liberation Serif (3)                                |
| Times        | Times New Roman → Liberation Serif (3)                       | Liberation Serif → Liberation Serif (3)                                |
| Humanistisch | Verdana → Noto Sans (4)                                      | DejaVu Sans → DejaVu Sans (4)                                          |
| Freundlich   | Trebuchet MS → Noto Sans (4)                                 | Liberation Sans → Liberation Sans (3)                                  |
| Schmal       | Arial Narrow → Liberation Sans Narrow (3) oder Noto Sans (4) | Liberation Sans Narrow → Liberation Sans Narrow (3) oder Noto Sans (4) |
| Maschine     | Courier New → Liberation Mono (4)                            | Liberation Mono → Liberation Mono (4)                                  |
| Plakativ     | Impact → Noto Sans (4)                                       | DejaVu Sans → DejaVu Sans (4)                                          |

Beide stabilen Writer-Builds (25.8.7.3, TDF und Ubuntu) behielten in allen
64 Save/Reopen-Zyklen Text, Schnitte, Schriftwahl und Layout der jeweiligen
Ausgangsdatei. Das ist Stabilität **innerhalb** der jeweiligen Umgebung,
keine Gleichheit zwischen Schriften oder Programmen. Bei drei Noto-Sans-Fällen
wechselte ein Teil der Fett-Zeilen zwischen den Builds die Umbruchposition;
Zeilenanzahl, die gemessenen Grundlinienabstände und Seitenzahl blieben gleich.
Eine Ursache für diese kleineren Unterschiede ist nicht belegt.

**Isoliert bestätigt:** Der Ubuntu-Build ersetzte selbst explizites Liberation
Sans Narrow durch Noto Sans. Für zwei zusätzliche Fälle wurden ausschliesslich
dem isolierten Fontconfig-Prozess die vier Liberation-Sans-Narrow-Dateien aus
dem TDF-Paket bereitgestellt. Ohne Änderung an den DOCX-Quellen oder am
Host-Schriftbestand fiel der Abstand von 17,15 auf 13,50 pt und der Brief von
vier auf drei Seiten. Beide Fälle stimmten dann in allen gemessenen Werten mit
TDF überein, auch nach je zwei Save/Reopen-Zyklen. Das bestätigt: Ein
vorgegebenes Inventar steuert den Export, installiert im Zielprogramm aber
keine Schrift.

## Reproduktion

```sh
bun scripts/docx-next-font-matrix.ts /tmp/cvcc-font-source
python scripts/docx-next-font-matrix.py /tmp/cvcc-font-source /tmp/cvcc-font-writer \
  --writer /path/to/lo-kit
python scripts/docx-next-font-matrix-test.py
```

Der PDF-Leser benötigt PyMuPDF. Für den isolierten Vergleich erhält
`FONTCONFIG_FILE` zusätzlich einen privaten `<dir>` mit den vier
bereitgestellten Schriftdateien und einen beschreibbaren `<cachedir>` neben
der normalen Fontconfig-Konfiguration. Der Wiederholungslauf verwendet
`--case schmal-editor-choice --case schmal-known-fallback` und ein neues
Ausgabeverzeichnis. [Messdaten und genaue Prüfsummen](docx-font-matrix-2026-12-03.json).

## Was offen bleibt

Ein [eingereichter Word-365-Referenz-PDF](docx-next-modern-rubric-word-return-18okt/word-before.pdf)
enthält tatsächlich eingebettetes Arial in normalen, fetten und kursiven
Schnitten. Der [Studio-3-Fall mit Cabin](https://github.com/modebrecht/cv-cover-charm/issues/203)
prüft einen anderen Pfad mit eingebetteter Schrift. Beides misst **keinen**
Ersatz beim Fehlen einer lokal installierten Microsoft-Schrift.

Ein neuer echter Windows-/Word-Desktop-Rundlauf in einer kontrollierten
Umgebung ohne Trebuchet MS ist nicht verfügbar. Dort müsste zuerst die
Abwesenheit der gewünschten Schrift nachgewiesen und danach dieselbe
native Datei in Word geöffnet, gespeichert, neu geöffnet und als PDF
ausgegeben werden. Erst dessen Font-Einträge und Zeilenmessungen zeigen,
welche Schrift Word tatsächlich benutzt. Keine Entfernung von Systemfonts,
keine neue manuelle Prüfanfrage und keine Änderung am Modern-Download.
