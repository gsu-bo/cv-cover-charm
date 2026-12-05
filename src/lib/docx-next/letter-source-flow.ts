import { usesCompleteLetterFlow } from "@/components/letter/complete-body";
import type { DocBlock, DocumentPart, Paragraph, TableBlock } from "./model";
import type { DossierAppSnapshot } from "./source";
import { nativeTextHeightMm } from "./layouts";
import { resolveLetterPalette } from "@/components/letter/letter-paper";
import { letterPageGeometry } from "@/components/letter/layout-system";
import { datedFlowAfterMm as tableFlowAfterMm, NATIVE_BOUNDARY_HEIGHT_MM } from "./flow-boundaries";
import { resolveDossierChromeSnapshot } from "@/lib/dossier-resolved-chrome";
import { DEFAULT_DOSSIER_CHROME_STATE } from "@/lib/dossier-chrome";
import { onColorRoles } from "@/components/cv/palette";
import { ensureFirstHeader } from "./page-artwork";
import { color } from "./colors";
import { isBriefWordFont, wordFont } from "./fonts";
import { registeredAppLetterProfile } from "./templates";

const MAX_KEPT_LETTER_FLOW_MM = 80;
type SourceLetterTemplate = DossierAppSnapshot["letter"]["design"]["template"];

/** The source-only part of the existing renderer gate also drives download availability. */
export function sourceLetterFlowInputIssue(
  source: DossierAppSnapshot,
  template: SourceLetterTemplate = "modern",
): "rich-text" | "layout" | null {
  const { data, design } = source.letter;
  const profile = registeredAppLetterProfile(template);
  if (data.richTextHtml?.trim()) return "rich-text";
  const customised = [
    design.senderTypography,
    design.recipientTypography,
    design.subjectTypography,
    design.bodyFont,
    design.bodyFontSizePt,
    design.dateFont,
    design.dateFontSizePt,
    design.salutationFont,
    design.salutationFontSizePt,
    design.closingFont,
    design.closingFontSizePt,
    design.signatureFont,
    design.signatureFontSizePt,
    design.attachmentsFont,
    design.attachmentsFontSizePt,
  ].some((value) => value !== undefined && value !== null);
  if (
    design.template !== template ||
    (template === "brief"
      ? !isBriefWordFont(design.font) || !isBriefWordFont(design.fontOverride ?? design.font)
      : (profile ? design.fontOverride : (design.fontOverride ?? design.font)) !==
        (profile?.font ?? "sans")) ||
    customised ||
    !data.text.trim() ||
    !data.betreff.trim() ||
    (profile?.senderMasthead && !!design.senderAlign && design.senderAlign !== "left") ||
    (!usesCompleteLetterFlow(data) &&
      (!data.anrede.trim() || !data.gruss.trim() || !data.unterschrift.trim())) ||
    !(data.ort.trim() || data.datum.trim()) ||
    data.images?.length ||
    (data.grussAbstandMm !== undefined && data.grussAbstandMm !== 4) ||
    (data.unterschriftAbstandMm !== undefined && data.unterschriftAbstandMm !== 1) ||
    design.ruleAfterSender ||
    design.ruleAfterRecipient ||
    design.ruleAfterSubject ||
    Object.keys(source.settings.fieldStyles ?? {}).some((id) => id.startsWith("letter.")) ||
    source.settings.margins?.letter
  )
    return "layout";
  return null;
}

/** Source spacing for bounded plain Sans letters, including the opt-in Brief preview.
 * All line heights remain growable.
 * CSS div lines have no paragraph margin; explicit blank lines own their space.
 * Compact chrome keeps the plain sender in the body; contact chrome owns it
 * in the header. Custom typography/spacing and rich structures remain gated.
 * Recipient height grows
 * through a native minimum-height row; no text-width/line-count guess is used.
 */
