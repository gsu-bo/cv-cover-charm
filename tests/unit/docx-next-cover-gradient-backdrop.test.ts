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

test("a rounded translucent capsule supports measured ink within the bounded title gradient", () => {
  const band = { ...page, height: 30, end: "000000" };
  const capsule = {
    x: 50, y: 4, width: 48, height: 18, roundedRectRadius: 9, fill: "FFFFFF", opacity: 0.25,
  };
  expect(boundedCoverGradientInkPaper(band, { left: 60, right: 61, top: 5, bottom: 5.2 }, [capsule], 0.75))
    .toBe("404040");
  expect(boundedCoverGradientInkPaper(band, { left: 49, right: 60, top: 11, bottom: 14 }, [capsule], 0.75))
    .toBeUndefined();
});

test("balancing a measured Glow date across the capsule still uses the six-channel drift bound", () => {
  const band = { width: 210, height: 30, angle: 100, start: "6D5DFB", end: "7DD3FC" };
  const capsule = { x: 150, y: 4, width: 48, height: 18, roundedRectRadius: 9, fill: "7DD3FC", opacity: 0.28 };
  const date = { left: 142.4, right: 194, top: 14, bottom: 19.16 };
  expect(boundedCoverGradientInkPaper(band, date, [capsule], 0.68)).toBeUndefined();
  expect(boundedCoverGradientInkPaper(band, date, [capsule], 0.68, true)).toMatch(/^[0-9A-F]{6}$/);
  expect(boundedCoverGradientInkPaper(band, { ...date, left: 10 }, [capsule], 0.68, true)).toBeUndefined();
});


test("three-stop stationery clamps early offsets and keeps the colour drift bound", () => {
  const gradient = { ...page, start: "2447B8", end: "9BE7E5", stops: [
    { offsetPct: 2, color: "2447B8" }, { offsetPct: 68, color: "35B7C8" },
    { offsetPct: 100, color: "9BE7E5" },
  ] };
  expect(boundedCoverGradientInkPaper(gradient, { left: 0, right: 3, top: 20, bottom: 21 }, [], 0.68))
    .toBe("2447B8");
  expect(boundedCoverGradientInkPaper(gradient, { left: 47, right: 192, top: 20, bottom: 21 }, [], 0.68, true))
    .toBeUndefined();
});
