# DOCX: Save/Reopen-Befunde in LibreOffice und Microsoft Word

Stand: 2. Dezember 2026 · [LibreOffice #202](https://github.com/modebrecht/cv-cover-charm/issues/202) · [Word Desktop #203](https://github.com/modebrecht/cv-cover-charm/issues/203)

Seitengrösse, sichtbarer Inhalt, originale Fotopixel, Zuschnitt und semantische
Feldkennungen (SDT-Tags) sind getrennte Prüfpunkte. Ein korrekt angezeigtes
Foto oder ein vollständiger sichtbarer Text belegt nicht den Erhalt der
ursprünglichen Bilddaten oder der Feldkennungen.

## LibreOffice Writer: beobachtete Grenzen

| Fall und Laufzeit                                                                                                                                                                            | Befund nach Speichern und Wiederöffnen                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Brief intern, lokaler Writer **26.8.0.0.alpha0**, kurzer Galerie-Fall vor und nach [`af13cea`](https://github.com/modebrecht/cv-cover-charm/commit/af13cea74d7caffeaf07becf7efdbe8d404b56cd) | Drei Seiten und sichtbarer Text bleiben erhalten. Jeweils dieselben 80 Feldkennungen vor und dieselben 33 nach dem Speichern: Der Rubrikabstand-Fix führt keinen zusätzlichen Feldverlust ein. Dies ist kein Befund für die stabile Version.                                                                                                                                                                                                                                         |
| Brief intern, **25.8.7.3 / LibreOfficeKit**, separat am Stand [`51c5938`](https://github.com/modebrecht/cv-cover-charm/commit/51c5938490f0932f273adeb22b3869624ea13631) geprüft              | Kurzes und langes Dossier behalten drei bzw. sieben Seiten und alle 80 bzw. 164 Feldkennungen. Beide Fotos im kurzen Fall bleiben im Rendervergleich pixelgleich. Die neueren Bytes von `af13cea` wurden damit nicht erneut in der stabilen Version geprüft.                                                                                                                                                                                                                         |
| Foto-Kontrollen, **25.8.7.3 / LibreOfficeKit**                                                                                                                                               | Beim separat geprüften runden Ausschnitt ersetzt Writer die 120×180-Quelle durch ein zugeschnittenes 96×96-Bild. Sichtbarer Rahmen und Ausschnitt bleiben erhalten, der ursprüngliche Bildausschnitt kann aber nicht aus der gespeicherten Datei wiederhergestellt werden. Die separat geprüften Rechtecke und Ellipsen ohne Zuschnitt behalten die Originalpixel. Beim zugeschnittenen Rechteck bleiben die Originalpixel erhalten, die exakten Zuschnittswerte ändern sich leicht. |
| Foto-Kontrollen, **26.8.0.0.alpha0 / soffice CLI**                                                                                                                                           | Der Kontrollfall mit Foto verliert fünf von acht Tags trotz vollständigem Text und korrekter sichtbarer Bildgeometrie. Der Fall ohne Foto erhält sieben von sieben. Auch ein Rechteck ohne Zuschnitt kann Tags verlieren, obwohl seine Originalpixel erhalten bleiben. Engine-Version und Schnittstelle unterscheiden sich; eine eindeutige Ursache ist damit nicht belegt.                                                                                                          |

Nachweise: [Brief-Messprotokoll](visual-parity-2026-12-01.md) ·
[Foto- und Feldidentitätskontrollen](../docx-next/sidebar-picture-identity-status.md) ·
[Rahmen- und Zuschnittmatrix](../docx-next/sidebar-picture-frame-status.md).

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
