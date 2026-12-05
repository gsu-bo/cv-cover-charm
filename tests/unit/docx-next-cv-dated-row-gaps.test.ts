import { expect, test } from "bun:test";
import { applyDatedRowGaps } from "../../src/lib/docx-next/cv-dated-row-gaps";
import { CV_FLOW_LAYOUTS, datedEntryBlocks } from "../../src/lib/docx-next/layouts";
import type { Paragraph } from "../../src/lib/docx-next/model";

const id = "cv.entry.schule:semester";
function paragraph(key: string, text: string): Paragraph {
  return {
    kind: "paragraph", id: id + "." + key, role: "body", align: "left",
    runs: [{ id: id + "." + key + ".value", text, style: {
      font: "Arial", sizePt: 11, color: "111111", bold: false, italic: false, underline: false,
    } }],
    beforeMm: 0, afterMm: 0.6, lineHeight: 1.15, keepNext: false, keepLines: false,
  };
}
const measured = {
  tailMm: 2.4,
  fields: [
    { id: id + ".title", text: "Sekundarschule", afterMm: 0.35 },
    { id: id + ".description", text: "Erste Zeile\nZweite Zeile", afterMm: 0 },
  ],
};
function row() {
  const [table] = datedEntryBlocks(id, [
    paragraph("date", "2023–heute"), paragraph("title", "Sekundarschule"),
    paragraph("description", "Erste Zeile\nZweite Zeile"),
  ], {
    ...CV_FLOW_LAYOUTS.classic,
    dateRail: { textWidthMm: 27, paddingXMm: 0, axisWidthMm: 0, allowSplit: true },
  }, "000000");
  if (table.kind !== "table") throw Error("missing dated row");
  return table;
}
test("measured gaps update native paragraph spacing without changing text, wrapping or date column", () => {
  const table = row();
  const untouched = structuredClone(table);
  expect(applyDatedRowGaps(table, measured, false)).toBe(true);
  expect(table.afterMm).toBeCloseTo(2.4 - 2 * 25.4 / 72, 12);
  const [title, description] = untouched.rows[0].cells[1];
  if (title.kind !== "paragraph" || description.kind !== "paragraph") throw Error("missing paragraphs");
  title.afterMm = 0.35;
  description.afterMm = 0;
  expect(table.rows).toEqual(untouched.rows);
  expect(table.columnWidthsMm).toEqual(untouched.columnWidthsMm);
});
test("fragmented, stale or malformed measurements change no native paragraph", () => {
  const table = row();
  const expected = structuredClone(table);
  for (const invalid of [
    { ...measured, tailMm: Infinity },
    { ...measured, fields: [{ ...measured.fields[0], afterMm: -1 }, measured.fields[1]] },
    { ...measured, fields: [measured.fields[0], { ...measured.fields[1], text: "Erste Zeile" }] },
    { ...measured, fields: measured.fields.slice(0, 1) },
  ]) {
    expect(applyDatedRowGaps(table, invalid, false)).toBe(false);
    expect(table).toEqual(expected);
  }
});
