import type { DocBlock } from "./model";

const PLAIN_CLASSIC_HEADER_GAP_MM = 3.2;

/** The flowing DOCX already accounts for the ordinary Classic header gap.
 * Only carry the extra Web clearance for a reviewed, spacious masthead.
 * Word collapses adjacent before/after spacing. Let the existing contact
 * table ending own the extra space, so heading text and paint move together.
 */
export function applyMeasuredCvHeaderGap(
  blocks: DocBlock[],
  authoredGapMm: number | undefined,
): boolean {
  if (authoredGapMm === undefined || !Number.isFinite(authoredGapMm)) return false;
  const extra = authoredGapMm - PLAIN_CLASSIC_HEADER_GAP_MM;
  if (extra <= 0.1 || extra > 10) return false;

  const i = blocks.findIndex((p) => p.kind === "section" && p.id === "cv.section.person");
  const header = blocks[i];
  const next = blocks[i + 1];
  if (
    header?.kind !== "section" ||
    header.width !== "full" ||
    header.startPage !== 1 ||
    next?.kind !== "section" ||
    next.width !== "full" ||
    next.startPage !== 1 ||
    !next.heading
  ) return false;
  const contact = header.blocks.at(-1);
  if (contact?.kind !== "table" || contact.id !== "cv.person.contact" || contact.position)
    return false;
  const heading = next.heading;
  const surfacePadding = heading.flowSurface?.spacingOwner
    ? 0
    : (heading.flowSurface?.paddingYMm ?? 0);
  const collapsedMm = Math.max(contact.afterMm ?? 0, heading.beforeMm + surfacePadding);
  contact.afterMm = collapsedMm + extra;
  return true;
}
