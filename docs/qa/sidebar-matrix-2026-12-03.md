# #188 · Sidebar links/rechts und kurz/lang: 22 Fälle

Stand: 3. Dezember 2026 · Quellstand [`c5a83a5`](https://github.com/modebrecht/cv-cover-charm/commit/c5a83a5718c7f2b3cdd3a0785795c1b106ebb51a)
auf `dev`. [Einzelwerte für alle 44 Kombinationen aus Fall und Engine](sidebar-matrix-2026-12-03/sidebar-matrix.csv) ·
[Nachweisgrenzen und Renderer](sidebar-matrix-2026-12-03/summary.json).

Die bisherigen 22 synthetischen **internen** Anwendungsfälle (`body-stories`)
wurden am aktuellen Checkout frisch erzeugt, einschliesslich
Bildnormalisierung in Chromium. Geprüft wurde das Quell-DOCX sowie der
erste und zweite Speicherstand in je einem stabilen Writer-Build von
TDF und Ubuntu. Beide liefern dieselbe Klassifikation. Insgesamt sind
132 DOCX/PDF-Phasen ausgewertet, 555 gerenderte Seiten pro Build.
Dieser Aufbau ist **nicht** der freigegebene Modern-Produktpfad.

## Resultate pro Writer-Build

| Prüfung                                                                  | Ergebnis                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sichtbarer vollständiger Text beider Spalten, Seitenzahl und Wortfolge   | **22/22** in Quelle und beiden Speicherständen.                                                                                                                                                                                         |
| Text und Kennungen im Hauptdokument und in aktiven Kopf-/Fuss-Storys     | **22/22** in der serialisierten OOXML-Prüfung. Das ist keine Aussage über die Lebensdauer interner UNO-Objekte.                                                                                                                         |
| Exakt gleiches Renderbild und Wort-/Bildkoordinaten über beide Übergänge | **14/22**. Vier Spiegelvarianten mit horizontaler Rundung, vier weitere Foto-Fälle mit geänderter Bildgeometrie ohne Verschiebung der Wörter.                                                                                           |
| Exakte serialisierte Tabellengeometrie                                   | **14/22**. Vier Spiegelvarianten ändern die Breiten; in vier Foto-Fällen lässt sich der vollständige Tabellenbesitzer nach dem Speichern nicht mehr mit derselben Reihenfolge zuordnen. Das ist getrennt vom Erhalt der einzelnen Tags. |
| Native Bildzuordnung und ursprüngliche Fotopixel                         | Quelle **9/9**, nach dem ersten und nach dem zweiten Speichern je **0/9**. Der sichtbare Ausschnitt ist nicht mit dem bearbeitbaren Original gleichzusetzen.                                                                            |
| Desktop Word / vollständige historische strikte Freigabe                 | **Nicht durchgeführt / keine Freigabe.** Weder neue Word-Abnahme noch Live-UNO-/Objektidentitätsnachweis oder Änderung der historischen Gates.                                                                                          |

## Die beiden Ursachen nicht verwechseln

- **Vier rechte Spiegelvarianten** (`both-long-right`, `right`,
  `photo-right`, `photo-free-mirrored-side`): Das Hauptgitter wird von
  `6508/341/2789` zu `6507/341/2790` und dann `6506/341/2791` Twips.
  Horizontale Textdifferenz bis rund **0,018 mm pro Save**, kein vertikaler
  Textversatz. Das reproduziert die historische Writer-Beobachtung; es ist
  weder ein Textverlust noch ein nachgewiesener Word-Fehler. Die exakte
  Messung zeigt weiterhin Abweichungen.
- **Foto-Originale** sind das greifbare Problem im Kandidaten: Alle neun
  Startpakete enthalten das Originalbild mit 120 × 180 Pixeln. Nach Save 1
  enthalten acht stattdessen ein 96 × 96-Asset und der freie Porträtfall
  ein 73 × 91-Asset; das volle Original fehlt auch ausserhalb des
  ursprünglichen Controls. Die native Bildzuordnung und die ursprünglichen
  Zuschnittattribute bleiben nicht bestehen. Ähnlich sichtbare Pixel sind
  kein Ersatz für die verlorene Bearbeitungsreserve.

**Entscheid:** Die Matrix ist abgeschlossen. Der interne Pfad bleibt
**NO-GO** für eine breitere Freigabe; keine Rundungskorrektur, kein
übersprungenes Bild-Gate und kein neuer Word-Lauf. Priorität für
[#191](https://github.com/modebrecht/cv-cover-charm/issues/191) hat die
Bildzuordnung und der Erhalt vollständiger Bilder, nicht eine Korrektur
um einen Twip. Die separat geprüften
[regulären Modern-Downloads](docx-architecture-acceptance-2026-12-03.md)
sind davon nicht betroffen. [#192](https://github.com/modebrecht/cv-cover-charm/issues/192)
bleibt für den Schluss.

## Reproduktion

```sh
mkdir -p artifacts/sidebar-188/source
python scripts/docx-next-fixture-images.py artifacts/sidebar-188/source/images.json
bun scripts/docx-next-sidebar-body-probe.ts artifacts/sidebar-188/source
python scripts/docx-next-sidebar-matrix-audit.py artifacts/sidebar-188 \
  --writer "tdf=$TDF_LO_KIT" --writer "ubuntu=$UBUNTU_LO_KIT" \
  --compact-output docs/qa/sidebar-matrix-2026-12-03
```

Das Audit ist ein Beobachtungswerkzeug. Es sammelt auch Fälle mit
Abweichungen, ersetzt aber nicht
`docx-next-sidebar-body-qa.py` oder
`docx-next-sidebar-save-geometry-qa.py --require-stable`.
