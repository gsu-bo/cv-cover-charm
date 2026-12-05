# Brief: reguläres Anschreiben als DOCX auf dev (#232)

Die Vorlage «Brief» unterstützt nun zusätzlich zum Titelblatt das
**einzelne Anschreiben** als reguläres, bearbeitbares DOCX. Der überprüfte
Umfang ist einfacher Text mit Sans-Schrift und einheitlichem kompaktem
Kopf-/Fussstreifen. Rich Text, freie Elemente, abweichende erste
Kopfzeilen sowie andere ungetestete Einstellungen behalten PDF als
Ausweichformat. Der Brief-CV und das Brief-Gesamtdossier werden mit diesem
Schritt nicht freigegeben.

Der normale Download nutzt die vorhandene native Brief-Kompaktkomposition
und verlangt, dass die geprüfte Absatzlogik tatsächlich angewendet werden
kann. Die interne Vorschau behält ihre bisherige tolerantere Logik.
Ein Ein-Twip-Absatz schützt das erste Empfängerfeld beim Speichern, auch
wenn keine Firma eingetragen ist. Das gespeicherte Projekt und die Auswahl
anderer Dokumentteile bleiben unverändert. Modern bleibt auf dem bisherigen
Pfad.

## Nachweis

Echte Downloads aus dem Anschreiben-Editor: eine Seite aus altem JSON mit
Firma sowie zwei Seiten im kombinierten Textfeld ohne Firma. Beide Fälle
wurden auf den stabilen TDF- und Ubuntu-Writer-Builds zweimal gespeichert
und wieder geöffnet. Text pro Seite, Hauptdokument-Feldkennungen und
Seitenzahl bleiben gleich; die Prüfabschnitte sind sichtbar. Kleine
Rasterproben bestätigen die kompakten Bänder nach dem Speichern.
Der reguläre zweiseitige Modern-Brief bestand zusätzlich den TDF-Rundlauf.

Die Tests prüfen, dass das gespeicherte Projekt unverändert bleibt, das
DOCX nur Brief-Felder enthält und der nicht freigegebene Dossier-Download
gesperrt bleibt. 1’585 Unit-Tests, die QA-Typprüfung und der Build sind grün.
Keine Word-Desktop-Neuabnahme oder Live-Promotion.
