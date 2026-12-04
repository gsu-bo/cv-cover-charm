import { expect, test } from "bun:test";
import { measuredInlineCoverLines as wrap } from "../../src/lib/docx-next/cover-inline-wrap";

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
