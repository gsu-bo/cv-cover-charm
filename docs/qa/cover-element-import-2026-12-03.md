# Freie Elemente vom Titelblatt kopieren (#230)

In Lebenslauf und Anschreiben: Formular → «Vom Dossier übernehmen» →
«Freie Elemente vom Titelblatt». Nur selbst angelegte Elemente erscheinen in
der Auswahl. Nichts wird vorausgewählt; ohne Elemente wird ein Leerzustand
angezeigt. «Alles übernehmen» und der JSON-Dateiimport funktionieren wie zuvor.

Die Kopien erhalten eigene IDs und landen versetzt auf Seite 1. Grösse,
Bildzuschnitt, Schrift und Farben der Elemente bleiben soweit möglich erhalten.
Farben, die auf der Quelle einem Vorlagenfeld folgen, werden zur sichtbaren
Farbe auf dem Titelblatt aufgelöst. Verankerungen an Titelblatt-Blöcken bleiben
nicht bestehen. Der Stil ist danach unabhängig, auch bei einem Vorlagenwechsel
oder Änderungen am Titelblatt.

Die bestehenden Regeln für PDF und DOCX aus #229 gelten auch für kopierte
Elemente. Auf dem Titelblatt und in anderen Dokumenten werden keine Elemente
erstellt oder überschrieben.

## Prüfung

Die Chromium-Suite `playwright.free-elements.config.ts` enthält für beide
Zieldokumente den leeren Zustand, Abbrechen, selektives Kopieren, unabhängiges
Editieren, den JSON-Rückimport und einen Farbvergleich an der Position des
kopierten Bilds im echten PDF.
