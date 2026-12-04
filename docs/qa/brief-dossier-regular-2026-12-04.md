# Reguläres Brief-Gesamtdossier (DOCX Next) auf dev

Teil von #232 / #231. Brief hat im geprüften Profil jetzt vier Downloads
im normalen Menü: Titelblatt, Motivationsschreiben, Lebenslauf und das
bearbeitbare Gesamtdossier. Die kombinierte Route verwendet die drei
geprüften Brief-Kompositionen mit getrennten Dokumentabschnitten, nicht die
interne Vorschau und nicht die Modern-Vorlage als Ersatz.

## Profil

- Alle drei Teile verwenden Brief und die im Export unterstützte Sans-Schrift.
- Anschreiben als normaler, unformatierter Text. CV klassisch, persönliche
  Angaben zuerst, fliessende Rubriken in ganzer Breite, keine manuell
  zugewiesenen Folgeseiten.
- Kompakte Kopf- und Fussstreifen ohne abweichende erste Seite. Rechts oder frei
  platziertes CV-Foto; keine freien Rubriken, Rubrik-Pills oder freien CV-/Brief-
  Elemente in diesem Profil.
- Gemischte Dossiers bleiben beim PDF-Fallback. Die drei Einzelrouten bleiben
  unabhängig; ihre Freigabe wird nicht von den anderen Teilen erzwungen.

## Prüfung

Die Tests in `tests/qa/lo-product-roundtrip.qa.ts` laden den regulären Export
aus importierten Projektdateien herunter:

| Fall | Seiten | Varianten |
| --- | --- | --- |
| kurz | 3 | Firma als erstes Empfängerfeld, automatisches CV-Foto |
| lang | 6 | keine Firma, kombinierter Anschreibentext, 17 CV-Praxisstationen, freies CV-Foto |

In beiden Writer-Builds bleibt der Text pro Seite über zwei Speicher-/
Öffnungszyklen gleich. Die Dokumentabschnitte und Feldkennungen bleiben erhalten,
insbesondere das erste Empfängerfeld. Die zwei unterschiedlichen Originalbilder
sind im Paket enthalten; Farbfelder prüfen den sichtbaren Zuschnitt jeweils auf
der richtigen Seite. Die gespeicherten Projektdaten ändern sich nicht.
Das ist keine neue Abnahme in Microsoft Word Desktop.

Modern bleibt unverändert. Damit sind **2 von 39** Vorlagen im jeweiligen
geprüften Profil vollständig unterstützt. #232 bleibt für Seriös und Human
offen. Keine Live-Änderung.
