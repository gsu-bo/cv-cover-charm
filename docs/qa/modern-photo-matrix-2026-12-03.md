# #198: Foto-Abnahme für die regulären Modern-DOCX-Exporte

Stand 03.12.2026 · [#198](https://github.com/modebrecht/cv-cover-charm/issues/198)
· Produktbasis `2e3a005e6618b623797098ac1c0286105d144b8b`.

Die Abschlussprüfung ergänzt die bisherigen Nachweise für
[Modern/Masonry](masonry-portrait-2026-12-03.md) und
[reguläre Modern-Sidebars und Dossiers](modern-sidebar-portrait-2026-12-03.md).
Dort sind alle vier CV-Rahmenformen, PNG/JPEG/WebP, ein Fall ohne Zuschnitt,
eine Kontrolle ohne Foto, automatischer und freier Sitz, links/rechts,
ein-/zweiseitige CVs und tatsächliche Textänderungen belegt.
Für diese Abschlussprüfung wurde kein Produktcode geändert.

| Neue oder wiederholte Referenz                        | Sichtbare Position auf A4         | Reguläre Downloads                   |
| ----------------------------------------------------- | --------------------------------- | ------------------------------------ |
| PNG, Hochformat, linke Sidebar, 0,5 mm Rahmen         | x 12 mm, y 38 mm                  | Einzel-CV 1 Seite, Dossier 3 Seiten  |
| PNG, Hochformat, rechte Sidebar, 0,5 mm Rahmen        | x 22 mm nach Spiegelung, y 70 mm  | Einzel-CV 2 Seiten, Dossier 4 Seiten |
| JPEG, Quadrat, rechte Sidebar, 0,7 mm Rahmen          | x 174 mm nach Spiegelung, y 22 mm | Einzel-CV 1 Seite, Dossier 3 Seiten  |
| WebP, Kreis, linke Sidebar, 1,1 mm Rahmen             | x 7 mm, y 248 mm                  | Einzel-CV 2 Seiten, Dossier 4 Seiten |
| PNG, Kreis und asymmetrischer Zoom, Modern-Titelblatt | x 129 mm, y 47 mm                 | Einzel-Titelblatt 1 Seite            |

## Ergebnis

**Fünf Browserfälle, neun echte DOCX-Dateien, 36 Save/Reopen-Zyklen bestanden.**
Jede Datei wurde zweimal gespeichert und neu geöffnet, sowohl im TDF-
als auch im Ubuntu-Build von **LibreOffice Writer 25.8.7.3**. Zu jeder
Fotoreferenz wurde zusätzlich das PDF aus dem regulären App-Menü geladen.

- Alle 156 × 208 Originalpixel stimmen bereits im ersten DOCX exakt mit dem
  dekodierten Upload überein und bleiben in beiden Speicherzyklen erhalten.
  Bei einem Formatwechsel im Paket wurde nicht Dateibytegleichheit verlangt.
- Rahmenform, Rahmenfarbe und -stärke, CV-/Titelblatt-Feldkennungen sowie
  Seitenzahl und Wörter pro Seite blieben stabil. Bezugspunkt für die Lage
  war der im Browser gemessene sichtbare Rahmen, nicht die unbeschnittene
  Bildgrösse im PDF.
- Maximal **0,133 mm** Positionsabweichung beim CV-Bild und **0,299 mm**
  beim Titelbild. Der mittlere Farbdifferenzwert im sichtbaren
  Ausschnitt blieb in den 25 Innenproben bei höchstens **0,227 von 255**
  Kanalstufen zwischen Öffnen und erneutem Öffnen.
- Das [Messprotokoll](modern-photo-matrix-2026-12-03.json) enthält die
  Einzelwerte pro Fall und Engine. Der Browserlauf prüft auch künftige
  Dev-Änderungen im Check **CV measured page fit**.

Der Umfang umfasst die vorhandenen regulären Modern-Downloads. Nicht
freigegebene Familien, sämtliche möglichen Koordinaten und Desktop Word
werden nicht als getestet oder neu freigegeben markiert. Die separate
Foto-SDT-Arbeit unter [#187](https://github.com/modebrecht/cv-cover-charm/issues/187)
wird dadurch nicht erweitert. Kein Deployment.

## Wiederholen

```sh
playwright test --config tests/qa/playwright.two-page-fit.config.ts \
  --grep 'actual sidebar free portrait|actual Modern standalone cover'
python scripts/modern_sidebar_free_photo_roundtrip.py artifacts/sidebar-free-photo \
  --extended --engine /path/to/lo-kit --output /tmp/modern-photo-matrix
```

Das Python-Skript benötigt PyMuPDF, NumPy und Pillow. Für die erweiterte
Matrix erwartet es alle neun Dateien und die fünf synthetischen
Bilddateien vom Browserlauf. Es speichert beide Writer-Ausgaben sowie
die maschinenlesbaren Ergebnisse.
