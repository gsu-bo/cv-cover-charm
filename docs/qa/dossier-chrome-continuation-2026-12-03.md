# #201 · Farbe und Fortsetzung der Kopf-/Fussbänder

Ausgangspunkt auf `dev`: `3bec6380`. Die bestehende Korrektur gegen
verwaschene Farben bleibt im regulären Modern-DOCX automatisch aktiv:
Die schmalen Farbbänder der ersten Innenseiten werden im Dokumentkörper
gezeichnet, ohne seitenhohe Auswahlfläche. Kein neuer Schalter und keine
Änderung an der Standardfarbe.

## Fehler und Korrektur

Bei ausgeschaltetem «Erste Seite anders» war eine früher gewählte
Folgeseiten-Einstellung weiterhin gespeichert, aber nicht sichtbar.
Das Web und das PDF wiederholten das aktuelle Kopfband wie gewünscht.
Der DOCX-Check las trotzdem den inaktiven Wert «Kein Header» und
blockierte den Download. Er berücksichtigt diese Einstellung jetzt
nur, wenn «Erste Seite anders» aktiv ist. Der gespeicherte Wert bleibt
erhalten, wenn man den Schalter später wieder aktiviert.

Bei tatsächlich abweichender, nicht unterstützter Fortsetzung eines
kompakten Kopfbands bleibt der reguläre DOCX-Download gesperrt. Die
Meldung nennt nun die passende Einstellung («Header ab Seite 2»)
und PDF als Alternative. Der freigegebene Vorlagenbereich bleibt
unverändert.

## Abnahme

Zwei reguläre Browser-Fälle mit Modern, zweitseitigem Anschreiben,
eigenem Kopfband `#135683` und Fussband `#894827`:

| Fall                                                                   | Web/App-PDF                                  | DOCX in Writer vor und nach Save/Reopen                                                        |
| ---------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| «Erste Seite anders» aus; «Kein Header» als inaktiver Wert gespeichert | Beide Bänder auf beiden Briefseiten          | Beide Bänder auf beiden Briefseiten; 4 Dossierseiten, Text pro Seite und Feld-Tags unverändert |
| «Erste Seite anders» an; «Kein Header» ab Seite 2                      | Oberes Band auf Seite 2 weg; Fussband bleibt | Regulärer DOCX-Download bewusst gesperrt; passende Meldung geprüft                             |

Je Band und Seite wurden drei Messpunkte in der Mitte der jeweiligen
Farbfläche geprüft. Writer ist der gepinnte LibreOfficeKit-Build
25.8.7.3 (TDF). Im wiederholten Fall traf das Kopfband den exakten RGB-Wert,
das Fussband wich an einzelnen Messpunkten um einen RGB-Kanalwert ab.
Das ist eine gezielte Farbmessung und keine pixelgenaue Vollseitenabnahme.

Separate bestehende Nachweise: [Galerie, Palette und interne
Coverfamilien](visual-parity-2026-12-01.md) sowie [CV-Layout und
Vorlagen](cv-layout-independence-2026-12-03.md). 19 gezielte Tests zu
Vorlagen-Chrome, Struktur-Hintergründen und Motiven bestanden. Die
Abnahme weiterer Exportkombinationen bleibt in #189 bzw. #192; aus
diesem Test wird keine neue Word-Desktop-Abnahme abgeleitet.

```sh
CV_QA_LO_KIT=/path/to/lo-kit node node_modules/@playwright/test/cli.js test \
  -c tests/qa/playwright.chrome-continuation.config.ts
```
