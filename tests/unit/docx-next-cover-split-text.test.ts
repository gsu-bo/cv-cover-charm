import { expect, test } from "bun:test";
import { compositeTextColor } from "../../src/lib/docx-next/colors";
import { coverSplitTextRuns } from "../../src/lib/docx-next/cover-split-text";
import type { TextRun } from "../../src/lib/docx-next/model";

const simple: TextRun = {
  id: "cover.ortDatum.run",
  fieldId: "cover.ortDatum",
  text: "ABC",
  style: { font: "Arial", sizePt: 11, color: "F5F7FC", bold: false, italic: false, underline: false },
};
const glyphs = {
  advanceMm: 6,
  spans: [
    { text: "A", leftMm: 0, rightMm: 2 },
    { text: "B", leftMm: 2, rightMm: 4 },
    { text: "C", leftMm: 4, rightMm: 6 },
  ],
};
test("one editable date keeps source text and independently shades each side of an edge", () => {
  const left = "182655", right = "2A62DC";
  const result = coverSplitTextRuns(simple, glyphs, 10, 20, "right", 27, left, right, 0.68);
  expect(result.map((run) => run.text).join("")).toBe("ABC");
  expect(result.map((run) => run.fieldId)).toEqual(Array(3).fill("cover.ortDatum"));
  expect(result.map((run) => run.style.color)).toEqual(
    [left, compositeTextColor(right, left, 0.5), right].map(
      (paper) => compositeTextColor(simple.style.color, paper, 0.68),
    ),
  );
  expect(simple.style.color).toBe("F5F7FC");
});
test("stale or overlapping measurement does not change the date", () => {
  expect(() => coverSplitTextRuns({ ...simple, text: "DEF" }, glyphs, 0, 15, "left", 3, "000000", "31415B", 0.68)).toThrow();
  expect(() => coverSplitTextRuns(simple, glyphs, 0, 5, "left", 3, "000000", "31415B", 0.68)).toThrow();
});
