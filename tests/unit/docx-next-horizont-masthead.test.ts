import { expect, test } from "bun:test";
import { paintHorizonCompactMasthead } from "../../src/lib/docx-next/compact-masthead";
import type { DecorativeShape } from "../../src/lib/docx-next/model";

test("Horizont keeps the base chrome and scales only the two motif layers", () => {
  const base: DecorativeShape = {
    kind: "decorative-shape", id: "cv.compact.header",
    semanticText: false, shape: "rect", xMm: 0, yMm: 0, widthMm: 210, heightMm: 4,
    opacity: 1, radiusMm: 0, fill: { color: "243447" }, stroke: { color: "000000", widthMm: 0 },
  };
  const palette = { secondary: "C08457", paper: "FBF8F4" };
  const [navy, copper, glint] = paintHorizonCompactMasthead(base, palette, 0.25);
  const [navy0, copper0, glint0] = paintHorizonCompactMasthead(base, palette, 0);
  const [navy1, copper1, glint1] = paintHorizonCompactMasthead(base, palette);
  expect(navy).toEqual(navy0);
  expect(navy).toEqual(navy1);
  expect(copper.yMm).toBe(copper1.yMm);
  expect(glint.heightMm).toBe(glint1.heightMm);
  expect(copper.fill!.stops![1].color).not.toBe(copper0.fill!.stops![1].color);
  expect(glint.fill!.stops![1].color).not.toBe(glint0.fill!.stops![1].color);
  const red = (fill: string) => parseInt(fill.slice(0, 2), 16);
  for (const [a, b, full] of [[copper0, copper, copper1], [glint0, glint, glint1]]) {
    const red0 = red(a.fill!.stops![1].color);
    const red25 = red(b.fill!.stops![1].color);
    const red100 = red(full.fill!.stops![1].color);
    expect(Math.abs((red25 - red0) - (red100 - red0) * 0.25)).toBeLessThanOrEqual(1);
  }
});
