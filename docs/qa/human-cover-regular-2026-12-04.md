# Human: reguläres Titelblatt als DOCX auf dev

Teil von #232 / #231. Das **Human-Titelblatt mit Sans** ist einzeln
im normalen DOCX-Menü verfügbar. Die Textfelder bleiben bearbeitbar.
Die gewählte Schrift wird nicht still ersetzt: Kursiv ist in diesem
Profil nur nach Prüfung der entsprechenden Arial-/Liberation-Sans-
Schnittmetriken zulässig. Andere Schriften und nicht messbare Layouts
bleiben beim PDF-Export.

- Foto oder Initialen links im vorhandenen Kreis. Farbige, am Papierrand
  beschnittene Flächen und Beilagenliste bleiben erhalten. Halbtransparenter
  Text wird auf der nachgewiesenen einfarbigen Fläche richtig eingefärbt.
  Kann der Browser den Platz oder die Hintergrundfarbe unter dem Text
  nicht eindeutig belegen, wird keine unzuverlässige Word-Datei ausgegeben.
- Alte Einträge für Ort und Datum werden nicht gelöscht. Die Rahmen
  behalten ihre äusseren Textkanten; nur der geprüfte freie Platz zwischen
  den zwei Kopfzeilen wird als Abstand für Word genutzt. Ohne Altwerte
  wird keine neue Zeile ergänzt.

## Nachweis

Normaler Browser-DOCX- und PDF-Export aus importierten Projekten, einmal
mit rundem Foto und einmal mit Initialen und historischem Ort/Datum.
Echte A4-Farbflächen, runder Zuschnitt, bearbeitbare Kennungen, sichtbarer
Text und Originalfoto bleiben nach zwei Speicher-/Öffnungszyklen in
beiden stabilen Writer-Builds erhalten. Keine neue Word-Desktop-Abnahme.
Andere Dossierteile bleiben unverändert; das Human-Gesamtdossier noch
gesperrt.

Zwei Browser-Regressionsprüfungen aus dem vorherigen Seriös-Lauf wurden
zusätzlich korrigiert: Das bewusst inkompatible Seriös-Testprojekt prüft
jetzt die richtige Schriftwarnung und weiterhin PDF-/JSON-Verfügbarkeit.
Der PDF-Unverändertheitstest wartet vor dem Vergleich auf die bereits
existierende Normalisierung der alten CV-Daten. Die Produktregeln
wurden nicht gelockert. Weiterhin **3/39** Vorlagen vollständig.
Keine Live-Änderung.
