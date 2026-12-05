# Seriös: reguläres Gesamtdossier als DOCX auf dev

Teil von #232 / #231. Sind Titelblatt, Motivationsschreiben und CV alle
**Seriös / Sans** und im jeweils unterstützten Profil, kann die App
sie einzeln und gemeinsam als bearbeitbare DOCX ausgeben. Der gemeinsame
Export verwendet die vorhandenen nativen Kompositionen, keine Ersatzvorlage.
Ein gemischtes oder nicht unterstütztes Dossier bleibt bei PDF und Projekt-JSON.

- Titelblatt: echte Seriös-Rahmen und Fotoausschnitt. Historischer Ort und
  Datum bleiben erhalten; bei neueren Daten kommt die Zeile nicht hinzu.
- Anschreiben: einfacher fliessender Text, mit Firma oder mit direktem
  Empfängernamen, getrennte alte Textfelder oder ein zusammengefasstes Feld.
- CV: klassischer, einspaltiger Lesefluss. Das automatische linke Foto
  übernimmt die sichtbare Web-Geometrie. Die native Kontakttabelle lässt
  den nötigen Platz. Sidebar, freie Rubriken und freie Elemente bleiben
  ausserhalb des geprüften Profils.
- Gemeinsame oder getrennt gefärbte kompakte Bänder. Die Seriös-Linie bleibt
  beim Anschreiben; der CV bekommt keine im Web verdeckten Motivstreifen.

## Nachweis

Echte Browser-Downloads mit drei und fünf A4-Seiten: synchroner Standard
mit Firma sowie eigenes Anschreiben-Band, zusammengefasster Brieftext
ohne Firma, historischer Ort/Datum und ein zweiseitiger Lebenslauf. Beide
Fälle nutzen zwei unterschiedliche Originalfotos. Nach je zwei Speicher-/
Öffnungszyklen in beiden stabilen Writer-Builds bleiben Abschnittswechsel,
sichtbarer Text, native Feldkennungen, Bandfarben, Originalbilder und
sichtbare Zuschnitte erhalten. Gegenprobe mit dem regulären Browser-PDF.
Beim langen Fall ergeben JSON-Download und Wiederimport denselben
bearbeitbaren Dokumentinhalt und beide Originalbilder.

Das ist keine neue Microsoft-Word-Desktop-Abnahme. Brief und der
Freigabeschutz für gemischte Vorlagen wurden erneut geprüft. **3/39**
Vorlagen sind jetzt in allen vier Exportpfaden verfügbar: Modern, Brief
und Seriös. Human bleibt offen. Keine Live-Änderung.
