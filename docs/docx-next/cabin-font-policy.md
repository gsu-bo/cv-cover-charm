# Cabin, Trebuchet MS und Liberation Sans im DOCX

Stand: 2. Dezember 2026 · [#193](https://github.com/modebrecht/cv-cover-charm/issues/193)

Die Reihenfolge ist keine plattformübergreifende Garantie für drei
automatisch aufeinanderfolgende Schriftwechsel. Browser, DOCX-Export und
Zielprogramm treffen jeweils eine eigene Entscheidung.

| Pfad                                                        | Geprüfte Auswahl                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                                                         | Die Option «freundlich» lädt das mitgelieferte Cabin. Der CSS-Stack nennt danach Trebuchet MS, Segoe UI, Tahoma und Sans Serif.                                                                                                                                                                       |
| DOCX Next, normaler Modus ohne vorgegebenes Schriftinventar | Schreibt Trebuchet MS in die Textläufe und Liberation Sans als `w:altName` in die Font-Tabelle. Cabin wird dabei nicht eingebettet. Die tatsächliche Substitution entscheidet der Editor.                                                                                                             |
| DOCX Next, ausdrücklich vorgegebenes Inventar               | Bei vorhandenem Trebuchet MS bleibt diese Schrift. Ist nur Liberation Sans verfügbar, steht Liberation Sans bereits in den exportierten Textläufen. Fehlen beide, wird die Auswahl mit Fehlermeldung abgebrochen.                                                                                     |
| Interner, gesonderter Sidebar-Cabin-Pfad                    | Kann die vier mitgelieferten Cabin-Schnitte einbetten. Die konkrete Studio-3-Datei wurde in [#203](https://github.com/modebrecht/cv-cover-charm/issues/203) in Word Desktop abgenommen. Das gibt weder andere Cabin-Exporte frei noch belegt es die Windows-Substitution für Dateien ohne Einbettung. |

## Laufzeitkontrolle, nicht nur XML

Das synthetische Brief-CV enthält «Käse, Öl, frühe Grüsse – déjà vu.».
LibreOffice 25.8.7.3 (TDF-Build `30742500f2d3eb4366ac312fa33d3dcabdb3eba5`,
LibreOfficeKit) renderte den Text in beiden Varianten vollständig:

- Bei DOCX mit **Trebuchet MS** und dem Hinweis **Liberation Sans** verwendete
  der lokale Writer-Build tatsächlich **Noto Sans**, da Trebuchet MS in
  dieser Umgebung nicht installiert war.
- Bei DOCX mit bereits ausgewähltem **Liberation Sans** verwendete Writer
  tatsächlich **Liberation Sans**.

Die Namen stammen aus den Font-Einträgen der erzeugten PDFs, nicht aus
den DOCX-Namen oder aus einer Vermutung über Windows. Eine neue
Windows-/Word-Substitutionsprüfung wurde nicht ausgeführt.

Der [automatisierte Pakettest](../../tests/unit/docx-next-fonts.test.ts)
kontrolliert die Lauf- und Tabelleneinträge, fehlende Cabin-Einbettung im
normalen Modus und den vollständigen Sonderzeichentext.
