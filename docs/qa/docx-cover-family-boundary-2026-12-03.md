# DOCX-Titelblattfamilien: Konfiguration, Diagnose und Freigabe

Stand 03.12.2026 · [#197](https://github.com/modebrecht/cv-cover-charm/issues/197)

## Drei voneinander unabhängige Stufen

| Stufe                                  | Aktueller Umfang                                                                                           | Was daraus folgt                                                                                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native Konfiguration                   | 39 aktive Vorlagen in `NEXT_TEMPLATES`; fünf genutzte Archetypen                                           | Ein Modell ist konfiguriert. Weder visuelle Treue noch regulärer DOCX-Download folgen daraus.                                                                              |
| Grafische Familien-Diagnose            | Warm (`freundlich`), Neon (`neon`), Verlauf (`verlauf`)                                                    | Separater Testexport; vollständige gespeicherte Teile derselben Familie, klassischer CV, expliziter QA-Schalter. Kein normaler Download und keine Bildschirm-Word-Abnahme. |
| Regulärer Download mit nativen Feldern | Titelblatt **Modern** mit sichtbaren Feldern in Sans; Gesamtdossier nur im bereits geprüften Modern-Profil | Die normale Quellprüfung bleibt massgeblich. Den Standort einer Vorlage im Register nie als Downloadfreigabe verwenden.                                                    |

Die 39 Definitionen verwenden `minimal`, `organic`, `editorial`, `graphic`
und `dark`. `sidebar` ist im Typ vorgesehen, aber hier nicht zugewiesen.
Das sind Gestaltungsprofile, keine Freigabestufen.
Die separaten Galerie-Vorschauen für Brief, die Warm-Varianten und einzelne
Sidebar-CVs sind ebenfalls keine Freigaben. Der ältere Download für die
interne Galerie ist nicht der reguläre bearbeitbare Dossier-Download.

## Wie eine Familie aufgebaut ist

- [Vorlagendefinition](../../src/lib/docx-next/templates.ts):
  Typografie, Palette, Seitenränder und die semantische Reihenfolge der Felder.
  Native Reihen/Zellen, Linien, Foto und Platzhalter werden als Eigenschaften
  beschrieben. Motive und Artwork sind davon getrennt und nicht semantisch.
  Titelblatt, Anschreiben und CV können eigene Gestaltungsvorgaben haben.
- [Semantischer Fluss](../../src/lib/docx-next/cover-composition.ts) für die
  allgemeine Modellbildung; [autorengebundene Geometrie](../../src/lib/docx-next/cover-authored.ts)
  für explizit gewählte Rahmenkompositionen. Die Modellbildung erlaubt
  `graphic-family-qa` nur mit der deklarierten Fähigkeit für editierbare Initialen.
- [Diagnose-Einstieg](../../src/lib/cover-family-docx-next-export.ts):
  der kleine Familienkreis und der URL-Schalter begrenzen den Testexport.
  Der interne Renderer darf ausgewählte bisher unbestätigte Modellteile
  ausgeben. Andere unbestätigte Strukturen werden separat abgelehnt.
- [Normale Freigabe](../../src/lib/docx-next/app-source.ts):
  arbeitet unabhängig vom Diagnose-Schalter und lehnt alle 38 anderen
  Titelblattvorlagen ab. Ein freigeschalteter Testexport ändert das nicht.

## Prüfungen auf dev

Der Unit-Test in `docx-next-app-export.test.tsx` gleicht alle 39 nativen
Definitionen ab und prüft sowohl die Einzel-Titelblatt-Freigabe als auch die
Auswirkung auf den Dossier-Gate. In einem ansonsten gültigen Modern-Dossier
muss der Wechsel **nur** des Titelblatts jede der übrigen 38 Varianten sperren.

Der begrenzte CI-Lauf lädt echte PDF-Dateien aus der App und genau ein
reguläres Modern-DOCX. Bei Warm, Neon und Verlauf prüft er, dass der
Diagnose-Exporter ohne Schalter verweigert und dass mit Schalter sowohl der
gewöhnliche Dossier-DOCX- als auch der Titelblatt-DOCX-Weg gesperrt bleiben.
Erst danach erzeugt er die getrennte Diagnose-Datei. Die Originaldaten,
PDF-Dateien, DOCX-Dateien, Bildschirmbelege und Hashes liegen als Laufartefakt vor.

## Gemessene Entscheidung

Lokaler Lauf: 1’576 Unit-Tests, QA-TypeScript und gezieltes ESLint bestanden.
Die vier Browserfälle lieferten je ein dreiseitiges App-PDF sowie ein
reguläres bzw. diagnostisches DOCX. Die Titelblätter wurden in der Webansicht,
im PDF und in **LibreOffice Writer 25.8.7.3** verglichen. Jede DOCX-Datei
blieb nach Speichern/Wiederöffnen bei drei Seiten; der Name auf dem
Titelblatt erschien exakt einmal und an derselben Writer-Position.
Kein ursprünglicher Inhaltssteuerungs-Tag ging verloren.
Writer ergänzte Tag-Instanzen in Kopf-/Fusszeilen und kodierte einige
CV-Aufzählungspunkte anders. Nach Normalisierung allein dieser
Aufzählungszeichen war der extrahierte Text seitenweise identisch.

| Vorlage | Regulärer DOCX | Diagnose / Save-Reopen | Folgerung                                                             |
| ------- | -------------- | ---------------------- | --------------------------------------------------------------------- |
| Modern  | erfolgreich    | 3 → 3 Seiten           | Bestehende Freigabe bleibt unverändert.                               |
| Warm    | gesperrt       | 3 → 3 Seiten           | Datumsplakette sitzt im Writer sichtbar tiefer.                       |
| Neon    | gesperrt       | 3 → 3 Seiten           | Status bleibt Diagnose; Schrift und Fussbereich sind sichtbar anders. |
| Verlauf | gesperrt       | 3 → 3 Seiten           | Kurzer Fall stabil; keine umfassende Freigabe aus einem Beispiel.     |

Bei Warm wurde die obere gefärbte Kante der Datumsplakette an derselben
Seitenkoordinate x = 75 mm gemessen: Web 178,0 mm, Writer 185,5 mm von oben.
Das ist etwa **7,5 mm** Differenz, kein Verlust von Text, aber keine
ausreichende visuelle Übereinstimmung für eine Freigabe.

Für eine Erweiterung zuerst dieselbe Eingabedatei für Web, App-PDF und
nativen DOCX verwenden, Fotos und Initialen getrennt prüfen, lange Namen
und Grenzfälle aufnehmen und die betroffenen Felder nach einer Bearbeitung
erneut kontrollieren. Die eigentliche Freigabe bleibt getrennt in
[#192](https://github.com/modebrecht/cv-cover-charm/issues/192). Es wurde
kein normaler Download freigeschaltet und kein Produktcode geändert.
