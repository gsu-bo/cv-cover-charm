# Human: regular standalone CV

Scope: `dev`, **Download → DOCX** in the CV editor. Human uses native classic full-width flowing rows with Sans, compact header and footer, and no separate first-page header. Free decorative elements, fixed/half-width rubrics and other unsupported settings keep their existing PDF route. The combined Human dossier is not opened by this change.

The classic automatic portrait is measured against the actual A4 browser sheet so the native crop includes the CSS row scale. A left portrait keeps a separate editable contact rail. The original image is preserved; the verified bounded fallback keeps its crop when LibreOffice rewrites the native picture. The CV uses its own paper/ink, visible upper and lower ellipse and translucent quiet writing surface. Compact colours match the shared chrome without restoring the old oversized descriptor band.

Regression covers left and right automatic position, free photo, no photo, and both one- and two-page documents. The short cases exercise default compact paint; the long cases use custom colours, paper and a changed motif opacity. Compare the ordinary browser PDF and real DOCX download, then save and reopen twice, checking the editable field IDs, visible text, page count, portrait crop/original image and paint. Real PDF and project JSON remain available; importing the backup reproduces the native CV document XML without making a mixed/combined export available.

Writer test filter: `Human CV regular` in `tests/qa/lo-product-roundtrip.qa.ts`, run against TDF and Ubuntu. No new Microsoft Word Desktop review is claimed.
