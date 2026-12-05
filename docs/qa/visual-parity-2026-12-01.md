# Web, PDF und DOCX im Vorlagenvergleich

01.12.2026 · [#227](https://github.com/modebrecht/cv-cover-charm/issues/227) ·
geprüfter Produktstand `19f3a1c78f3925e1fe9ec2a09375f47925f18261` auf `dev`.

- **Web/PDF PASS:** 39 von 39 Browserfällen und 117 Seitenpaare. Sichtbarer
  Text und gemessene Schrift stimmen in Web und kanonischer PDF-Vorlage
  überein. Die Positions- und Grössentoleranz pro gemessenem Element
  beträgt 0,3 mm. Der echte PDF-Download enthält je drei Seiten. Der
  RGB-SSIM der Rasterbilder liegt im Mittel bei 0,993, im Minimum bei 0,975.
- **DOCX PARTIAL:** Ein regulärer Download (Modern) und 38 erwartete Sperren
  im Dossiermenü. Die drei internen Exporte umfassen Brief als Dossier
  sowie Kolumne und Studio 3 als einzelne CV-Seiten. Alle vier Pakete
  öffnen in LibreOffice 25.8.7.3 (LibreOfficeKit) und ergeben zusammen acht
  Vergleichsseiten. Die übrigen 109 Seiten haben in diesem Lauf keinen
  DOCX-Vergleich. Die Galerie verwendet kurze Referenzen mit Testfoto.
  Die DOCX-Fälle verwenden Sans. Kolumne und Studio 3 haben die Sidebar
  rechts. Mehrseitige CVs und Speicherzyklen sind separate Prüffälle.

| DOCX-Fall | PDF/DOCX RGB-SSIM | Sichtbarer Befund im Writer-Render |
| --- | ---: | --- |
| Modern, regulär | 0,942 / 0,862 / 0,797 | Die früher fehlende Sidebar-Fläche ist vorhanden. Bei x = 10,5 mm und y = 207,9 mm liegt sie bei RGB 248/239/240, gegenüber 245/239/239 im PDF. Die CV-Referenz beginnt 3,6 mm tiefer. |
| Brief, interne Dossier-Vorschau | 0,930 / 0,721 / 0,570 | Kopf- und Fussbänder fehlen auf Brief und CV. In beiden Teilen erscheint unten der Name als Textfusszeile. Die Anrede beginnt 8,8 mm tiefer, die Grusszeile 12,9 mm und die CV-Referenz 18,2 mm. |
| Kolumne, interne CV-Vorschau | 0,840 | Foto, rechte Sidebar und Inhalt sind sichtbar. Die linken Querbänder sind kürzer und heller als im App-PDF. |
| Studio 3, interne CV-Vorschau | 0,791 | Foto und rechte Sidebar sind sichtbar. Oben erscheint ein durchgehender dunkler Balken anstelle der hellen Eckfläche. Die Kontaktadresse beginnt 1,7 mm tiefer. |

Die SSIM-Werte für Dossiers folgen der Reihenfolge Titelblatt, Anschreiben,
Lebenslauf. Sie messen Rasterähnlichkeit. Die vertikalen Abstände stammen aus
den PDF-Textrechtecken. Der kurze Studio-3-Fall ergänzt die frühere
Cabin-Abnahme des dreiseitigen CVs in Word Desktop.

[Messwerte aller 117 Seiten](visual-parity-2026-12-01/metrics.csv) ·
[Brief und CV im direkten Vergleich](visual-parity-2026-12-01/brief-chrome.webp) ·
[Historischer Lauf und Reproduktion](../../History/CVCC-227-GALLERY-2026-11-19/README.md)

Für die Reproduktion auf dem geprüften Commit den Modus `gallery` im Workflow
`Dossier Visual Parity` wählen oder die verlinkten lokalen Befehle verwenden.
Der Browserlauf nutzte Playwright 1.56.1 und Chromium 141. Für die stabilen
Writer-Renderings wurde die bereits im Projekt gepinnte 25.8.7.3-Laufzeit mit
dem [LibreOfficeKit-Adapter](../../scripts/docx-next-lo-kit-setup.py) verwendet.
Die nächste gezielte Layoutprüfung in [#201](https://github.com/modebrecht/cv-cover-charm/issues/201)
betrifft die kompakten Brief-Bänder und die überzählige Textfusszeile.

## Brief: kompakte Bänder korrigiert am 02.12.2026

Die interne Vorschau zeichnet die einfarbigen kompakten Kopf- und
Fussbänder von Anschreiben und CV aus den gespeicherten Einstellungen.
Sie verwendet dieselben Brief-Standardfarben wie Web/PDF und entfernt
die automatisch eingefügte Namenszeile aus dem leeren kompakten Footer.
Der Test mit deaktivierter Synchronisation bestätigt, dass eine
eigene Kopfbandfarbe und Fussbandhöhe im CV übernommen werden und der
individuelle Fusszeilentext im Anschreiben erhalten bleibt.

| Prüfung | Ergebnis in LibreOffice 25.8.7.3 |
| --- | --- |
| Kurze Galerie-Referenz | Drei Seiten. Die Bandfarben an der Messstelle stimmen mit dem App-PDF überein (RGB 17/17/17 oben und 76/85/100 unten). |
| Zwei Textänderungen, Speichern und Wiederöffnen | Drei Seiten. «Neues entwickle» im Anschreiben und «Schnupperlehre Netzwerke» im CV sind gespeichert. Die Bandpixel an der Messlinie bleiben gleich, die Fotos bleiben erhalten und «Herr Thomas Weber» steht weiterhin im CV. |
| Langes Dossier, Speichern und Wiederöffnen | Sieben Seiten, davon drei Anschreiben- und drei CV-Seiten. Alle 15 Briefabsätze und 17 Praxisstationen bleiben vorhanden. Alle sechs Innenseiten tragen beide Bänder. |

Die kurze Vorlage stammt aus dem Galerie-Browserfall `reference 1/39 brief`.
Für den langen Fall wurden derselben Galerie-Referenz 15 nummerierte
Absätze und 17 nummerierte Praktikumseinträge gegeben. Das Speichern und
Wiederöffnen lief über die gepinnte Writer-Laufzeit. Vorher und nachher
wurden die Seitenzahl, der Inhalt und die Bandpixel bei x = 9 mm und
y = 2/295 mm geprüft. Die unterschiedlichen Sans-Schriftmetriken und
Textabstände im Brief bleiben eine separate Layoutfrage in #227. Der
reguläre Brief-DOCX-Export ist weiterhin gesperrt. Der reguläre
Modern-Galeriefall hat den separaten Kontrolllauf bestanden.

## Brief: Textfluss der Sans-Vorschau angeglichen am 02.12.2026

Die interne Brief-Vorschau verwendet für einfachen Sans-Brieftext in
der kompakten Gestaltung den gemeinsamen nativen Textfluss. Die
Seitenränder kommen aus der Geometrie des Web-Briefs. Das wirkt sich
auf Absender, Empfänger, Textkörper und Schluss aus. Bei formatiertem
Text, eigenen Rändern oder verschobenen Adressblöcken greift die
bisherige Vorschau-Komposition.

| Messpunkt im kurzen Anschreiben | Vor dem Textfluss-Fix | Danach | Referenz im Web |
| --- | ---: | ---: | ---: |
| Linke Textkante | 20,0 mm | 24,0 mm | 24,0 mm |
| Empfängerblock, Beginn von oben | 68,7 mm | 55,5 mm | 54,3 mm |
| Anrede, Beginn von oben | 115,8 mm | 108,9 mm | 107,4 mm |
| Grusszeile, Beginn von oben | 186,0 mm | 175,1 mm | 173,5 mm |

Die Writer-Messpunkte sind PDF-Textrechtecke, die Web-Werte sind
Oberkanten der zugehörigen DOM-Felder. Die Ähnlichkeit der Briefseite
zwischen App-PDF und Writer steigt im kurzen Fall von 0,751 auf 0,866
(RGB-SSIM, nach der Korrektur der Bänder). Dieselben zwei Textänderungen
bleiben gespeichert. Das kurze Dossier behält drei Seiten, beide
Fotos und alle 80 Inhaltsfeld-Tags. Das lange Dossier behält sieben
Seiten, alle 164 Inhaltsfeld-Tags, 15 Absätze und 17 Praxisstationen
nach Speichern und Wiederöffnen mit LibreOffice 25.8.7.3.

Der vollständige Galerielauf auf dem Stand der Bandkorrektur
`51c5938` besteht 39 Browserfälle und 117 Web/PDF-Vergleiche.
Vier DOCX-Dateien ergeben zusammen acht Vergleichsseiten. Für die
Textflusskorrektur wurden Brief kurz und lang gezielt erneut geprüft.
Der CV-Textfluss und der reguläre Freigabeumfang sind eigene Prüfpunkte.

## Brief: vertikalen Rubrikabstand im CV eingegrenzt am 02.12.2026

Die interne Brief-DOCX-Vorschau verwendet einen kompakten nativen
Zeilenabstand für Rubriktitel und Sprachzeilen. Wo die native Linie unter
dem Titel bereits Platz belegt, kommt kein zweiter Standardabstand hinzu.
Explizit gesetzte Abstände behalten Vorrang. Die reguläre DOCX-Freigabe
bleibt unverändert.

Gleiche kurze Galerie-Referenz mit Foto, Chrom und Sans: «Referenzen»
beginnt in Writer bei 231,2 mm statt 241,8 mm (Web-Box: 227,6 mm;
Writer-Koordinate aus dem PDF-Textrechteck). Nach Speichern und
Wiederöffnen blieb der Messpunkt gleich. Web-Bild und Web/PDF-Messdaten
waren vor und nach der Änderung identisch.

Der kurze und ein längerer Browserexport behielten nach dem Speichern
und Wiederöffnen in der lokalen Writer-Version 26.8.0.0.alpha0 ihre
drei beziehungsweise sechs Seiten sowie den sichtbaren Text. Im langen
Fall waren alle 15 Briefabsätze und 17 Praxisstationen erhalten. Die
lokale Vorabversion erhält nicht alle Inhaltsfeld-Tags beim Speichern:
Im kurzen Fall waren es sowohl vor als auch nach dem Fix 80 beim Export
und dieselben 33 nach dem Speichern. Das ist kein neuer Regressionsbefund
und kein Nachweis für Word Desktop oder die gepinnte Writer-Version.

[LibreOffice- und Word-Befunde zu Bildern und Feldkennungen separat](docx-writer-word-compatibility.md).

## Brief: Fotoausschnitt nach Writer-Save/Reopen

Mit LibreOffice 25.8.7.3 (TDF-Build `30742500f2d3eb4366ac312fa33d3dcabdb3eba5`,
LibreOfficeKit) war der rundeckige, frei platzierte Standard-Fotorahmen
beim ersten Öffnen korrekt. Nach Speichern und Wiederöffnen fehlte der
gelbe untere Bereich des synthetischen Testfotos. Writer hatte den
nativen Bildausschnitt als stark gestreckte Formfüllung wieder gespeichert.
Der Fehler trat trotz unveränderter 80 Feldkennungen und drei Seiten auf.

Die interne Brief-Vorschau nutzt dafür den vorhandenen Formfüllungs-Fallback,
wenn der berechnete Ausschnitt dafür geeignet ist. Native Bildvariante,
Anker, Ausmasse und Original-Bildbeziehung bleiben unverändert; es wird
keine zugeschnittene zweite Bitmap erzeugt. Der normale Download bleibt
gesperrt, andere Vorlagen und Foto-Platzierungen bleiben unverändert.

Der neue Browser-zu-Writer-Test schlägt ohne Korrektur am unteren
Farbmesspunkt im wieder geöffneten PDF fehl. Mit Korrektur bestehen
das kurze und das lange Dossier in genau demselben TDF-Build: drei bzw.
sechs Seiten, 80 bzw. 164 identische Feldkennungen und alle Marker
bleiben erhalten; alle drei Farbmesspunkte stimmen vor und nach dem
Speichern. Die Prüfung ist keine Word-Desktop-Freigabe.

```sh
CV_QA_LO_KIT=/path/to/runtime/lo-kit \
  npx playwright test --config tests/qa/playwright.brief-docx-roundtrip.config.ts
```

Für einen vollständigen Galerielauf lässt sich derselbe Writer-Build bei
der Auswertung explizit wählen. Ohne Parameter verwendet das Skript
weiterhin die System-CLI.

```sh
python scripts/dossier_visual_parity.py --batch-dir /path/to/gallery \
  --sha FULL_SOURCE_SHA --out-dir /path/to/report \
  --libreofficekit /path/to/runtime/lo-kit
```

Das Protokoll erfasst Schnittstelle, Version und Build. Jeder Kit-Aufruf
lädt ein eigenes temporäres Profil. Fehlt eine neue Ausgabe, bricht das
Skript ab, statt ein altes PDF zu übernehmen.

## Drei weitere interne DOCX-Vorschauen: Seitenumbruch sichtbar machen

Die Galerie erfasst jetzt auch die bestehenden Diagnoseexporte für
**Warm**, **Neon** und **Verlauf**. Der normale DOCX-Download bleibt für
alle drei Vorlagen gesperrt; der Browserlauf prüft diese Sperre und
verwendet für die Diagnose dieselben gespeicherten Eingaben wie Web/PDF.

Im festgelegten LibreOfficeKit 25.8.7.3, Build `580(Build:3)`, erzeugen
die kurzen Web/PDF-Referenzen drei Seiten. Im Ausgangstest vor dem
kompakten Galerieprofil erzeugten alle drei vollständigen DOCX-Vorschauen
vier Seiten, davon zwei für den CV. Öffnen, Speichern
und erneutes Öffnen behalten die vier Seiten, den sichtbaren Text sowie
70 (Warm) beziehungsweise 81 (Neon und Verlauf) Inhaltsfeld-Tags bei.

Der Vergleich kennzeichnet diagnostische Zusatzseiten explizit. Er
lässt alle vier Writer-Seiten im Galerie-Artefakt unter
`pagination-diagnostics/` und berechnet für
diese Dossiers keine irreführenden 1:1-SSIM-Werte. Für reguläre
Exporte, CV-Einzelvorschauen und fehlende erwartete Seiten bleibt die
strenge Seitenzahlprüfung unverändert. Diese Daten sind ein
reproduzierbarer Befund für [#227](https://github.com/modebrecht/cv-cover-charm/issues/227),
keine Exportfreigabe.

Der vollständige Ausgangslauf bestätigte 39 Vorlagen, 117 Web/PDF-
Seitenpaare, acht direkt vergleichbare Writer-Seiten sowie zwölf
separat dokumentierte Diagnose-Seiten.

Für einen reproduzierbaren Save/Reopen-Nachweis kann demselben
Galerie-Befehl `--verify-diagnostic-roundtrips` hinzugefügt werden.
Die Option benötigt `--libreofficekit` und prüft nur die explizit
markierten internen Layout-Diagnosen. Der Bericht hält fest, ob
Seitenzahl, sichtbarer Text pro Seite und sämtliche Inhaltsfeld-Tags
(einschliesslich mehrfacher Vorkommen) beim Wiederöffnen erhalten bleiben.
Ein festgestellter Unterschied bleibt im Bericht sichtbar und setzt den
Exit-Status auf Fehler. Der Text-/Feldvergleich prüft keine
Bildpixel und bestätigt keine Microsoft-Word-Kompatibilität.

## Kompakter Galerie-CV für Neon und Verlauf

Für Neon und Verlauf wählt allein die Galerie eine explizite kompakte
CV-Komposition mit bestehenden editierbaren Lesezeilen, Kontaktspalten
und der kompakten Fusszeile. Sie gilt nur bei durchgehend fliessenden,
vollbreiten Standardrubriken auf Seite 1 und ohne freie Elemente oder
eigene Kontaktüberschrift. Das normale Download-Gate und die bisherige
manuell aufrufbare interne Vorschau bleiben unverändert.

Im kurzen Browserfall wird der CV von Neon und Verlauf wieder auf einer
statt auf zwei Seiten ausgegeben. Das vollständige Dossier hat damit
drei statt vier Seiten. Titelblatt, Brief und die vom Nutzer eingegebenen
CV-Texte bleiben unverändert. Die abgeleitete Standardrubrik «Kontakt»
wird nicht doppelt ausgegeben. Der neue Export enthält 80 Feld-Tags, die
nach erneutem Öffnen in beiden Writer-Builds zusammen mit dem
sichtbaren Text erhalten. Der Textvergleich vereinheitlicht nur die
Extraktion des Aufzählungszeichens am Zeilenanfang. Warm bleibt bei
vier Seiten eine separat gekennzeichnete Diagnose. Die Seitenzahl-
Übereinstimmung ist keine vollständige visuelle Abnahme oder Freigabe.

Beim Bildfall mit links positioniertem Porträt schiebt Writer Absätze,
aber nicht die native Kontakttabelle aus dem Bildbereich. Das kompakte
Galerieprofil reserviert deshalb die Bildbreite samt Abstand für diese
Tabelle. In beiden Writer-Builds beginnen die Adressen vor und nach
Speichern/Wiederöffnen 4,4 mm rechts vom Bildrand. Kein Textrechteck
überschneidet das Porträt; drei Seiten und alle 80 Feld-Tags bleiben je
Dossier erhalten. Die anderen Exportpfade sind unverändert.

## Warm: Kopfband und einseitiger CV im Galerie-Prüffall

Die kurze interne Warm-Vorschau übernimmt das 32-mm-Kopfband und die
Kontaktzeilen-Gruppierung (Name, Adresse/Ort, Telefon/E-Mail) aus Web/PDF.
Die beiden goldenen Formen bleiben im Kopfband. Die fünf Kontaktfelder
behalten ihre eigenen editierbaren Kennungen, auch bei gruppierten
Zeilen. Ein eigener Kopftext bleibt beim bisherigen Header-Aufbau.

Der Dossier-Prüffall hat statt vier nun drei Seiten. Der CV-Titel beginnt
in Writer bei 43,7–44,0 mm statt 54,3 mm (Web/PDF: 44,5 mm). Das Foto
überlappt keine Textrechtecke. Beide Writer-Builds bewahren beim
Speichern und Wiederöffnen drei Seiten, den Text, alle 69 Tags im
Hauptdokument und alle 20 Header-Tags. Nur die doppelte Standardrubrik
«Kontakt» und der nicht im Web angezeigte, automatisch gesetzte CV-Fussname
entfallen im Vergleich zum Ausgangsexport. Titelblatt, Brief und
regulärer Downloadpfad bleiben unverändert. «Referenzen» liegt weiterhin
rund 32 mm tiefer als in Web/PDF; die visuelle Abnahme bleibt offen.


## Getrennte Feldprüfung für Hauptdokument, Kopf und Fuss

Mit `--verify-diagnostic-roundtrips` protokolliert die Galerie nun auch
die Feldkennungen in verknüpften Kopf- und Fusszeilen. Hauptdokument und
Kopfzeilen müssen dieselben Kennungen und dieselbe Anzahl je Kennung
behalten. LibreOffice kann einen geerbten Fuss separat für die erste
Seite speichern. Der Bericht zeigt die zusätzlichen Kopien an, erlaubt
aber weder verlorene noch neue Fuss-Kennungen. Die sichtbaren Texte
werden weiterhin pro Seite verglichen.


## Automatischer Foto-Freistand im kurzen Galerie-Fall

Für Warm, Neon und Verlauf prüft derselbe Writer-Roundtrip jetzt auch
das CV-Porträt. Das Prüfskript identifiziert das benannte Bild anhand
seiner gespeicherten DOCX-Grösse auf der ersten CV-Seite, sucht
überschneidende Textrechtecke und vergleicht Ausschnitt, Maske und
Position nach dem Wiederöffnen. Bis zu 0,25 pt Abweichung sind als
Rundung zulässig. Eine echte Überschneidung, ein veränderter Ausschnitt
oder ein nicht eindeutig identifizierbares Bild lassen den
ausdrücklich aktivierten Prüflauf fehlschlagen. Andere Vorlagen und
normale Downloads bleiben unverändert.

## Warm: Abstand der CV-Zeilen zum App-PDF verkleinert am 03.12.2026

Nur die kompakte interne Warm-Galerie verwendet dichtere native
Zeilenabstände für die CV-Einträge. Der Abstand bleibt relativ zur
Schriftgrösse; weder Schriftgrösse noch Rubriken, Titelblatt, Brief
oder normaler Export ändern sich.

Im kurzen Galeriefall rückt die Oberkante von «Referenzen» in Writer
von 248,7–248,9 mm auf 235,1–235,3 mm; im App-PDF liegt sie bei 217,0 mm.
Die Abweichung sinkt damit von rund 32 auf 18 mm. Beide Writer-Builds
bewahren drei Seiten, denselben sichtbaren Text, alle 69 Feldkennungen
im Hauptdokument und alle 20 Kopfzeilenkennungen. Das Porträt deckt
keinen Text ab. Titelblatt und Anschreiben wurden im Vorher-/Nachher-
Vergleich identisch gerendert. Die unterschiedliche Schriftdarstellung
und die verbleibenden Abstände sind keine visuelle Freigabe.

Der eigenständige Browser-zu-Writer-Test prüft zusätzlich, dass die
«Referenzen»-Abweichung im kurzen Fall unter 25 mm bleibt. Im langen
Fall müssen 16 Praxisstationen und alle 16 Endmarkierungen der
mehrzeiligen Beschreibungen genau einmal, in derselben Reihenfolge
und über mehrere CV-Seiten erhalten bleiben. Beide Fälle vergleichen
sichtbaren Text und die Kennungen des Hauptdokuments vor und nach
Speichern/Wiederöffnen. Die reguläre DOCX-Sperre wird mitgeprüft.

```sh
CV_QA_LO_KIT=/path/to/runtime/lo-kit \
  npx playwright test --config tests/qa/playwright.warm-docx-roundtrip.config.ts
```

## Warm 2 und Warm 3: native Vergleichsquellen erfasst

Die Galerie nimmt die bereits vorhandenen nativen Modelle von Warm 2
und Warm 3 erstmals aus denselben gespeicherten Eingaben wie Web/PDF
auf. Sie prüft weiter, dass beide regulären DOCX-Downloads gesperrt
sind. Exportiert wird nur in das Galerie-Artefakt, nicht über ein
neues Bedienelement.

Beide kurzen Testfälle haben im App-PDF drei Seiten, in Writer
dagegen fünf: Das Titelblatt und der CV laufen je auf eine zweite
Seite. Beide Writer-Builds behalten beim Speichern und Wiederöffnen
alle fünf Seiten, denselben sichtbaren Text, alle 83 Kennungen im
Hauptdokument und alle vier Kopfzeilenkennungen. Die Galerie zeigt
die Seiten deshalb als Umbruchdiagnose statt als 1:1-Vergleich.
Es ist keine Freigabe der Vorlagen.

## Warm: Kontaktzeile vollständig im Kopfband

Beim kurzen internen Warm-CV reichte die weisse Zeile mit Telefon
und E-Mail bis 34,7 mm von oben und damit aus dem 32-mm-Farbband
heraus. Der DOCX-Text war vorhanden, aber am Bandende schlecht
lesbar. Die kompakte Galerie richtet die editierbaren Kontaktzeilen
nun nach der Höhe des Kopfbandes aus. Eine ausdrücklich gesetzte
vertikale Verschiebung bleibt zusätzlich wirksam.

Im Browserfall reicht die letzte Zeile im Writer-PDF nach der
Korrektur bis 26,8 mm statt 34,7 mm. Die Position bleibt nach
Speichern und Wiederöffnen gleich. Der kurze Writer-Test prüft
die Zeile vor und nach dem Wiederöffnen gegen die Bandkante.
Normaler Download, frei eingegebener Kopftext, Titelblatt und
Anschreiben werden nicht umgestellt.

## Warm 2 und Warm 3: Zusatzseiten in der internen DOCX-Galerie korrigiert

Das Titelblatt verwendet eigene, an der Web-Vorlage orientierte Ränder
statt der tieferen Ränder von Anschreiben und Lebenslauf. Kontakt und
Beilagen bleiben im editierbaren Textfluss. Im CV hält nur das interne
Galerieprofil Datum und Eintrag sowie Sprache und Niveau nebeneinander.
Die Kontaktzeilen reservieren bei einem linken Porträt einen eigenen
Abstand, damit die native Tabelle das Foto nicht überdeckt.

Beide kurzen Referenzdossiers passen in Writer auf **drei statt fünf
Seiten**, also je eine Seite für Titelblatt, Anschreiben und CV. Die
Galerie behandelt eine weitere Zusatzseite bei diesen beiden kurzen
Quellen jetzt als Fehler. Der separate Browser-/Writer-Test verlangt
auch ohne Foto drei Seiten und prüft bei langen CVs alle 16 zusätzlichen
Praxisstationen und die 16 Beschreibungsenden nach Speichern und
Wiederöffnen. Die sichtbare Seiteneinteilung und Feldkennungen bleiben
dabei erhalten. Die regulären DOCX-Downloads bleiben gesperrt; der
Seitenumbruchtest verlangt keine pixelgleiche Darstellung oder Word-Abnahme.
