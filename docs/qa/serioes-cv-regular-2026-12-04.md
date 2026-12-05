# Seriös: regulärer Lebenslauf als DOCX auf dev

Teil von #232 / #231. **Seriös / Sans** ist einzeln über den normalen
DOCX-Menüpunkt verfügbar, wenn die Rubriken im klassischen, einspaltigen
Lesefluss und Kopf sowie Fuss einheitlich kompakt eingestellt sind. Der
Text, die Kontaktdaten und die Tabellen bleiben nativ bearbeitbar. Die
Quelldatei und die anderen Dossierteile werden nicht verändert.

- Automatische Fotos übernehmen die tatsächliche, relativ zu A4 gemessene
  Web-Grösse inklusive CSS-Zoom. Links reserviert das native Kontaktraster
  die Fotobreite plus Abstand; reine Textumfliessung würde die Tabelle
  nicht verschieben. Rechts und frei platzierte Fotos bleiben möglich.
  Originalbild und sichtbarer Ausschnitt sind voneinander getrennt.
- Der Satzspiegel übernimmt die Web-Seitenränder. Die gemeinsamen
  kompakten Farbbänder wiederholen sich, ohne die alten, im Web durch die
  weisse Schreibfläche verdeckten Vorlagenstreifen im Word-Export
  wiederherzustellen. Benutzerfarben werden übernommen.
- Sidebar, Masonry, freie Rubriken und freie CV-Elemente sowie ein
  abweichender erster Kopf bleiben ausserhalb des geprüften Profils.
  Das kombinierte Seriös-Dossier und gemischte Dossiers bleiben gesperrt;
  PDF und Projekt-JSON sind weiterhin verfügbar.

## Nachweis

Echte Browser-DOCX-Downloads mit Foto links, rechts, frei und ohne Foto
wurden in den beiden stabilen LibreOffice-Writer-Builds je zweimal
gespeichert und geöffnet. Die ein- und zweiseitigen Fälle bleiben im
A4-Satzspiegel. Der Test prüft sichtbaren Text, native Feldkennungen,
Bildpixel des Originals und den sichtbaren Zuschnitt. Bei automatischen
Fotos wird die Position zusätzlich mit Vorschau und Browser-PDF
verglichen, beim linken Foto auch der Abstand zu Name und Kontaktzeilen.
Standard- und eigene Bandfarben sind auf den Folgekopien sichtbar. PDF
und JSON-Export mit Wiederimport wurden separat geprüft. Keine neue
Microsoft-Word-Desktop-Abnahme.

Weiterhin **2/39** Vorlagen in allen vier Exportpfaden, da bei Seriös der
reguläre kombinierte Export noch fehlt. Keine Live-Änderung.
