# Human: regular standalone letter

Scope: `dev`, ordinary **Download → DOCX** in the letter editor, not a diagnostic switch. Requires an explicit **Sans** override, compact solid-colour or template-default chrome, no separate first-page header and the existing bounded native plain-text flow. Human CV and combined DOCX remain outside this release.

- Preserve the normal A4 content box, readable palette, actual paper, and editable recipient, subject and body. Keep the first recipient field in its native address table after repeated Writer saves.
- Recreate the default organic masthead, not the obsolete tall descriptor band. The gradient and the two rotated clipped washes are decoration within the compact band. A custom solid header replaces that treatment, not the paper or the sheet motifs. On the first page the washes share the existing small body-owned band, rather than being buried by it or creating a selectable page-sized body image.
- Match the actual browser PDF's overlapping lower-left motifs, including the saved opacity. This is deliberately independent of the legacy Human diagnostic and of the title-page visuals. No new semantic text is rasterized.

Browser fixtures:
1. A short former split-field letter with company, with default paper and header/footer colours. Retains salutation, closing and signature.
2. A two-page unified letter without company, with a custom paper colour, custom synced header/footer and adjusted motif opacity. The real JSON backup restores the same native document XML.

For each case the actual browser PDF is the source for A4 and colour comparisons (both pages when present). The real DOCX is independently opened, saved and reopened twice in LibreOffice Writer. Page count, visible words, editable field tags and sampled background/header/footer paint are verified. PDF and DOCX downloads do not change any of the three saved parts.

Run `tests/qa/lo-product-roundtrip.qa.ts -g "Human letter"` with the Writer QA configuration; check with official TDF and Ubuntu builds. This is not a new Microsoft Word Desktop check.
