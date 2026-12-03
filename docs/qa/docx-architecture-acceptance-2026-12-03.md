# #190 · Architektur- und Produktabnahme für DOCX

Stand: 3. Dezember 2026 · [Issue #190](https://github.com/modebrecht/cv-cover-charm/issues/190)
· geprüfter Produktstand [`5b32492`](https://github.com/modebrecht/cv-cover-charm/commit/5b32492cd52b2a48243b5c2d27f8a700d8c57e05).
Diese Abnahme ändert weder den Exportcode noch die freigegebenen Vorlagen.
Sie ist keine Veröffentlichung.

## Entscheidung

**GO für das bisherige Profil auf dev:** PDF für alle 39 Vorlagen innerhalb
der Druckprüfung; bearbeitbares DOCX für Modern mit den bestehenden
Einschränkungen. Je nach unterstützten Einstellungen funktionieren Titelblatt,
Anschreiben und CV einzeln oder das ganze Dossier. Die genaue Abgrenzung
ist in der [Matrix #189](acceptance-2026-12-03.md) festgehalten.

**NO-GO für eine breitere DOCX-Freigabe.** Die neue Pipeline erzeugt intern
bereits Dateien für weitere Vorlagen. Das belegt weder Stabilität beim
Bearbeiten und Speichern noch eine Produktfreigabe. Mehr Seiten in einem
Textverarbeitungsprogramm sind nicht automatisch ein Defekt; fehlende oder
abgeschnittene Inhalte, unerwartete Leerseiten, verlorene Feldkennungen oder
veränderte Bilddaten sind getrennt zu bewerten. Ein einzelner bestandener
Kurzfall schaltet keine ganze Vorlagenfamilie frei.

## Geprüfte Architektur

| Grenze                            | Prüfung                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gespeicherte Eingabe → Download   | Die normalisierte Eingabe und die produktive Freigabe werden vor dem Export geprüft. Einzel- und Gesamtdownload nutzen dieselbe Produktgrenze; nicht unterstützte Vorlagen lassen sich über ein gemischtes Dossier nicht einschleusen. Fehlende oder veraltete Messungen werden nicht still durch einen anderen Layoutpfad ersetzt.     |
| Bearbeitbare Struktur             | Das Titelblatt nutzt platzierte native Elemente; im Anschreiben bleibt der Textfluss editierbar. Sidebar und Masonry bleiben getrennte geprüfte CV-Kompositionen. Einzelteil-Downloads enthalten keine fremden Brief-/CV-/Titelblatt-Felder. Die Word-Ausgabe ist keine Kopie des gerasterten PDFs.                                     |
| Bild und sichtbarer Ausschnitt    | Das Foto bleibt als Originalbild im regulären Download. Originalpixel im Paket und sichtbarer Zuschnitt sind verschiedene Prüfpunkte. Die aktuelle Regressionssuite prüft die Originalpixel nach Writer-Speicherzyklen; der separate [Ausschnitt-Nachweis](acceptance-2026-12-03/modern-writer-roundtrip.json) misst Titelblatt und CV. |
| Keine Veränderung des Entwurfs    | Die Browserfälle vergleichen die gespeicherten drei Dokumentteile vor und nach dem echten Download. Der Export importiert kein Ergebnis zurück und überschreibt keine Daten.                                                                                                                                                            |
| Drucktreue und Speicherstabilität | [39 echte App-PDFs und 117 Seitenpaare](acceptance-2026-12-03.md); zusätzlich Mehrseiten-, Foto- und Editier-Stressfälle unter [#196](docx-next-stress-edges-2026-12-03.md). Die aktuelle Abnahme nutzt echte DOCX-Downloads und Writer Save/Reopen; sie ist kein neuer Microsoft-Word-Test.                                            |

Die GitHub-Browsergruppe `docx-product-downloads` prüft die echten Downloads
auch ohne Writer. Die stabilen Writer-Rundläufe sind separat ausführbar.
Entwicklung/QA trägt die Testnachweise zusammen; Matthias entscheidet separat,
ob und wann eine produktive Veröffentlichung erfolgt.

## Aktueller Download- und Rundlaufnachweis

[Nachweis der beiden Writer-Builds](docx-architecture-acceptance-2026-12-03.json):
**7 von 7 Fällen pro Build**, je drei Speicher-/Wiederöffnungszyklen
(**42 insgesamt**). Seitenzahl, sichtbare Wörter pro Seite und Feldkennungen
im Hauptdokument blieben erhalten. In allen 36 Zyklen der Foto-Fixtures waren
die Originalpixel im Paket weiterhin vorhanden. Die Browserfälle prüften
zudem, dass der normale Download die gespeicherten Dossierteile nicht verändert.

| Echter Download                                     | Seiten in Writer vor und nach dem Speichern |
| --------------------------------------------------- | ------------------------------------------: |
| Titelblatt einzeln                                  |                                           1 |
| CV mit Sidebar links                                |                                           1 |
| CV mit Sidebar rechts                               |                                           1 |
| Anschreiben einzeln                                 |                                           2 |
| Dossier mit Firma                                   |                                           3 |
| Dossier ohne Firma                                  |                                           3 |
| Dossier mit kompaktem Kopf und längerem Anschreiben |                                           4 |

## Prüfnachweise und verbleibende Entscheidungen

| Thema                                                                                                                            | Status                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#188](https://github.com/modebrecht/cv-cover-charm/issues/188), [#191](https://github.com/modebrecht/cv-cover-charm/issues/191) | Die interne Sidebar-Matrix ist dokumentiert. Der [Vergleich der Fotobesitzer](sidebar-photo-owner-2026-12-03.md) hält die experimentelle Variante wegen unzureichender Erhaltung des bearbeitbaren Originalfotos weiterhin gesperrt. Reine Rundungsunterschiede werden getrennt bewertet. |
| [#199](https://github.com/modebrecht/cv-cover-charm/issues/199)                                                                  | [Schriftmatrix und Regressionstests](docx-font-matrix-2026-12-03.md) abgeschlossen. Die Word-Ersatzschrift ohne Trebuchet MS bleibt bewusst ungetestet und ist kein Freigabeblocker.                                                                                                      |
| [#203](https://github.com/modebrecht/cv-cover-charm/issues/203)                                                                  | Die [vorhandenen Word-Einzelfälle](docx-writer-word-compatibility.md) sind dokumentiert, keine flächendeckende Word-Freigabe. Nur bei konkret neuem Word-Befund oder ausdrücklichem Wunsch gezielt nachprüfen.                                                                            |
| [#192](https://github.com/modebrecht/cv-cover-charm/issues/192)                                                                  | Je Kandidatenprofil Belege, passende Negativtests und die Rückfalloption PDF festhalten. Erweiterung der Produktgrenze oder Veröffentlichung erst nach separater Entscheidung.                                                                                                            |

## Wiederholen

Mit Playwright 1.56.1, Chromium, `unzip` und den stabilen
LibreOfficeKit-Renderern:

```sh
CV_QA_LO_KIT="$TDF_LO_KIT" playwright test \
  -c tests/qa/playwright.lo-product-roundtrip.config.ts
CV_QA_LO_KIT="$UBUNTU_LO_KIT" playwright test \
  -c tests/qa/playwright.lo-product-roundtrip.config.ts
bun run check:release
```

Nur synthetische Dossiers. Keine persönlichen Dokumente, Bilder oder
Download-Pakete werden für diesen Nachweis eingecheckt.
