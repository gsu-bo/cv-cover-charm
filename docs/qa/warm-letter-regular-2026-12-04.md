# Warm: regular standalone letter

Scope: `dev`, ordinary **Download → DOCX** for the Warm letter in explicitly chosen Sans, compact header/footer, first-page sender left and plain uncustomised text. The sender must fit as one line per field in the 82 mm sender area. Unsupported settings continue to use PDF. Warm CV and the combined Warm DOCX are not exposed by this change.

The first page retains the 52 mm teal masthead and clipped amber motifs; its sender is editable in a first-page native header frame. The five lines keep their distinct field tags and vertical positions after Writer saves, and do not reappear on later pages. Continuation pages use their smaller native paint and independent source body margins. A custom compact header colour applies where the ordinary browser header is actually visible, not over the first-page template masthead.

Both Writer builds check a short letter with company and default colours and a two-page unified letter without company with custom continuation/header and footer colours. Compare the actual normal browser PDF, native DOCX, both Writer save/reopen cycles, A4, field identities, sender positions, visible words and paint. Writer may store an OOXML alternate representation of a single frame; verify the active choice and the visible rendering rather than counting the same fallback twice. JSON download and restore reproduces the native body XML and sender field identities.

Cover gallery guard: Warm's unreviewed saved-font fixture still blocks the ordinary cover Word route for its font, not because Warm is absent from the list. The internal diagnostic flag remains unable to enable the ordinary combined document. No new Microsoft Word Desktop verification is claimed.
