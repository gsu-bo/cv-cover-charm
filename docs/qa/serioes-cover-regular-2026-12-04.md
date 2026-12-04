# Seriös: reguläres Titelblatt als DOCX auf dev

Teil von #232 / #231. Das Titelblatt der Vorlage **Seriös / Sans**
ist einzeln über das normale Download-Menü verfügbar. Es verwendet die
vorhandene DOCX-Next-Komposition mit bearbeitbaren Textfeldern. Die normale
Web- und PDF-Gestaltung wird nicht geändert. Die Marineblau-Bänder und
die Text-/Fotoanordnung stammen aus der gewählten Vorlage.

Alte Projektdateien mit Ort und Datum bleiben lesbar und behalten den Inhalt.
Die Web-Kopfzeile hat zwei nominell überlappende Boxen, deren Text links
bzw. rechts ausgerichtet ist. Der Word-Export behält die beiden äusseren
Textkanten bei; er trennt die Rahmen nur dann durch einen Mittelabstand,
wenn der Browser die tatsächliche Zeilenbreite samt Word-Rundung prüfen
konnte. Fehlt dieser Nachweis oder kollidiert der Entwurf, wird keine
defekte Datei ausgegeben. PDF bleibt verfügbar. Neue Projekte ohne Ort
und Datum bekommen durch den Export keine zusätzliche Zeile.

## Nachweis

- Echtes Download-Menü aus importierten, gemischten Projekten, **ohne**
  geerbte Modern-Blockpositionen. Ein Versuch mit altem Modern-Layout
  wurde nicht als Seriös-Nachweis gewertet.
- Je ein einseitiger Fall mit mittig stehendem Foto und Standardpalette
  sowie ohne Foto, mit Initialen, individueller Bandfarbe und altem
  Ort/Datum. A4, Farb- und Crop-Marker wurden im normalen Browser-PDF
  und in den Writer-Ausgaben geprüft.
- Beide stabilen Writer-Builds: je zwei Speicher-/Öffnungszyklen. Sichtbarer
  Text, native Kennungen, Bandfarben, Zuschnitt und die Originalpixel des
  Fotos bleiben erhalten. Keine neue Microsoft-Word-Desktop-Abnahme.
- Andere Dossierteile werden nicht exportiert oder mutiert. Modern und
  Brief bleiben regulär verfügbar. Seriös-Anschreiben, -CV und
  -Gesamtdossier bleiben offen. Damit weiterhin **2/39** vollständige
  Profile; keine Live-Änderung.
