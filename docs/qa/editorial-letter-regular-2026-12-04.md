# Editorial: regular standalone letter

Scope: `dev`, ordinary **Download → DOCX**, with explicit **Times**, compact header and footer, and no separate first-page header. The native Word runs retain Times New Roman. This does not set a different default for old projects or silently exchange Georgia. Distinct application scopes require independent acceptance: the combined Editorial export and its standalone CV are still not released.

The native text flows on the source A4 content box, while retaining the thin Editorial outline on the resolved paper. The first short case uses the default gold-brown bands and a company address. The second case uses custom solid bands and paper plus a unified letter field without company, yielding two pages. Degenerate frames, unsupported rich formatting, free elements, or alternate font settings remain outside this profile.

Compare the actual browser PDF and regular DOCX for one/two A4 pages, border, paper, compact colours and native text fields. Verify each in TDF and Ubuntu Writer over two save/reopen cycles. Test the ordinary JSON download and reimport on the long case, with identical document XML afterwards. The three saved project parts are not modified by Word/PDF exports.

Run `Editorial letter regular` in `tests/qa/lo-product-roundtrip.qa.ts`. No new Microsoft Word Desktop review is claimed.
