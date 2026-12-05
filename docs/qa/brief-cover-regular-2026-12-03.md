# Brief: regulärer Word-Einzelteil auf dev (#232)

Die Vorlage «Brief» kann ihr **Titelblatt mit unterstützter Sans-Schrift einzeln als DOCX** aus dem normalen
Downloadmenü herunterladen. Normaler Brief- und CV-DOCX-Download sowie
das Brief-Gesamtdossier bleiben gesperrt. Modern behält seinen bisherigen
Freigabeumfang; kein gemischtes Dossier erbt die neue Deckblatt-Freigabe.

Der Einzelteil verwendet die vorhandene Browser-Schriftmessung und
DOCX-Next-Komposition. Schrift und Platzierung werden aus Brief gemessen,
statt die Modern-Regeln zu erben. Ein im alten JSON gespeicherter Lehrbeginn
oder Ort/Datum wird dabei nicht gelöscht; die Brief-Badges erhalten ihre
tatsächliche gemessene Breite. Das vorhandene Bild-Fallback darf auch für
dieses genaue Profil die Originalpixel eines zugeschnittenen Bildes schützen.

## Nachweis

Zwei gewöhnliche Browser-Downloads (mit Foto und mit Initialen) wurden
in beiden stabilen Writer-25.8.7.3-Builds je zweimal gespeichert und neu
geöffnet. In allen acht Zyklen blieben eine A4-Seite, Text und
Titelblatt-Feldkennungen erhalten. Das Foto bleibt mit vollständigen
Originalpixeln im Paket. Die sichtbaren drei Farbsignale behalten ihre
Position bei 144 dpi (gleiche gemessene Bildgrenzen; Farbanteil-Delta < 0,003).
Die Abnahmematrix schützt zudem alle übrigen Titelblatt- und
Gesamtdossier-Grenzen.

Der echte Browser-Test lädt ein gemischtes JSON und benutzt «Download →
DOCX» im Titelblatt-Editor. Die exportierte Datei enthält nur Titelblatt-
Felder. Der Gesamtdossier-DOCX bleibt gesperrt und der Download überschreibt
keinen der gespeicherten Teile. PDF/JSON und die bisherigen Vorlagen bleiben
unverändert. Kein neuer Desktop-Word-Test und keine Live-Promotion.
