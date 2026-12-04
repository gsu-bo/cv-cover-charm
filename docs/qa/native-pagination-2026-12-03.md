# #200: Umbrüche in der DOCX-Paginierung

Stand: 3. Dezember 2026 · [GitHub #200](https://github.com/modebrecht/cv-cover-charm/issues/200)
· Nur `dev`.

- Kurze Galerie: **117/117 einseitige Teile bei 39 Vorlagen** in beiden stabilen Writer-Builds; zuvor 80/117.
  Die Korrektur betrifft 30 der 39 Vorlagen. Die [Kurzfall-Matrix](native-pagination-2026-12-03/short-reference-pagination.csv)
  enthält den Vorher-/Nachher-Wert für jeden Teil.
- **37 unbeabsichtigte Umbrüche entfernt**: sieben Titelblätter und 30 CVs.
  Die leere Citrus-Zusatzseite verschwindet; die erste Seite ist in beiden
  Builds pixelgleich, alle 13 editierbaren Feldkennungen bleiben erhalten.
- **99/99 interne Save/Reopen-Prüfungen je Writer-Build** für die kurze Galerie.
  Alle 117 Web/PDF-Rasterwerte und die 23 bisherigen DOCX-Rasterwerte
  blieben unverändert. Neue reguläre Downloads: **0**.

Der Kurzfall-Lauf verwendet den Code-Commit [`ef370b2`](https://github.com/modebrecht/cv-cover-charm/commit/ef370b203a24834ce76132f04a847dacec3c7d9c).
Die erweiterte Suite läuft auf dem identischen Produktcode von
[`cb59d88`](https://github.com/modebrecht/cv-cover-charm/commit/cb59d881ed40c5d7758261ea6a5ee3cbed627669)
(Tree `177d9d1c67ee822a17cc347aa2e311a6ebde09e9`). Der Folgecommit ändert nur den Prüfumfang des
Testskripts: die zwei bereits bestehenden, unterstützten Masonry-Fälle
nutzen weiterhin ihren eigenen echten Downloadtest. Der historische
Vorher-Lauf bleibt [im Prüfprotokoll zu #227](visual-parity-2026-12-03.md).

## Was korrigiert wurde

- Die internen Einzelteil-Titelblätter halten die Kontakt-/Beilagenzeilen im
  Textfluss. Beim Citrus-Titelblatt erhält nur der native Textrand zwei
  Millimeter Platz für die letzte Tabellenkante. Gestaltung und Felder bleiben
  erhalten. Bei den übrigen betroffenen Familien sind die leeren Vorläufe
  und Standardabstände der Metadaten an die jeweiligen Vorlagen angepasst.
- Classic-CVs verwenden native Datum-/Text- und Sprach-/Niveauzeilen.
  Die Kontaktzeilen respektieren den linken Porträtrahmen. Die gemeinsame
  Web-Fusszone und die native Fusszeile werden separat berücksichtigt,
  statt die Bandhöhe noch einmal zum alten Rand zu addieren.
- Beim internen einfachen Anschreiben bleiben explizite Leerzeilen bestehen,
  ohne einen zweiten nativen Absatzabstand zu berechnen; sichtbare
  Kopf-/Fusszeilen bleiben bei weiteren Seiten erhalten.
- Keine erzwungenen Einseiten-Umbrüche, keine Kürzung von Nutztext.
  Die Galerie speichert bei neuen Zusatzseiten die aufgetretenen Raster
  zuerst als Beleg und lässt dann das Kurzfall-Gate fehlschlagen.

## Ein, zwei und mehr Seiten

Gleiche gespeicherte Eingabe in Web, App-PDF und DOCX. Die Tests
prüfen die markierten Einträge und deren Reihenfolge, jede ausgegebene
Inhaltsseite, die sichtbaren Kopf-/Fusszeilen sowie stabile Seiten und
Feldkennungen nach dem Speichern und Wiederöffnen. Gruss,
Signatur und Beilagen erscheinen im Ledger-Brief jeweils einmal und
bleiben auf der letzten Seite.

| Vorlage  | Teil / Aufbau            | Web | App-PDF | Writer TDF | Writer Ubuntu |
| -------- | ------------------------ | --: | ------: | ---------: | ------------: |
| Gallery  | CV, Timeline             |   4 |       4 |          5 |             5 |
| Ledger   | CV, kurz                 |   1 |       1 |          1 |             1 |
| Ledger   | CV, zwei Seiten          |   2 |       2 |          2 |             2 |
| Ledger   | CV, lang                 |   3 |       3 |          4 |             4 |
| Ribbon   | CV, Editorial            |   3 |       3 |          5 |             5 |
| Studio 2 | CV, Minimal              |   4 |       4 |          5 |             5 |
| Studio 3 | CV, Sidebar links        |   4 |       4 |          6 |             6 |
| Studio 3 | CV, Sidebar rechts       |   4 |       4 |          6 |             6 |
| Ledger   | Anschreiben, kurz        |   1 |       1 |          1 |             1 |
| Ledger   | Anschreiben, zwei Seiten |   2 |       2 |          2 |             2 |
| Ledger   | Anschreiben, lang        |   4 |       4 |          4 |             4 |

Längere Dokumente dürfen in Writer anders umbrechen. Sie sind nicht
auf dieselbe Seitenzahl wie PDF gezwungen. Massstab ist unveränderter
Inhalt ohne leere Seiten, mit stabiler Verteilung vor/nach Speichern
und Wiederöffnen. Die kurzen Ein- und Zweiseiten-Referenzen stimmen
in beiden Renderern überein.

### Regulär unterstütztes Modern/Masonry

Die separaten realen Produkt-Downloads mit ein- und zweiseitigem
CV und das Dossier mit zweiseitigem CV wurden in beiden Writer-Builds
geprüft. Sie bleiben bei **1, 2 bzw. 4 Seiten** mit denselben Wörtern
pro Seite. Alle drei ursprünglichen DOCX-Pakete sind bytegleich mit
dem vorherigen Dev-Stand. Ein automatisch über Seiten geteilter
Masonry-Block bleibt wie bisher ausserhalb der regulären Freigabe.

Die optische Word-Akzeptanz ist eine andere Prüfung. Writer dupliziert
beim Speichern einzelne Kopfzeilen-Kennungen und ändert die Reihenfolge
der Textextraktion. Im **bestehenden** zweiseitigen Modern/Masonry-Fall
ändert sich auch der gerenderte Porträtausschnitt in Writer; die
Seitenzahl bleibt gleich. Das ist bei bytegleichem Eingangsdokument
kein neuer Fehler dieser Änderung. Foto-/Save-Reopen-Fidelity bleiben
separat unter [#198](https://github.com/modebrecht/cv-cover-charm/issues/198)
und [#202](https://github.com/modebrecht/cv-cover-charm/issues/202).
Word Desktop wurde nicht neu geprüft; seine Einzelbelege stehen im
[separaten Protokoll](docx-writer-word-compatibility.md).

## Reproduktion

- Workflow **Dossier Visual Parity** mit `qa_suite=gallery`. Für lokale
  Artefakte der Browser-Galerie: `DOSSIER_VISUAL_PARITY_NATIVE_MATRIX=1`
  und `playwright.web-pdf-gallery.config.ts`; dann
  `scripts/dossier_visual_parity.py --require-native-matrix --require-short-pagination`.
  Der optionale Writer-Kit-Adapter erlaubt zusätzlich
  `--verify-diagnostic-roundtrips`.
- Erweiterte Fälle: `CV_QA_LO_KIT=<lo-kit> npx playwright test --config tests/qa/playwright.native-pagination-matrix.config.ts`.
  Je Test werden tatsächliches App-PDF, DOCX und Writer-Ausgabe kontrolliert.
- Reguläres Masonry: `npx playwright test --config tests/qa/playwright.smart-fit.config.ts --grep 'classic Masonry DOCX download'`.
  Der Abgleich verwendet jeweils die echte Download-Schaltfläche.

Keine zusätzlichen Exportfreigaben, keine Änderung an Word-Desktop-Gates
und kein Deployment. Der Befund ergänzt die Release-Matrix; er
setzt die separat dokumentierten Foto- und Layoutgrenzen nicht ausser Kraft.
