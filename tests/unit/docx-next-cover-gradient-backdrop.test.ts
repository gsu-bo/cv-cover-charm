import { expect, test } from "bun:test";
import { boundedCoverGradientInkPaper } from "../../src/lib/docx-next/cover-gradient-backdrop";

const page = { width: 210, height: 297, angle: 90, start: "000000", end: "FFFFFF" };

test("editable translucent ink uses local gradient colour and an explicit drift bound", () => {
  const crop = { left: 100, right: 110, top: 30, bottom: 35 };
  expect(boundedCoverGradientInkPaper(page, crop, [], 0.8)).toBe("808080");
  expect(
    boundedCoverGradientInkPaper(page, { ...crop, left: 0, right: 210 }, [], 0.8),
  ).toBeUndefined();
  const circle = { x: 95, y: 25, width: 20, height: 20, fill: "FFFFFF", opacity: 0.2 };
  expect(boundedCoverGradientInkPaper(page, crop, [circle], 0.8)).toBe("999999");
  const edge = { ...circle, x: 103, opacity: 1 };
  expect(boundedCoverGradientInkPaper(page, crop, [edge], 0.8)).toBeUndefined();
});
