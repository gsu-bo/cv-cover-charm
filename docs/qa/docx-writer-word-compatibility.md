# DOCX: Save/Reopen-Befunde in LibreOffice und Microsoft Word

Stand: 3. Dezember 2026 · [LibreOffice #202](https://github.com/modebrecht/cv-cover-charm/issues/202) · [Word Desktop #203](https://github.com/modebrecht/cv-cover-charm/issues/203)

Seitengrösse, sichtbarer Inhalt, originale Fotopixel, Zuschnitt und semantische
Feldkennungen (SDT-Tags) sind getrennte Prüfpunkte. Ein korrekt angezeigtes
Foto oder ein vollständiger sichtbarer Text belegt nicht den Erhalt der
ursprünglichen Bilddaten oder der Feldkennungen.

## LibreOffice Writer: Nachprüfung auf `dev` am 3. Dezember

Getesteter Produktstand: [`4c350ae`](https://github.com/modebrecht/cv-cover-charm/commit/4c350aec078ad7aea8a5e66800360b09518eae21).
Beide stabilen LibreOfficeKit-Builds wurden separat geprüft: TDF
`25.8.7.3 30742500f2d3eb4366ac312fa33d3dcabdb3eba5` und Ubuntu
`25.8.7.3 580(Build:3)`.

### Interne Brief-Vorschau

Die zwei aktuellen Browser-Fixtures behalten pro Build nach Save/Reopen die
drei bzw. sechs Writer-Seiten, den Text pro Seite und alle **80 bzw. 164**
Inhaltsfeld-Tags im Hauptdokument. Das originale 160×200-PNG bleibt mit
identischen dekodierten Pixeln im Paket, der sichtbare CV-Ausschnitt in der
Farbprobe stabil. Writer legt in beiden Fällen vier zusätzliche Vorkommen der
zwei Kennungen `cv.header.surface` und `letter.header.surface` in Kopfzeilen
ab. Das sind Wiederholungen der Seitengestaltung und keine verlorenen
Textfelder. Der reguläre Brief-DOCX-Download bleibt im Test gesperrt.

Der ältere, anders befüllte Langfall am Stand `51c5938` hatte sieben Seiten;
seine Seitenzahl ist kein Sollwert für den aktuellen Browser-Fixture. Im
historischen **26.8.0.0.alpha0**-Kurztest blieben von 80 Body-Tags nur 33
erhalten, bei gleichbleibend sichtbarem Text. Dieser Verlust wurde auf dem
aktuellen Export in beiden stabilen Builds nicht beobachtet. Die Alpha und
ihre CLI wurden nicht erneut als Freigabeumgebung getestet.

### Reguläre Modern-Downloads

Vier echte Browser-Downloads (einseitiger CV links/rechts, zweiseitiges
Anschreiben, dreiseitiges Dossier) wurden in beiden Builds je zweimal
gespeichert und wieder geöffnet. Seitenzahl und sichtbare Wörter pro
Seite blieben über alle 16 Zyklen gleich, ebenso die Originalpixel aller
enthaltenen Fotos. Die einzelnen CVs behalten alle 43 und das Anschreiben alle
27 Body-Tags.

**Empfängerfeld im Modern-Dossier korrigiert:** Am oben verlinkten
Baseline-Commit fehlte ab dem zweiten Writer-Speichern genau
`letter.recipient.company` (69 von 70 Body-Tags). Der Firmenname blieb sichtbar.
Die erste Tabellenzelle des Empfängerblocks beginnt jetzt mit einem ungetaggten
Absatz von einem Twip (0,018 mm). Der eigentliche Text behält seine ursprüngliche
Feldkennung; an Anordnung, Feldinhalt, Fotos und Download-Freigabe ändert sich nichts.
Der Einzelbrief verwendet unverändert die bisherige Ausgabe.

Der [Produkttest](../../tests/qa/playwright.lo-product-roundtrip.config.ts)
speichert mit gesetztem `CV_QA_LO_KIT` die echten Browser-Downloads dreimal
nacheinander und rendert nach jedem Wiederöffnen. Auf TDF und Ubuntu bleiben
die Body-Tags, sichtbaren Wörter pro Seite und die Seitenzahl im Dossier mit
Firma, im Dossier ohne Firma (Ansprechpartner ist das erste Feld), im
vierseitigen Dossier mit kompaktem Kopf und zweiseitigem Anschreiben sowie im
zweiseitigen Einzelbrief erhalten. Der Vergleich der ersten Writer-Ausgabe
mit der Baseline ergibt im dreiseitigen Kontaktdossier bei 144 dpi keine
abweichenden Pixel. Im Paketvergleich ändert sich nur der neue Absatz im
Hauptdokument, nicht die Bilder oder die Einzel-Downloads. Kein neuer
Word-Desktop-Nachweis und keine breitere Freigabe aus
[#192](https://github.com/modebrecht/cv-cover-charm/issues/192).

### Nicht freigegebene Foto- und Tabellenkontrollen

Die Kontroll-DOCX wurden aus dem aktuellen Checkout neu erzeugt. Beide Builds
lieferten übereinstimmend:

| Kontrolle                                                  | Ergebnis beim Save/Reopen                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8 minimale Feld-/Tabellenkontrollen, je 3 Seiten           | Alle Inhaltsfeld-Tags und der sichtbare Text bleiben erhalten. In 6/6 Tabellenfällen fehlt danach die programminterne Tabellenkennung `cv.identity.container` (`w:tblCaption`), auch ohne Foto. Das ist nicht der Verlust einer sichtbaren Beschriftung oder eines Textfeld-Tags. |
| 4 runde beschnittene Fotokontrollen aus diesen acht Fällen | Die Originalpixel gehen verloren: 120×180 wird zu 96×96. Die sichtbare Form, der Rahmen und die Bildposition bleiben stabil.                                                                                                                                                      |
| Rahmenkontrollen ohne Zuschnitt                            | Rechteck und Ellipse behalten Originalpixel und Zuschnittswerte.                                                                                                                                                                                                                  |
| Rahmenkontrolle mit rechteckigem Zuschnitt                 | Die Originalpixel bleiben erhalten; die nativen Zuschnittswerte ändern sich leicht (links 8400 → 8378 von 100000). Der strikte Rahmenlauf stoppt erwartungsgemäss hier; sein vierter Fall ist kein zusätzlicher Laufnachweis.                                                     |

Die ältere Alpha/CLI-Kontrolle mit Foto verlor fünf von acht Inhaltsfeld-Tags,
der Kontrollfall ohne Foto behielt sieben von sieben. Da sich Laufzeit und
Schnittstelle unterscheiden, ist keine Ursachenattribution belegt. Die
stabilen Kontrollläufe zeigen keinen Verlust von Inhaltsfeld-Tags, entkräften
aber weder den Verlust der Tabellenkennung noch den der Originalpixel.

Die runden Kontrollfälle sind kein Wiederauftreten der reparierten
regulären Modern-Fotofehler: Dort sind die Originalbilder und der sichtbare
Ausschnitt im [Masonry-Nachweis](masonry-portrait-2026-12-03.md) und
[Sidebar-/Titelblatt-Nachweis](modern-sidebar-portrait-2026-12-03.md)
separat belegt. Ungetestete Fotovarianten bleiben in
[#198](https://github.com/modebrecht/cv-cover-charm/issues/198), die nicht
freigegebenen Sidebar-Kandidaten in
[#188](https://github.com/modebrecht/cv-cover-charm/issues/188) und
[#191](https://github.com/modebrecht/cv-cover-charm/issues/191).

Nachweise: [Brief-Messprotokoll](visual-parity-2026-12-01.md) ·
[Foto- und Feldidentitätskontrollen](../docx-next/sidebar-picture-identity-status.md) ·
[Rahmen- und Zuschnittmatrix](../docx-next/sidebar-picture-frame-status.md).
Die reproduzierbaren Befehle sind in diesen Berichten und in
[`playwright.brief-docx-roundtrip.config.ts`](../../tests/qa/playwright.brief-docx-roundtrip.config.ts)
referenziert.

## Microsoft Word Desktop: separat beobachtet

- Im dokumentierten [Word-Rücklauf für den Sidebar-Kandidaten](docx-next-sidebar-word-return-24okt.md)
  blieben Original-PNG (1920×2880), Zuschnitt und 28×35-mm-Rahmen erhalten.
  Alle 145 Feldvorkommen waren zuordenbar; 144 hatten exakten Text. Das
  ist ein einzelner Word-Rücklauf, kein Nachweis für zwei unberührte
  Speicherzyklen oder andere Exporte.
- [Studio 3 mit Cabin](https://github.com/modebrecht/cv-cover-charm/issues/203)
  wurde als dreiseitiger Fall in Word Desktop abgenommen. Die Bearbeitung,
  das Foto auf Seite 1 und die Referenz auf Seite 3 wurden geprüft. Eine
  vollständige technische SDT- oder Originalpixelprüfung wurde dafür
  nicht ausgewiesen.

## Konsequenz für die Freigabe

Die [Projektregel](../../AGENTS.md#docx-verification) bleibt unverändert:
Automatisierte Prüfungen und bestandener LibreOffice-Save/Reopen reichen
für den konkret geprüften Fall. Writer-Befunde sind keine Word-Befunde
und umgekehrt. Aufgezeichnete Foto-, Zuschnitt- oder Feldverluste werden
nicht durch eine grüne Sichtprüfung aufgehoben. Dieses Protokoll erteilt
keine breitere Exportfreigabe und fordert keinen weiteren manuellen Word-Test.
