# Regulärer Brief-Lebenslauf (DOCX Next) auf dev

Teil von #232 / #231. Der normale DOCX-Download im CV-Editor verwendet für
Brief/Sans die Lesereihen und das gemeinsame Kontaktraster des nativen
Brief-Modells. Er bearbeitet ausschliesslich den CV; die Vorlagen und Inhalte
von Titelblatt und Brief müssen dafür nicht umgestellt werden.

Der geprüfte Umfang ist klassischer Dokumentfluss: persönliche Angaben zuerst,
gefüllte Rubriken in voller Breite, mit automatisch fliessenden Folgeseiten.
Kompakte, gleichbleibende Kopf- und Fussstreifen; keine freie Rubrikposition,
Rubrik-Pills, freien CV-Elemente, manuell zugeteilten Folgeseiten oder
Masonry-/Sidebar-Komposition. Ein frei positioniertes **Porträt** ist davon
getrennt und für den geprüften Zuschnitt unterstützt. Nicht unterstützte
Konfigurationen können weiter als PDF exportiert werden. Automatische oder
explizit rechts gesetzte Porträts übernehmen die Breite des tatsächlichen
Web-Rahmens. Links neben dem Kontaktraster gesetzte Porträts bleiben separat
gesperrt: Ihre Überlappungsfreiheit ist noch nicht belegt.

Der Browser misst das persönliche Raster, wenn die vorhandene Messung auf
das Foto-freie Raster anwendbar ist. Brief nutzt für das kompakte Band keine
Modern-Masonry- oder Sidebar-Messwerte. Im DOCX bleibt das Porträt natives
Bild und behält seine Originalpixel; der bestehende Format-Fallback gilt
ausschliesslich für das Brief-CV-Einzelprofil. Das Modern-Profil wurde nicht
erweitert.

## Nachweis

- Echter Browser-Download aus älterer gemischter Projekt-JSON, einseitig ohne
  Foto, mit freiem quadratischem Foto und mit automatisch gesetztem
  Hochformatfoto. Der lange Fall enthält 17 Praxisstationen und drei Seiten.
- LibreOffice Writer (TDF und gepinnter Ubuntu-Build): zweimaliges
  Speichern/Öffnen; native Feldkennungen, sichtbarer Text pro Seite,
  unveränderte Originalpixel und sichtbare Crop-Marker bleiben erhalten.
  Das A4-Format und die sichtbare Position des automatisch gesetzten
  Porträts stimmen im geprüften Fall mit Web überein. Das ist kein neuer
  Microsoft-Word-Desktop-Test.
- Das normale PDF bleibt verfügbar. JSON-Sicherung und Wiederimport behalten
  Brief, den klassischen Modus und die gespeicherten Einträge.
- Das Brief-Gesamtdossier ist weiterhin nicht regulär verfügbar. Modern bleibt
  die einzige vollständig unterstützte Vorlage. Keine Live-Freigabe.
