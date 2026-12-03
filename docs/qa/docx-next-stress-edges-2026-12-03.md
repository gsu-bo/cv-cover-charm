# #196 · Stressfälle im regulären Modern-DOCX

Getestet auf `dev` ausgehend von `f4677989`. Die Tests laden je ein
synthetisches Projekt über die normale Importfunktion und laden das
bearbeitbare Gesamtdossier über den sichtbaren DOCX-Download herunter.
Kein Test-Export und keine Änderung an Freigaben.

| Fall                                 | Eingabe                                                                                                                        | Seiten nach Export / Edit+Save / Reopen+Save | Stabile native Feld-Tags |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------ |
| Leere optionale Felder               | Leere Empfängerfirma; ohne Titelblatt- und CV-Foto; Sonderzeichen im Anschreiben                                               | 3 / 3 / 3                                    | 66                       |
| Langer Text mit grossem Originalfoto | 15 nummerierte Abschnitte und Sonderzeichen, keine Empfängerfirma; CV-JPEG mit 2400 × 3200 Pixeln und aktivem runden Zuschnitt | 8 / 8 / 8                                    | 96                       |

In LibreOffice Writer 25.8.7.3 (TDF, Build
`30742500f2d3eb4366ac312fa33d3dcabdb3eba5`) wurde der Text im bestehenden
Anschreiben per UNO tatsächlich bearbeitet: «Frühe Grüsse aus Zürich –
déjà vu & Öl» → «Späte Grüsse aus Zürich – déjà vu & Öl». Nach Speichern,
Schliessen, Öffnen und erneutem Speichern blieb die Änderung erhalten.
Die anderen Wörter blieben je physischer Seite erhalten; alle 15
Abschnittsmarker blieben in ihrer Reihenfolge und waren genau einmal
sichtbar. Der Vergleich je Seite ignoriert die reine Extraktionsreihenfolge
wiederholter Fusszeilen.

Das JPEG (427’942 Byte im Testlauf) wurde vor und nach beiden
Speichervorgängen als aktiv referenziertes Medium identifiziert. Alle
2400 × 3200 dekodierten RGB-Pixel entsprachen dem Original; eine
unreferenzierte Kopie hätte den Test nicht bestanden. Das ist kein
pixelgenauer Vergleich sämtlicher Layouts oder Bildrahmen. Die leere
Empfängerfirma blieb ohne Platzhalter, der native Namens-Tag war vorhanden.

Abnahme nach `AGENTS.md`: tatsächliche Browser-Downloads und Writer-Edit/Save/Reopen.
Dies ist keine neue Word-Desktop-Abnahme und keine Freigabe weiterer
Vorlagen. Ein neuer konkret beobachteter Word-Sonderfall gehört zu #203.

## Wiederholen

```sh
SAL_USE_VCLPLUGIN=svp \
LOK_ALLOWLIST_LANGUAGES='de-DE en-US' \
CV_QA_LO_KIT=/path/to/lo-kit \
CV_QA_UNO_PROGRAM=/path/to/libreoffice/program \
CV_QA_UNO_PYTHON=/path/to/libreoffice/program/python \
node node_modules/@playwright/test/cli.js test \
  -c tests/qa/playwright.docx-stress-edges.config.ts
```

Der Writer-Edit läuft in einem eigenen Prozess mit frischem Profil,
ohne Remote-Verbindung und nur auf den synthetischen Downloads.
Für die Pixelprüfung braucht das Host-Python Pillow.
