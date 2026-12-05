# #192 · Freigabeentscheid für DOCX Next

Geprüfter `dev`-Stand: [`0283630`](https://github.com/modebrecht/cv-cover-charm/commit/0283630732474cf84a62cba4d2551aa1ee9c338e).
**Entscheid: bestehendes Modern-Profil beibehalten; keine breitere DOCX-Freigabe.**
Das ist kein neuer Produktschalter. `main`, `render` und die Live-Version
werden nicht umgestellt.

| Entwurf                                                        | Entscheidung                                                                                                                                                                                                                                              |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unterstütztes Modern-Profil                                    | Regulärer bearbeitbarer DOCX-Download bleibt auf `dev` verfügbar: Titelblatt, Anschreiben und CV einzeln, oder das ganze Dossier, wenn alle Teile unterstützt sind. Die bestehenden Grenzen für Sans, Kopf-/Fusszeilen und CV-Anordnung bleiben erhalten. |
| Andere Vorlagen oder nicht unterstützte Modern-Einstellungen   | PDF für die fertigen Unterlagen, JSON zum Sichern und Weiterbearbeiten in der App. Ein Modern-Einzelteil bleibt unabhängig downloadbar, sofern dessen eigene Einstellungen die Prüfung bestehen.                                                          |
| Experimentelle DOCX-Vorschauen, etwa Brief, Warm oder Studio 3 | Bleiben Diagnosepfade. Ein guter Einzeltest ist keine Freigabe für die ganze Vorlage, andere Fotos oder andere Textlängen.                                                                                                                                |

## Nachweise für diesen Entscheid

- **Regulärer Modern-Download:** Frischer Browser-Download des dreiseitigen
  Fotodossiers. Beide stabilen Writer-Builds behielten beim Speichern und
  Wiederöffnen drei Seiten, sichtbaren Text, 80 Body- und vier Kopfzeilen-Tags
  sowie Originalpixel und beide sichtbaren Zuschnitte.
- **Brief als Vergleich:** Das kurze interne Dossier behielt in beiden
  Writer-Builds drei Seiten, sichtbaren Text, alle 80 Body-Tags, Originalfoto
  und beide Zuschnitte. Der strikte Paketvergleich änderte sich trotzdem:
  Writer materialisierte die beiden gestalterischen Kopfzeilenkennungen
  `letter.header.surface` und `cv.header.surface` je ein zweites Mal (2 → 4).
  Das ist kein Text- oder Fotoverlust. Der lange interne Fall blieb im TDF-
  Rundlauf sechsseitig und erhielt seine Inhalte. Diese positiven Einzelproben
  sind keine Abnahme des Normaldownloads für Brief.
- **Gemischtes Dossier und JSON:** Der neue CI-Browserfall lädt ein Dossier
  mit Modern-Titelblatt und Modern-Anschreiben, aber einem CV in «Brief»,
  aus JSON. Er lädt das dreiseitige PDF herunter, speichert erneut JSON und
  importiert die exakte Sicherungsdatei in einem frischen Browserkontext. Der Inhalt
  und die CV-Vorlage bleiben erhalten, DOCX bleibt vor und nach Import
  gesperrt. Kein stiller Vorlagenwechsel.
- **39 Kurzreferenzen:** 39 echte Dossier-PDFs mit je drei Seiten, also 117
  Seiten. Der reguläre DOCX-Download war nur für Modern verfügbar; die
  übrigen 38 blieben wie erwartet gesperrt. Sunrise hatte im parallelen Lauf
  einen Wartezeitüberschritt bei der PDF-Prüfung und bestand unverändert im
  isolierten Wiederholungslauf.

[Strukturierte Messwerte](docx-release-decision-2026-12-03.json). Die
Produkt-/QA-Typprüfung, der Build und 1’583 Unit-Tests sind grün.

Der [Browser- und Writer-Downloadnachweis #190](docx-architecture-acceptance-2026-12-03.md)
deckt sieben reguläre Modern-Fälle in zwei stabilen Writer-Builds und 42
Speicherzyklen ab, einschliesslich Foto-Originalen und Body-Feldkennungen.
Die [Abnahmematrix #189](acceptance-2026-12-03.md) trennt 117 Web/PDF-Vergleiche
von regulären und internen DOCX-Szenarien. Die vorhandenen
[Word-Desktop-Rückläufe #203](docx-writer-word-compatibility.md) gelten nur
für die jeweils geprüfte Datei. Writer und Browser sind keine neuen
Word-Desktop-Nachweise.

## Wann ein weiteres Profil freigegeben werden kann

1. **Genaues Profil festlegen.** Vorlage, Dokumentteil, Schrift, Layout,
   Kopf-/Fusszeile und Fotomodi benennen. Regulärer Einstieg im Browser und
   Negativtest für alle nicht freigegebenen Nachbarvarianten.
2. **Inhalte und Bilder nach Speichern belegen.** Kurze und mehrseitige
   Fälle, Fotos mit sichtbarem Zuschnitt und vollständigen Originalpixeln
   sowie erhaltener Zuordnung zum bearbeitbaren Bild. Text, Seiten und
   native Feldkennungen im unterstützten Umfang prüfen. Automatisierte
   Tests plus Writer genügen nach Projektregel; bei einer konkreten neuen
   Word-Abweichung nur den betroffenen Word-Fall nachprüfen.
3. **PDF und Projekt unverändert lassen.** Den PDF-Download und einen echten
   JSON-Export mit erneutem Import prüfen, insbesondere bei Mischdossiers.
   Keine stillen Vorlagenwechsel, kein Überschreiben durch den Export.
4. **Erst dann genau dieses Profil zur Freigabe vorschlagen.** Kein pauschaler
   Schalter für 38 Vorlagen und keine Promotion ohne separate Freigabe.

Brief ist ein sinnvoller nächster **einzelner** Kandidat, weil er als
interner Download bereits kurze und lange native Beispiele hat. Vor einer
Freigabe zuerst ein klar begrenztes Profil mit den zugehörigen Foto- und
Randfällen abnehmen. Der [negative Versuch #191](sidebar-photo-owner-2026-12-03.md)
betrifft die experimentelle generische Sidebar und ist keine Regression im
freigegebenen Modern-Download. Dieselbe Formfüllung ist keine automatische
Lösung für ein bearbeitbares Foto in einem neuen Profil. Der
[Word-Fallback ohne Trebuchet MS](docx-font-matrix-2026-12-03.md) ist bewusst
nicht verifiziert und kein Blocker für Modern/Sans.

Die Freigabeprüfung ist damit abgeschlossen; eine Ausweitung des Angebots
ist nicht umgesetzt. Produktcode und Freigaberegeln sind unverändert.
