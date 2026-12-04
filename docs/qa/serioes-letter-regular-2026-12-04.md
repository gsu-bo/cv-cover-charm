# Seriös: reguläres Motivationsschreiben als DOCX auf dev

Teil von #232 / #231. Das Motivationsschreiben in **Seriös / Sans** ist
einzeln über das normale Download-Menü verfügbar. Es nutzt den bestehenden
nativen Textfluss, nicht einen Screenshot oder eine Ersatzvorlage. Deckblatt
und CV werden für den Einzel-Export weder benötigt noch verändert.

## Profil

- Unformatierter Brieftext, sowohl mit alten Anrede- und Grussfeldern als
  auch im zusammengefassten Textfeld. Kompakter, gleichbleibender Kopf- und
  Fussstreifen. Persönliche Vollfarben bleiben erhalten;
  Kopftexte, Farbverläufe, abweichende erste Seiten, freie Elemente und
  formatierter Text gehören nicht zu diesem Profil.
- Die dünne Seriös-Linie und die Farbbänder werden auf allen Seiten
  getrennt vom bearbeitbaren Text gezeichnet. Die vorhandene Gestaltung
  von Web und PDF bleibt unverändert. Der schmale obere Motivstreifen kann
  unter dem vom Benutzer gefärbten Kopfstreifen sichtbar bleiben.
- Nicht unterstützte Einstellungen und gemischte Dossiers bleiben beim
  PDF-Fallback. Seriös-CV und -Gesamtdossier bleiben separat offen.

## Nachweis

Die normalen Browser-Exporte (PDF und DOCX) wurden mit zwei importierten
Projekten geprüft: einseitig mit Firma und getrennten Textfeldern, sowie
zweiseitig ohne Firma, mit zusammengefasstem Text und eigenen Bandfarben.
Beide stabilen Writer-Builds bestätigen nach je zwei Speicher-/Öffnungszyklen
stabile Seitenzahl, sichtbaren Text, native Feldkennungen und die erhaltene
erste Empfängerzeile. Die Farbflächen und die feine Linie wurden im
gerenderten Dokument auf beiden Seiten geprüft. Die Originaldaten bleiben
unverändert. Das ist keine neue Microsoft-Word-Desktop-Abnahme.

Die Brief- und Modern-Anschreiben wurden erneut geprüft. Vollständig
unterstützt bleiben **2/39 Vorlagen**; keine Live-Änderung.
