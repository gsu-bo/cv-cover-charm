import type { CoverTextMetrics } from "@/components/cover/text-metrics";
import { compositeTextColor } from "./colors";
import type { TextRun } from "./model";

type Glyphs = NonNullable<CoverTextMetrics["blocks"][string]["unwrappedGlyphs"]>;

/** Keep content editable across a two-colour underlay. Only a glyph crossing
 * the straight edge has to approximate its two backgrounds by ink width. */
export function coverSplitTextRuns(
  run: TextRun,
  glyphs: Glyphs,
  xMm: number,
  widthMm: number,
  align: "left" | "center" | "right",
  edgeMm: number,
  left: string,
  right: string,
  opacity: number,
): TextRun[] {
  if (
    !Number.isFinite(glyphs.advanceMm) || glyphs.advanceMm <= 0 ||
    glyphs.advanceMm > widthMm || !glyphs.spans.length || glyphs.spans.length > 120 ||
    glyphs.spans.map((span) => span.text).join("") !== run.text ||
    glyphs.spans.some((span) => ![span.leftMm, span.rightMm].every(Number.isFinite) ||
      span.leftMm < -2 || span.rightMm < span.leftMm || span.rightMm > widthMm + 2)
  )
    throw Error("DOCX Next: Die Datumszeile passt nicht in das zweifarbige Titelband.");
  const start = xMm + (align === "right" ? widthMm - glyphs.advanceMm :
    align === "center" ? (widthMm - glyphs.advanceMm) / 2 : 0);
  const result: TextRun[] = [];
  for (const { text, leftMm, rightMm } of glyphs.spans) {
    const spanWidth = rightMm - leftMm;
    const fraction = spanWidth <= 0.001
      ? (start + leftMm < edgeMm ? 0 : 1)
      : Math.min(1, Math.max(0, (start + rightMm - edgeMm) / spanWidth));
    const backdrop = compositeTextColor(right, left, fraction);
    const color = compositeTextColor(run.style.color, backdrop, opacity);
    const last = result.at(-1);
    if (last?.style.color === color || (last && !text.trim())) last.text += text;
    else result.push({ ...run, id: `${run.id}.tone:${result.length}`, text, style: { ...run.style, color } });
  }
  return result;
}
