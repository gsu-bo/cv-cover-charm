# #191: Word-Textfluss «Quadrat» für das CV-Foto

«Quadrat» meint hier **Textfluss um den rechteckigen Bildrahmen**, nicht eine
quadratische Fotoform. Der native Bildzuschnitt bleibt rund und unverändert.

## Gepaarter Versuch

Zwei gespiegelte Brief-Diagnosefälle: automatisches und frei platziertes Foto
in der rechten Sidebar. Beide verwenden eine gewöhnliche verankerte
Word-Zeichnung mit der vorhandenen Bildkompatibilitätsalternative, nicht das
getypte Inline-Feld des früheren Versuchs. Pro Fall vergleicht das Skript die
Darstellung «Vor den Text» mit «Quadrat». Es ändert nur die
Textfluss-/Überlagerungsangaben der Fotoverankerung in `word/document.xml`.
Bildbytes, Fotoform, Ausschnitt, Ankerkoordinaten und alle übrigen Paketteile
sind jeweils bytegleich.

Beide Writer-25.8.7.3-Builds: vier Quelldateien, je zwei Speicher- und
Wiederöffnungszyklen. Wortbestand pro Seite, Feldkennungen und jeweils drei
Seiten blieben erhalten. Das sichtbare Foto wurde über die Farben des
synthetischen rot-blauen Testmusters im PDF bei 144 dpi gemessen.

| Rechte Sidebar        | «Vor den Text»: sichtbare linke Fotokante | «Quadrat»: sichtbare linke Fotokante | Verschiebung durch «Quadrat» |
| --------------------- | ----------------------------------------: | -----------------------------------: | ---------------------------: |
| Automatisches Foto    |                                 155,57 mm |                            111,12 mm |          44,45 mm nach links |
| Frei platziertes Foto |                                 171,27 mm |                            105,13 mm |          66,14 mm nach links |

Der Versatz war bereits beim Öffnen sichtbar und blieb über beide Saves.
Das vollständige Original blieb in beiden Varianten im Paket. Writer speicherte
beide Varianten jedoch als Form, nicht als gewöhnliches natives Bild
(`pic:pic`). Der Textfluss-Schalter allein behebt die Bildbearbeitbarkeit
damit nicht. [Einzelmessungen](sidebar-wrap-square-2026-12-03.json).

## Tatsächlicher Word-Befund und Entscheidung

Kein neuer Desktop-Word-Lauf. Im [dokumentierten Word-Desktop-Fall vom 30. Oktober](mirrored-photo-front-30okt.md) stand der Textfluss bereits auf
«Quadrat» und Word zeigte das gespiegelte Foto im Hauptbereich statt rechts.
Nach «Vor den Text» konnte der Nutzer es verschieben; der spätere Word-Rücklauf
enthielt die gespeicherte Positionsänderung. Das ist ein Beleg für diesen
einzelnen Word-Fall, keine Garantie für alle Dateien und keine Live-Word-UI-
Prüfung des neuen Versuchs. «Quadrat» ist weder Voraussetzung für Anklicken
noch eine allgemeine Zusicherung dafür.

Keine Änderung am regulären Export. Die experimentelle Variante aus #191
bleibt gesperrt. Die neue Probe ist ausschliesslich reproduzierbare Diagnose.

## Reproduktion

Den Browser-normalisierten synthetischen PNG wie in
[der Sidebar-Matrix](sidebar-matrix-2026-12-03.md) erzeugen. Dann:

```sh
bun scripts/docx-next-sidebar-wrap-square-probe.ts /path/to/normalized-icc-jpeg.png /tmp/wrap-square
```

Mit einem der dort dokumentierten Writer-Kit-Adapter pro Fall die Quelldatei
als PDF rendern und zwei getrennte DOCX-Saves mit frischen Profilen und jeweils
anschliessendem PDF-Render durchführen. Der lange Seitenvergleich ist hier
nicht nötig; die Fotokante ist die linke Kante der rot-blauen Marker auf Seite
drei, nicht der Rand einer unclipped Bildkachel. Nur synthetische Quellen.
