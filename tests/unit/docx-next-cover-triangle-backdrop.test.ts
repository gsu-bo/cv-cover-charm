import { expect, test } from "bun:test";
import { classifyCoverTriangleBackdrop as classify } from "../../src/lib/docx-next/cover-triangle-backdrop";

const top = "M0 0 H100 L0 100 Z";
const bottom = "M100 0 V100 H0 Z";
const frame = { x: 0, y: 0, width: 210, height: 191 };

test("an editable diagonal plane is classified against its contour, not bounding box", () => {
  expect(classify(top, frame, { left: 15, top: 19, right: 45, bottom: 24 })).toBe("inside");
  expect(classify(top, frame, { left: 130, top: 135, right: 190, bottom: 143 })).toBe("outside");
  expect(classify(top, frame, { left: 160, top: 20, right: 195, bottom: 26 })).toBe("crossing");
});

test("classification follows moved bottom triangles without recolouring disjoint text", () => {
  const edited = { x: 50, y: 166, width: 160, height: 131 };
  expect(classify(bottom, edited, { left: 15, top: 240, right: 75, bottom: 248 })).toBe("outside");
  expect(classify(bottom, edited, { left: 144, top: 267, right: 200, bottom: 285 })).toBe("inside");
  expect(classify(bottom, edited, { left: 130, top: 213, right: 185, bottom: 233 })).toBe("crossing");
});

test("unknown curves, open paths, invalid bounds and touching edges remain unapproved", () => {
  const rect = { left: 170, top: 22, right: 193, bottom: 26 };
  expect(classify("M 0 0 C 100 0 0 100 0 0", frame, rect)).toBeUndefined();
  expect(classify("M0 0 H100 L0 100", frame, rect)).toBeUndefined();
  expect(classify("M0 0 H50 H100 Z", frame, rect)).toBeUndefined();
  expect(classify(top, frame, { ...rect, left: Number.NaN })).toBeUndefined();
  expect(classify(top, frame, { left: 0, top: 5, right: 10, bottom: 15 })).toBe("crossing");
});
