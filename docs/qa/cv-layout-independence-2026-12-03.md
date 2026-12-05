# #194: Dossier-Vorlage und CV-Aufbau getrennt prüfen

03.12.2026 · [Issue #194](https://github.com/modebrecht/cv-cover-charm/issues/194).
Kein Produktfreigabe- oder Deployment-Schritt.

**Vorlage** bestimmt den Dossier-Stil. **CV-Aufbau** bestimmt die
Anordnung des Lebenslaufs. Eine neue Vorlage darf einen passenden
Startaufbau vorschlagen, ändert aber keinen ausdrücklich gespeicherten
CV-Aufbau. Klassisch/Standard und Masonry sind nicht dasselbe:
Masonry entsteht innerhalb des Standardrasters aus halbbreiten,
mitfliessenden Rubriken mit der Einstellung Masonry.

| Geprüfte Kombination                                  | Web / reguläres PDF  | Reguläres bearbeitbares DOCX                                  |
| ----------------------------------------------------- | -------------------- | ------------------------------------------------------------- |
| Modern / Sidebar links                                | Ja                   | Einzel-CV und Dossier im geprüften Sans-Profil                |
| Modern / Sidebar rechts                               | Ja                   | Einzel-CV und Dossier im geprüften Sans-Profil                |
| Modern / Standard mit mitfliessenden Masonry-Rubriken | Ja                   | Einzel-CV und Dossier im geprüften Sans-Profil                |
| Modern / Standard ohne Masonry                        | PDF bleibt verfügbar | Einzel-CV und Dossier sind für dieses Profil gesperrt         |
| Kolumne / Sidebar rechts                              | Ja                   | Einzel-CV und Dossier werden erwartungsgemäss nicht angeboten |

Der Browserlauf wechselt die Vorlage und den Aufbau über dieselben
Bedienelemente wie im Produkt. Beim Wechsel Modern → Kolumne bleibt
eine ausdrücklich gewählte rechte Sidebar rechts. Der Wechsel
Sidebar → Standard → Sidebar lässt Kolumne unverändert. Nach
Neuladen bleiben die gespeicherten Entscheidungen erhalten. Beim
Rückwechsel zu Modern bleibt die Sidebar rechts und die neue
DOCX-Verfügbarkeitsprüfung prüft das tatsächliche Modern-Profil.

Für jede positive Modern-Kombination werden ein echtes Einzel-CV-PDF
und echte Word-Dateien aus den beiden Download-Menüeinträgen geladen.
Synthetische Feldmarker für Schule, Praxis und Sprachen prüfen
Textidentität und Spaltenordnung. Bei gesetztem `CV_QA_LO_KIT` werden
die Word-Dateien zusätzlich gerendert, gespeichert und erneut geöffnet.
Der Nachweis vergleicht Seitenzahl, Wörter pro Seite, CV-Feldkennungen und
horizontale Markerlagen vor und nach dem Writer-Durchlauf.
Ein mehrzeilig umgebrochener Marker wird nur aus benachbarten
Textteilen derselben Spalte rekonstruiert. Geprüft werden Inhalt und
Spaltenzuordnung, nicht pixelidentische PDF- und DOCX-Zeilenumbrüche.

Der Umfang erweitert weder den Profilfilter noch die Liste der
freigegebenen Vorlagen. Andere Vorlagen, Schriftprofile, lange
automatisch seitenübergreifende Masonry-Blöcke und Microsoft Word
Desktop sind von dieser Abnahme nicht mit umfasst. Die
[repräsentative statische PDF-Matrix aus #195](cv-layout-fixture-matrix-2026-12-03.md)
und die getrennte Word-Desktop-Abnahme [#203](https://github.com/modebrecht/cv-cover-charm/issues/203)
bleiben bestehen.

## Ergebnis am aktuellen Dev-Stand

Auf Produktbasis `a23bd8dca5bf98cc7c73875b7fc2fd1a340b2a40` bestanden
vier Browserfälle und sechs Save/Reopen-Läufe mit dem stabilen
LibreOffice Writer 25.8.7.3 (TDF). Die CVs blieben einseitig, die
Dossiers dreiseitig. Jede Datei behielt ihre 43 CV-Textfeldkennungen
und die Wörter pro Seite.

| Modern-Profil  | Grösste horizontale Markerabweichung App-PDF → Writer | Grösste Änderung nach Save/Reopen |
| -------------- | ----------------------------------------------------: | --------------------------------: |
| Sidebar links  |                                              0,079 mm |                              0 mm |
| Sidebar rechts |                                              0,068 mm |                              0 mm |
| Masonry        |                                              4,053 mm |                          0,018 mm |

Bei Masonry folgen die Feldpositionen dem eigenen nativen Zell-/Textlayout.
Die Abweichung bedeutet keinen Wechsel der Spalten und keinen Verlust von
Inhalt; sie wird nicht als pixelgleiche Geometrie ausgewiesen.

## Reproduzieren

```sh
playwright test --config tests/qa/playwright.cv-layout-orthogonality.config.ts
CV_QA_LO_KIT=/path/to/lo-kit \
  playwright test --config tests/qa/playwright.cv-layout-orthogonality.config.ts
```

Der GitHub-Check **CV template and layout fixtures** führt die
Browser-/Download-Prüfung aus. Die Dateien und Markerwerte liegen im
Artefakt unter `artifacts/cv-layout-orthogonality`.
