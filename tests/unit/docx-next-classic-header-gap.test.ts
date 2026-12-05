import { expect, test } from "bun:test";
import { applyMeasuredCvHeaderGap } from "../../src/lib/docx-next/cv-classic-header-gap";
import type { DocBlock, SectionBlock, TableBlock } from "../../src/lib/docx-next/model";

function fixture(role: "cv.person.contact" | "cv.person.details" = "cv.person.contact") {
  const table: TableBlock = { kind: "table", id: role, widths: [1, 1], rows: [] };
  const blocks: [SectionBlock, SectionBlock] = [
    { kind: "section", id: "cv.section.person", placement: "main", width: "full",
      startPage: 1, blocks: [table] },
    { kind: "section", id: "cv.section.schule", placement: "main", width: "full", startPage: 1, blocks: [],
      heading: { kind: "paragraph", id: "cv.section.schule.heading", runs: [], role: "heading",
        align: "left", beforeMm: 1.2, afterMm: 0, lineHeight: 1, keepLines: true, keepNext: true,
        flowSurface: { widthMm: 45, rowWidthMm: 140, heightMm: 7, fillColor: "FFFFFF",
          paddingXMm: 3, paddingYMm: 1.1, outlineMm: 0, ink: "111111" } } },
  ];
  return { blocks, table };
}
test("expressive Classic masthead adds only the visible excess after the existing contact table", () => {
  const { blocks, table } = fixture();
  expect(applyMeasuredCvHeaderGap(blocks, 8)).toBe(true);
  expect(table.afterMm).toBeCloseTo(1.2 + 1.1 + 4.8);
  expect(blocks[1].heading?.beforeMm).toBe(1.2);
  expect(blocks[0].blocks).toEqual([table]);
});
test("the measured gap is not inserted across explicit page boundaries or into unreviewed contact layouts", () => {
  const { blocks, table } = fixture();
  expect(applyMeasuredCvHeaderGap(blocks, 3.2)).toBe(false);
  expect(applyMeasuredCvHeaderGap(blocks, Infinity)).toBe(false);
  blocks[1].startPage = 2;
  expect(applyMeasuredCvHeaderGap(blocks, 9)).toBe(false);
  expect(table.afterMm).toBeUndefined();
  const other = fixture("cv.person.details");
  expect(applyMeasuredCvHeaderGap(other.blocks, 9)).toBe(false);
  const noContact: DocBlock[] = [fixture().blocks[1]];
  expect(applyMeasuredCvHeaderGap(noContact, 9)).toBe(false);
});
