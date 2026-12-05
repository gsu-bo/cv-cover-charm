# Brief: Kopfzeilenidentitäten stabilisieren (#232)

Erster Schritt des [39-Vorlagen-Rollouts #231](https://github.com/modebrecht/cv-cover-charm/issues/231).
Der vorhandene Brief-Testexport bleibt ein interner Kandidat. Die reguläre
Download-Freigabe und andere Vorlagen bleiben unverändert.

## Ursache und Änderungen

Im [vorherigen Rundlauf](docx-release-decision-2026-12-03.md) schrieb der
Brief-Export pro Innenteil nur die Standard-Kopfzeile. Writer materialisierte
aus ihr eine zusätzliche erste Kopfzeile und duplizierte dabei
`letter.header.surface` und `cv.header.surface`. Sichtbarer Text, Bilder
und Seitenzahl gingen dabei nicht verloren.

Brief verwendet im internen Export jetzt die vorhandene Komposition mit
getrennten Stories für erste und weitere Seiten, wie der geprüfte
Modern-Pfad. Die erste Kopfzeile hat ihre eigene kanonische Identität.
Die Modellprüfung erlaubt ausschliesslich eine namensgetrennte, sonst
identische erste Fusszeile zum vorhandenen Inhalt; beliebige neue
Fusszeilen und die übrigen gesperrten Diagnosemodelle bleiben abgelehnt.
Die Modern-Variante des Testexports erhält diese Änderung nicht.

## Nachweis

Kurze und lange native Brief-Dossiers im TDF- und Ubuntu-Writer 25.8.7.3: alle vier Browser-Rundläufe bestanden. Erste und weitere Seiten behalten die eigenständigen Kopfzeilen-Kennungen. Seitenzahl, sichtbarer Text, Hauptdokument-Kennungen, Originalfoto und geprüfte Crop-Marker bleiben erhalten. Alle sechs Seiten des langen TDF-Falls sind bei 144 dpi pixelgleich zum unveränderten Eingabefall aus #192. 1’584 Unit-Tests bestanden.

## Nächster Schritt

Für ein normales Brief-DOCX-Profil die drei Einzelteile und das ganze
Dossier am regulären Download prüfen. Zuerst die Vorlagen- und
Layoutregeln explizit begrenzen; der aktuelle Brief-Test verlangt drei
vollständige Brief-Teile und ist kein Ersatz für einen eigenen
Einzeldownload. Der bestehende Modern-Download bleibt unverändert.
PDF und JSON dürfen weder Vorlage noch gespeicherten Inhalt verlieren.
