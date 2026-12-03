# #189 · Abnahmematrix für 39 Vorlagen

Stand: 3. Dezember 2026 · [Issue #189](https://github.com/modebrecht/cv-cover-charm/issues/189)
· geprüfter Produktstand [`6983c4b`](https://github.com/modebrecht/cv-cover-charm/commit/6983c4bdec425e8b385f91986dcb859839cbee4c).
[117 Einzelteilzeilen](acceptance-2026-12-03/sections.csv) ·
[Zählung und Rendererversionen](acceptance-2026-12-03/summary.json).
Dieses Ticket schliesst die Inventarisierung und Abnahmegrenzen ab, nicht den
breiten DOCX-Rollout. Die abschliessende [Freigabeentscheidung #192](docx-release-decision-2026-12-03.md) behält das bestehende Modern-Profil bei.

Der aktuelle Lauf hat **39 echte Dossier-PDFs / 117 Seitenpaare** ergeben.
RGB-SSIM für Web ↔ PDF: im Mittel 0,992887, Minimum 0,975313.
**Ein regulärer DOCX-Download**, **38 erwartete Sperren**. Aktuell wurden
23 DOCX-Abschnitte mit Writer gerendert, einschliesslich interner Vorschauen;
für die übrigen Abschnitte stehen die früheren Messungen separat in der Matrix.

## Enge Freigabe, klare Sperren

| Umfang                                                        | Entscheidung und Beleg                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web und App-PDF, 39 kurze Fotoreferenzen                      | **GO für diese Referenzen.** Je ein Titelblatt, Anschreiben und CV. Derselbe Stand in Editor und Exportansicht; Text, Schrift und DOM-Geometrie bis 0,3 mm geprüft. Der echte kombinierte Download wird seitenweise gerastert, nicht nur die Druckvorschau.                                                                                                                                                                                                                                     |
| CV/PDF ausserhalb der 39 Kurzreferenzen                       | **GO für die belegten Fälle.** [#195: Modern und Studio 3, je Klassisch, Masonry, Sidebar links/rechts, kurz/zweiseitig](cv-layout-fixture-matrix-2026-12-03.md): 16 Fälle mit Text, Seitenzuordnung und Fotopunkten im tatsächlichen PDF. [Einseiten-Anpassung](one-page-template-matrix-29okt.md) separat. Nicht daraus auf beliebige Kombinationen oder beliebig lange Inhalte schliessen.                                                                                                   |
| Regulärer DOCX-Download, Modern                               | **GO nur für das bestehende geprüfte Profil.** Titelblatt und Anschreiben im unterstützten Modern/Sans-Aufbau; CV mit Sidebar links/rechts oder tatsächlich fliessenden klassischen Masonry-Rubriken. Die Einzelteile haben eigene Prüfgrenzen. Eine andere Vorlage im Dossier darf nicht den Modern-Pfad erben. [Download- und Writer-Belege](docx-writer-word-compatibility.md), [Foto-/Crop-Matrix](modern-photo-matrix-2026-12-03.md), [Stressfälle](docx-next-stress-edges-2026-12-03.md). |
| Modern mit abweichenden Optionen                              | **Keine pauschale Freigabe.** Nur die konkret geprüften Profile, etwa [kompakte wiederholte Bänder](dossier-chrome-continuation-2026-12-03.md), sowie explizit geprüfte mehrseitige CV-/Brief-Fälle. Freie Briefelemente, nicht unterstützte Typografie und automatisch über Seiten geteilte Masonry-Blöcke implizieren keine DOCX-Freigabe.                                                                                                                                                    |
| 38 andere Vorlagen und alle nicht belegten DOCX-Kombinationen | **NO-GO für eine breitere Freigabe; PDF verwenden.** Auch ein intern gerendertes oder in Writer speicherbares Dokument ist kein regulärer Download. Titelblatt-, Anschreiben- und CV-Grenze werden separat am echten Quell-Gate getestet.                                                                                                                                                                                                                                                       |
| Word Desktop                                                  | **Kein neuer Word-Test und keine Vollfreigabe.** Die früheren überprüften Studio-3- und Sidebar-Fotofälle gelten für genau die damaligen Dateien; keine Übertragung auf andere Vorlagen oder Speicherabläufe. [Word-Nachweis und Grenzen](docx-writer-word-compatibility.md#microsoft-word-desktop-belegte-einzelf%C3%A4lle-203) · [#203](https://github.com/modebrecht/cv-cover-charm/issues/203).                                                                                             |

## Aktueller regulärer Modern-Rundlauf

[Save/Reopen-Nachweis](acceptance-2026-12-03/modern-writer-roundtrip.json):
echter Browser-Download des dreiseitigen Modern-Referenzdossiers.
Writer 25.8.7.3 TDF und Ubuntu behalten je drei Seiten, denselben sichtbaren
Text pro Seite und 80 von 80 Body-Feldkennungen. Die Originalpixel des
eingebetteten Testbilds bleiben erhalten. Die Farbmarker auf Titelblatt und CV
behalten Position und sichtbaren Ausschnitt (Toleranz 0,3 mm, Farbanteile 0,02).
Das sind Rasterproben, kein Vergleich jedes nativen Crop-Attributs.

## Herkunft der Daten

- **Aktuell:** Browsergalerie und PDF-Raster auf dem oben verlinkten Stand.
  Die Spalte `current_docx_comparison_source` unterscheidet regulären Download,
  interne Vorschau und nicht erneut gerendert. SSIM beschreibt Rasterähnlichkeit,
  nicht Word-Kompatibilität, Editierbarkeit oder den Erhalt der Originaldatei.
- **Archiviert:** [#200](native-pagination-2026-12-03.md) belegt die korrigierten
  117 kurzen Abschnitte mit je einer Seite in beiden Writer-Builds und 99/99
  internen Save/Reopen-Fällen pro Build. Der frühere [#227-Lauf](visual-parity-2026-12-03.md)
  ist mit eigenen Rundlaufspalten gekennzeichnet. Sein alter Citrus-Fehler ist
  kein aktueller Befund. Eine frühere Messung steht nicht für den heutigen
  Produktstand, eine kurze Prüfung nicht für den Langfall.
- **Nicht abgedeckt = nicht freigeben.** Das vollständige Kreuzprodukt aus
  allen Vorlagen, Layouts, Textlängen, Schriftarten, Foto-Crops, Seitenrändern
  und Farben wurde bewusst nicht als geprüft verbucht. Offene Produktgrenzen:
  [#188](https://github.com/modebrecht/cv-cover-charm/issues/188),
  [#191](https://github.com/modebrecht/cv-cover-charm/issues/191),
  [#192](https://github.com/modebrecht/cv-cover-charm/issues/192),
  [#199](https://github.com/modebrecht/cv-cover-charm/issues/199).
  Die abschliessende Release-Entscheidung bleibt
  [#190](https://github.com/modebrecht/cv-cover-charm/issues/190).

## Wiederholen

```sh
DOSSIER_VISUAL_PARITY_DIR=artifacts/acceptance-189 \
  playwright test -c tests/qa/playwright.web-pdf-gallery.config.ts --workers=4
python scripts/dossier_visual_parity.py --batch-dir artifacts/acceptance-189 \
  --sha "$(git rev-parse HEAD)" --out-dir artifacts/acceptance-189-report \
  --libreofficekit "$CV_QA_LO_KIT"
python scripts/dossier_acceptance_matrix.py artifacts/acceptance-189-report/report.json \
  docs/qa/acceptance-2026-12-03
python scripts/dossier_acceptance_roundtrip.py \
  artifacts/acceptance-189/03-Modern--regular.docx "$CV_QA_LO_KIT" "$CV_QA_UBUNTU_LO_KIT"
bun test tests/unit/docx-next-app-export.test.tsx
```

Die Generatoren speichern Belege und veröffentlichen nichts. Der aktuelle Lauf
nutzt Chromium 141 und den vorhandenen Writer-Adapter. Persönliche Dokumente
sind nicht Teil der Stichprobe.