export function composeSourceLetterFlow(
  part: DocumentPart,
  source: DossierAppSnapshot,
  template: SourceLetterTemplate = "modern",
  preserveFirstRecipientField = false,
  requireSupportedFlow = template === "modern",
  calibrateCompactBody = false,
): void {
  const { data, design } = source.letter;
  const profile = registeredAppLetterProfile(template);
  const { options: chrome } = resolveDossierChromeSnapshot(
    source,
    source.settings.chrome ?? DEFAULT_DOSSIER_CHROME_STATE,
  ).letter;
  const compact = chrome.headerMode === "compact";
  const incompatible = () => {
    // Rougher spacing is preferable to dropping a Brief preview the old
    // composition could export. Regular downloads stay strict.
    if (requireSupportedFlow) {
      const name =
        profile?.label ??
        (template === "brief" ? "Brief" : template === "serioes" ? "Seriös" : "Modern");
      throw Error(
        `DOCX Next: Source-Letter-Fluss unterstützt nur einfache ${name}/${profile?.font === "times" ? "Times" : "Sans"}-Anschreiben.`,
      );
    }
  };
  if (
    part.id !== "letter" ||
    sourceLetterFlowInputIssue(source, template) ||
    (template !== "modern" &&
      (part.pagePaintComposition !== "single-asset" ||
        !compact ||
        chrome.headerContentOffsetYMm ||
        chrome.letterRecipientOffsetYMm)) ||
    part.blocks.some(
      (b) =>
        b.kind !== "paragraph" &&
        !(
          b.kind === "spacer" &&
          (b.id === "letter.measured.firstPageLead" || (compact && b.id === "letter.recipient.gap"))
        ),
    )
  )
    return incompatible();
  const paragraphs = part.blocks.filter((b): b is Paragraph => b.kind === "paragraph");
  const recipients = paragraphs.filter((p) => p.id.startsWith("letter.recipient."));
  const senders = paragraphs.filter((p) => p.id.startsWith("letter.sender."));
  const recipientStart = part.blocks.findIndex((block) => block === recipients[0]);
  const bodies = paragraphs.filter((p) => p.id.startsWith("letter.body.paragraph:"));
  const geometry = letterPageGeometry(data, design, { chromeOptions: chrome, pageMargins: null });
  const { left, right, width, bottom, top } = geometry.content;
  const expectedFace =
    template === "brief"
      ? wordFont(design.font, "Arial")
      : profile?.font === "times"
        ? "Times New Roman"
        : "Arial";
  if (
    !recipients.length ||
    !bodies.length ||
    recipients.some((p, index) => part.blocks[recipientStart + index] !== p) ||
    paragraphs.some(
      (p) =>
        (!compact && p.id.startsWith("letter.sender.")) ||
        p.runs.some((r) => r.style.font !== expectedFace),
    ) ||
    [...recipients, ...senders].some((p) => p.runs.some((r) => /[\n\t]/.test(r.text)))
  )
    return incompatible();
  // Check every eligible field before changing the model. No partial mutation on failure.
  const known = (id: string) =>
    (compact && id.startsWith("letter.sender.")) ||
    id.startsWith("letter.recipient.") ||
    id.startsWith("letter.body.paragraph:") ||
    id.startsWith("letter.attachment:") ||
    [
      "letter.date",
      "letter.subject",
      "letter.salutation",
      "letter.closing",
      "letter.signature",
      "letter.attachments-heading",
    ].includes(id);
  if (paragraphs.some((p) => !known(p.id))) return incompatible();
  const senderValues: Record<string, string> = {
    "letter.sender.name": data.absenderName,
    "letter.sender.address": data.absenderAdresse,
    "letter.sender.place": data.absenderPlzOrt,
    "letter.sender.phone": data.absenderTelefon,
    "letter.sender.email": data.absenderEmail,
  };
  if (senders.some((p) => p.runs.map((r) => r.text).join("") !== senderValues[p.id]))
    return incompatible();
  // In the opted-in template profile the actual Web reserve owns the top.
  // A custom band height is paint plus a minimum, not a second body inset.
  if (profile && !part.layout.pagination) part.page.margins.top = top;
  part.page.margins.left = left;
  part.page.margins.right = right;
  // A painted compact footer already occupies its source band. Empty Word
  // footer stories must not keep the larger legacy text-footer reserve.
  if (chrome.footerMode === "compact" && !part.footer.length && !part.firstFooter?.length) {
    part.page.margins.bottom = bottom;
    part.page.footerDistanceMm = 0;
  }
  // Word places the first ink lower than the CSS line box and rounds the
  // inter-character advances differently. Compensate only the reviewed,
  // default compact source flow. The text is still fully reflowable in Word.
  const compactOptics =
    profile?.compactTextOptics ??
    (!profile?.senderMasthead
      ? { topLeadMm: 0.6, bodyTrackingPt: 0.05, salutationGapMm: 4.5 }
      : undefined);
  const calibration =
    calibrateCompactBody &&
    compact &&
    !chrome.headerDifferentFirstPage &&
    !chrome.headerContentOffsetYMm &&
    !chrome.letterRecipientOffsetYMm &&
    !usesCompleteLetterFlow(data) &&
    compactOptics &&
    part.page.margins.top >= (chrome.headerHeightMm ?? 4) + compactOptics.topLeadMm
      ? compactOptics
      : undefined;
  if (calibration) {
    const lead = part.blocks.find((b) => b.id === "letter.measured.firstPageLead");
    const pagination = part.layout.pagination;
    // A masthead creates its own first-page lead. Move only that lead, not the
    // continuation section margin, when compensating for its ink baseline.
    if (
      profile?.senderMasthead &&
      lead?.kind === "spacer" &&
      lead.heightMm > calibration.topLeadMm
    ) {
      lead.heightMm -= calibration.topLeadMm;
      if (pagination) {
        pagination.firstTopMarginMm -= calibration.topLeadMm;
        pagination.firstPageLeadMm -= calibration.topLeadMm;
      }
    } else if (!profile?.senderMasthead || !pagination) {
      part.page.margins.top -= calibration.topLeadMm;
      if (pagination) {
        pagination.firstTopMarginMm -= calibration.topLeadMm;
        pagination.continuationTopMarginMm -= calibration.topLeadMm;
      }
    }
  }
  const attachments = paragraphs.some((p) => p.id === "letter.attachments-heading");
  const muted = resolveLetterPalette(design).muted.slice(1).toUpperCase();
  const set = (p: Paragraph, sizePt: number, lineHeight: number, beforeMm = 0, afterMm = 0) => {
    p.runs.forEach((r) => {
      r.style.sizePt = sizePt;
    });
    p.lineHeight = lineHeight;
    p.minimumLineHeightPt = sizePt * lineHeight;
    delete p.fontLineHeightFactor;
    p.beforeMm = beforeMm;
    p.afterMm = afterMm;
  };
  for (const p of paragraphs) {
    if (p.id.startsWith("letter.sender.")) set(p, 9.5, 1.45);
    else if (p.id.startsWith("letter.recipient.")) set(p, 10, 1.45);
    else if (p.id === "letter.date") {
      set(p, 9.5, 1.45, tableFlowAfterMm(4), 7);
      p.runs.forEach((r) => {
        r.style.color = muted;
      });
    } else if (p.id === "letter.subject") {
      const subject = profile?.subjectDefault;
      set(p, subject?.sizePt ?? 12, 1.25, 0, 8);
      if (subject)
        p.runs.forEach((run) => {
          run.style.color = subject.color;
        });
    } else if (p.id === "letter.salutation")
      set(p, 10.5, 1.48, 0, calibration?.salutationGapMm ?? 5);
    else if (p.id.startsWith("letter.body.paragraph:")) {
      set(p, 10.5, 1.55);
      if (calibration?.bodyTrackingPt)
        p.runs.forEach((r) => {
          r.style.trackingPt = (r.style.trackingPt ?? 0) + calibration.bodyTrackingPt;
        });
    } else if (p.id === "letter.closing") set(p, 10.5, 1.48, 4);
    else if (p.id === "letter.signature") set(p, 10.5, 1.48, 1, attachments ? 9 : 0);
    else if (p.id === "letter.attachments-heading") set(p, 10, 1.45, 0, 1.5);
    else if (p.id.startsWith("letter.attachment:")) set(p, 10, 1.45);
  }
  if (profile?.senderMasthead && senders.length) {
    const policy = profile.senderMasthead;
    const palette = resolveLetterPalette(design);
    const primary =
      design.colors.primary ?? design.colors.accent ?? design.colors.secondary ?? palette.accent;
    const accent = design.colors.secondary ?? design.colors.accent ?? palette.accent;
    const ink = color(onColorRoles(primary, accent).ink, "FFFFFF");
    for (const p of senders) {
      const name = p.id.endsWith(".name");
      set(p, name ? 11 : 9.3, name ? 1.25 : 1.42, 0, name ? 1 : 0);
      p.runs.forEach((run) => {
        run.style.color = ink;
        run.style.bold = name;
      });
    }
    const mm = senders.reduce(
      (height, p) => height + (p.minimumLineHeightPt! * 25.4) / 72 + (p.afterMm ?? 0),
      0,
    );
    if (mm >= policy.heightMm - 4)
      throw Error("DOCX Next: Absenderblock passt nicht in den sichtbaren Kopf.");
    ensureFirstHeader(part);
    part.headerFrames = [
      ...(part.headerFrames ?? []),
      {
        kind: "paragraph-frame",
        id: "letter.sender.source-masthead",
        repeat: "first",
        xMm: left,
        yMm: (policy.heightMm - mm) / 2 + (calibration?.senderOffsetMm ?? 0),
        widthMm: policy.widthMm,
        wrapMode: "none",
        paragraphs: senders,
      },
    ];
    const moved = new Set(senders.map((p) => p.id));
    part.blocks = part.blocks.filter((b) => !moved.has(b.id) && b.id !== "letter.recipient.gap");
  } else if (compact) {
    // LetterCanvas's body sender has no paragraph margins and is followed by
    // a six-mm gap. Keep every field native and let long sender lines grow.
    const gap = part.blocks.find((b) => b.kind === "spacer" && b.id === "letter.recipient.gap");
    if (gap?.kind === "spacer") gap.heightMm = 6;
  }
  const textBodies = bodies.filter((p) => p.runs.some((r) => r.text.trim()));
  // The Web flow prefers paragraph boundaries after text has started on a page.
  // Keep short middle paragraphs intact. The opening paragraph flows under
  // the address, and the closing paragraph follows the conclusion's keep rule.
  for (const body of textBodies.slice(1, -1)) {
    if (nativeTextHeightMm([body], width) <= MAX_KEPT_LETTER_FLOW_MM) body.keepLines = true;
  }
  const lastBody = textBodies.at(-1);
  if (lastBody) {
    const tail = paragraphs.slice(paragraphs.indexOf(lastBody));
    if (nativeTextHeightMm(tail, width) <= MAX_KEPT_LETTER_FLOW_MM)
      bodies.slice(bodies.indexOf(lastBody)).forEach((p) => {
        p.keepNext = true;
      });
  }
  // Match LetterCanvas's recipient min-height, including natural wrapping.
  // The minimum belongs to the whole block and can grow beyond 24 mm. No
  // fixed box, width estimate, reduced font or missing field owner is needed.
  const recipientSet = new Set(recipients);
  const recipientBlock: TableBlock = {
    kind: "table",
    id: "letter.recipient.minimum-block",
    // Writer can drop a text control that starts the cell when the saved
    // dossier is opened again. An untagged native opening keeps its identity.
    ...(preserveFirstRecipientField ? { firstCellStartParagraph: "one-twip" } : {}),
    widths: [1],
    widthMm: width,
    // The existing renderer emits one cell-ending and one table-ending
    // paragraph. Keep the cell ending outside the authored 24 mm minimum,
    // then account for both native boundaries in the following source gap.
    rows: [
      { cells: [recipients], keepTogether: false, minimumHeightMm: 24 + NATIVE_BOUNDARY_HEIGHT_MM },
    ],
    decoration: { borderColor: "FFFFFF", borderWidthMm: 0, paddingXMm: 0, paddingYMm: 0 },
  };
  part.blocks = part.blocks.flatMap<DocBlock>((block) => {
    if (block === recipients[0]) return [recipientBlock];
    return recipientSet.has(block as Paragraph) ? [] : [block];
  });
}
