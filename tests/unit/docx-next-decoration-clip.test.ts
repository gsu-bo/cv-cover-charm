import { expect, test } from "bun:test";
import { decorationAssetKey, validateDecoration } from "../../src/lib/docx-next/decoration";
import type { DecorativeShape } from "../../src/lib/docx-next/model";

test("a nonsemantic circle clip is validated and part of the reusable paint identity", () => {
  const circle: DecorativeShape = {
    id: "cover.circle", kind: "decorative-shape", semanticText: false, shape: "circle",
    xMm: 100, yMm: -24, widthMm: 132, heightMm: 132, radiusMm: 0, opacity: 0.82, clipToPage: true,
    stroke: { widthMm: 0, color: "000000" }, fill: { color: "2F6DFF" },
    clipFrame: { xMm: 0, yMm: 0, widthMm: 210, heightMm: 108, cornerRadiiMm: [0, 0, 72, 0] },
  };
  expect(() => validateDecoration(circle)).not.toThrow();
  expect(() => validateDecoration({ ...circle, shape: "rect" })).toThrow(/rounded decoration clip/);
  expect(() => validateDecoration({
    ...circle, clipFrame: { ...circle.clipFrame!, cornerRadiiMm: [0, 0, 500, 0] },
  })).toThrow(/rounded decoration clip/);
  expect(decorationAssetKey(circle)).not.toBe(decorationAssetKey({
    ...circle, clipFrame: { ...circle.clipFrame!, yMm: 1 },
  }));
});
