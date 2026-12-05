import { NATIVE_BOUNDARY_HEIGHT_MM } from "./flow-boundaries";
import type { Paragraph, TableBlock } from "./model";

export type DatedRowGaps = {
  tailMm: number;
  fields: { id: string; text: string; afterMm: number }[];
};

/** Keep the finished date rail a native, expandable two-cell table. Its authored
 * row gap already includes the space taken by both native boundary paragraphs. */
export function applyDatedRowGaps(
  block: TableBlock,
  measured: DatedRowGaps,
  compact: boolean,
): boolean {
  if (block.position || block.rows.length !== 1 || !block.id.endsWith(".dateRail") ||
      !Number.isFinite(measured.tailMm) || measured.tailMm < 0 || measured.tailMm > 5)
    return false;
  const [date, body] = block.rows[0].cells;
  if (block.rows[0].cells.length !== 2 || date.length !== 1 ||
      date[0].id !== block.id.slice(0, -9) + ".date" ||
      body.length === 0 || body.length !== measured.fields.length)
    return false;
  const matches = body.every((p, i): p is Paragraph => {
    const field = measured.fields[i];
    return p.kind === "paragraph" && p.id === field.id &&
      Number.isFinite(field.afterMm) && field.afterMm >= 0 && field.afterMm <= 4 &&
      p.runs.map((r) => r.text).join("").trim() === field.text;
  });
  if (!matches) return false;
  body.forEach((p, i) => { p.afterMm = measured.fields[i].afterMm; });
  const boundary = compact ? NATIVE_BOUNDARY_HEIGHT_MM / 20 : NATIVE_BOUNDARY_HEIGHT_MM;
  block.afterMm = Math.max(0, measured.tailMm - 2 * boundary);
  return true;
}
