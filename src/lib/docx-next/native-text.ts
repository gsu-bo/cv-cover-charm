import type { Paragraph, ParagraphFrameBlock, TextRun } from "./model";
import { xml, twips } from "./xml";
import { NATIVE_BOUNDARY_HEIGHT_MM } from "./flow-boundaries";

export function control(id: string, content: string) {
  return `<w:sdt><w:sdtPr><w:alias w:val="${xml(id)}"/><w:tag w:val="${xml(id)}"/></w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`;
}

/** One native picture owns its drawing; its semantic tag is separate from the Word instance ID. */
export function pictureControl(id: string, content: string, instanceId: number) {
  return imageControl(id, content, instanceId, true);
}

/** Diagnostic floating-image owner: Word cannot reliably reopen a floating picture SDT. */
export function richTextPictureControl(id: string, content: string, instanceId: number) {
  return imageControl(id, content, instanceId, false);
}

function imageControl(id: string, content: string, instanceId: number, picture: boolean) {
  if (!Number.isSafeInteger(instanceId) || instanceId <= 0 || instanceId > 2147483647)
    throw new Error("DOCX Next invalid picture control identity");
  return `<w:sdt><w:sdtPr><w:alias w:val="${xml(id)}"/><w:tag w:val="${xml(id)}"/><w:id w:val="${instanceId}"/>${picture ? "<w:picture/>" : ""}</w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`;
}
function runProperties(style: TextRun["style"]): string {
  if (style.horizontalScalePct !== undefined &&
      (!Number.isInteger(style.horizontalScalePct) || style.horizontalScalePct < 90 || style.horizontalScalePct > 129))
    throw Error("DOCX Next invalid native horizontal advance");

  return `<w:rPr><w:rFonts w:ascii="${xml(style.font)}" w:hAnsi="${xml(style.font)}"/><w:b w:val="${style.bold ? 1 : 0}"/><w:i w:val="${style.italic ? 1 : 0}"/>${style.allCaps !== undefined ? `<w:caps w:val="${style.allCaps ? 1 : 0}"/>` : ""}<w:color w:val="${xml(style.color)}"/>${style.trackingPt !== undefined ? `<w:spacing w:val="${Math.round(style.trackingPt * 20)}"/>` : ""}${style.horizontalScalePct === undefined ? "" : `<w:w w:val="${style.horizontalScalePct}"/>`}${style.kerning === undefined ? "" : `<w:kern w:val="${style.kerning ? 0 : 32767}"/>`}<w:sz w:val="${Math.round(style.sizePt * 2)}"/><w:szCs w:val="${Math.round(style.sizePt * 2)}"/><w:u w:val="${style.underline ? "single" : "none"}"/>${style.backgroundColor ? `<w:shd w:val="clear" w:color="auto" w:fill="${style.backgroundColor}"/>` : ""}</w:rPr>`;
}
function run(value: TextRun): string {
  const tokens = value.text
    .replace(/\r/g, "")
    .split(/(\n|\t)/)
    .map((token) =>
      token === "\n"
        ? "<w:br/>"
        : token === "\t"
          ? "<w:tab/>"
          : `<w:t xml:space="preserve">${xml(token)}</w:t>`,
    )
    .join("");
  return `<w:r>${runProperties(value.style)}${tokens}</w:r>`;
}
export function paragraph(
  value: Paragraph,
  drawingRuns = "",
  numberingId?: number,
  frame?: Pick<ParagraphFrameBlock, "xMm" | "yMm" | "widthMm" | "wrapMode">,
): string {
  if (value.flowSurface) {
    const s = value.flowSurface;
    value = {
      ...value,
      indentMm: (value.indentMm ?? 0) + s.paddingXMm,
      beforeMm: value.beforeMm + (s.spacingOwner ? 0 : s.paddingYMm),
      afterMm: value.afterMm + s.paddingYMm,
    };
  }
  if (value.list && !numberingId) throw new Error(`DOCX Next unplanned list ${value.id}`);
  const style = value.role === "heading" ? "Heading1" : value.role === "title" ? "Title" : "Normal";
  const rule = value.leadingRule
    ? `<w:pBdr><w:left w:val="single" w:sz="${Math.round((value.leadingRule.widthMm * 72 * 8) / 25.4)}" w:space="${Math.round((value.leadingRule.gapMm * 72) / 25.4)}" w:color="${xml(value.leadingRule.color)}"/></w:pBdr>`
    : value.bottomRule
    ? `<w:pBdr><w:bottom w:val="single" w:sz="${Math.max(2, Math.round((value.bottomRule.heightMm * 72 * 8) / 25.4))}" w:space="${Math.round((value.bottomRule.gapMm * 72) / 25.4)}" w:color="${xml(value.bottomRule.color)}"/></w:pBdr>`
    : value.ruleColor
      ? `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="${xml(value.ruleColor)}"/></w:pBdr>`
      : "";
  const frameProperties = frame
    ? `<w:framePr w:w="${twips(frame.widthMm)}" w:hRule="auto" w:hSpace="0" w:vSpace="0" w:wrap="${frame.wrapMode === "none" ? "none" : "around"}" w:vAnchor="page" w:hAnchor="page" w:x="${twips(frame.xMm)}" w:y="${twips(frame.yMm)}"/>`
    : "";
  const lineSpacing =
    value.minimumLineHeightPt === undefined
      ? `w:line="${Math.round(240 * value.lineHeight)}" w:lineRule="auto"`
      : `w:line="${Math.max(1, Math.round(value.minimumLineHeightPt * 20))}" w:lineRule="atLeast"`;
  // Follow schema ordering (numPr, borders/shading, spacing, alignment) for Word compatibility.
  const tabs = value.tabStopsMm?.length
    ? `<w:tabs>${value.tabStopsMm.map((pos) => `<w:tab w:val="left" w:pos="${twips(pos)}"/>`).join("")}</w:tabs>`
    : "";
  const runs = value.runs
    .map((r) => (value.fieldControls && r.fieldId ? control(r.fieldId, run(r)) : run(r)))
    .join("");
  const props = `<w:pPr><w:pStyle w:val="${style}"/><w:keepNext w:val="${value.keepNext ? 1 : 0}"/><w:keepLines w:val="${value.keepLines ? 1 : 0}"/>${frameProperties}<w:widowControl/>${value.list ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numberingId}"/></w:numPr>` : ""}${rule}${tabs}<w:spacing w:before="${twips(value.beforeMm)}" w:after="${twips(value.afterMm)}" ${lineSpacing}/>${value.indentMm !== undefined || value.rightIndentMm !== undefined || value.listIndentMm !== undefined ? `<w:ind w:left="${twips((value.indentMm ?? 0) + (value.listIndentMm ?? 0))}"${value.rightIndentMm === undefined ? "" : ` w:right="${twips(value.rightIndentMm)}"`}${value.listIndentMm === undefined ? "" : ` w:hanging="${twips(value.listIndentMm)}"`}/>` : ""}<w:jc w:val="${value.align === "justify" ? "both" : value.align}"/>${value.list && value.runs[0] ? runProperties({ ...value.runs[0].style, ...value.listMarkerStyle }) : ""}</w:pPr>`;
  if (value.controlPlacement === "field-runs") return `<w:p>${props}${drawingRuns}${runs}</w:p>`;
  if (frame || value.controlPlacement === "inline")
    // Keep the complete field inside its native paragraph for frames or guarded placement probes.
    return `<w:p>${props}${drawingRuns}${control(value.id, runs || "<w:r/>")}</w:p>`;
  return control(value.id, `<w:p>${props}${drawingRuns}${runs || "<w:r/>"}</w:p>`);
}
export function emptyParagraphWithRuns(
  runs = "",
  keepNext?: boolean,
  lineTwips = twips(NATIVE_BOUNDARY_HEIGHT_MM),
  afterTwips = 0,
) {
  return `<w:p><w:pPr>${keepNext === undefined ? "" : `<w:keepNext w:val="${keepNext ? 1 : 0}"/>`}<w:spacing w:after="${afterTwips}" w:line="${lineTwips}" w:lineRule="exact"/></w:pPr>${runs}</w:p>`;
}
export const emptyParagraph = emptyParagraphWithRuns();
export const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
export const pageBreakBefore =
  '<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
