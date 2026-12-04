# Editorial: regular standalone CV

Scope: `dev`, **Download → DOCX** in the CV editor. Explicit **Times** remains Times New Roman in native editable Word fields, using a matching Liberation Serif fallback in the Writer test environments. The CV keeps its reviewed classic full-width flowing layout, compact header/footer and source A4 writing margins. No silent change to existing fonts; other unreviewed configurations keep the PDF fallback. The combined Editorial dossier remains independently gated.

The browser PDF serves as the source for gold compact bands, warm paper and fine frame. Test the default colours and an independent custom solid header/footer, paper and motif strength. Automatic portraits use the actual sheet-relative browser width; the left portrait leaves the measured editable contact rail clear. The fallback retains the original portrait and the same visible crop on Writer save/reopen. No-photo contact measurements use the validated Times family.

Verify left/right automatic photos, free placement and no photo, with short and long cases. Both Writer builds are exercised over two save/reopen cycles: same A4, pages, native text IDs, visible words, portrait bounds and originals. The legacy project JSON round trip reproduces the same native document XML. Browser-PDF JPEG swatches need a 13-level RGB classifier tolerance on this template; the position comparison stays at three pixels, and source/Writer swatches retain the original strict threshold.

Writer QA filter: `Editorial CV regular` in `tests/qa/lo-product-roundtrip.qa.ts`. This is not a new Microsoft Word Desktop check.
