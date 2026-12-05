import { expect, test } from "bun:test";
import { coverInlinePrefixMetrics, measuredInlineCoverLines as wrap } from "../../src/lib/docx-next/cover-inline-wrap";

const measure = (text: string, weight?: number) => text.length * (weight && weight > 500 ? 1.2 : 1);

test("words that cross separate styled runs still wrap as one editable word", () => {
  expect(wrap([[{ t: "A long ", weight: 400 }, { t: "em", weight: 700 }, { t: "phasis" }], "job"], 12, measure)).toBe(3);
  expect(wrap([[{ t: "long", weight: 700 }, { t: "word" }]], 8, measure)).toBeUndefined();
});
test("an explicit second source line remains a separate line", () => {
  expect(wrap(["short line", "job"], 10, measure)).toBe(2);
  expect(wrap(["short\tline", "job"], 20, measure)).toBeUndefined();
  expect(wrap(["hyphen\u00adation", "job"], 20, measure)).toBeUndefined();
});

test("a native prefix retains an independent point size, tracking and gap", () => {
  const m = coverInlinePrefixMetrics(27, { scale: 0.38, lineHeight: 1.15, trackingEm: 0.14, afterMm: 2 });
  expect(m).toMatchObject({ sizePt: 10.5, trackingPt: 1.45, afterMm: 2 });
  expect(m.heightMm).toBeCloseTo(6.26, 1);
});
