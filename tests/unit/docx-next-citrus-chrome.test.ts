import { expect, test } from "bun:test";
import {
  paintCitrusCompactFooter,
  paintCitrusCompactMasthead,
} from "../../src/lib/docx-next/compact-masthead";
import type { DecorativeShape } from "../../src/lib/docx-next/model";
import { firstPageChromePaint } from "../../src/lib/docx-next/page-artwork";

test("Citrus slice and footer tint travel with the first-page native strips", () => {
  const base: DecorativeShape = {
    id: "letter.compact.header",
    kind: "decorative-shape",
    semanticText: false,
    shape: "rect",
    xMm: 0,
    yMm: 0,
    widthMm: 210,
    heightMm: 4,
    radiusMm: 0,
    opacity: 1,
    fill: { color: "FB7185" },
    stroke: { color: "000000", widthMm: 0 },
  };
  const palette = { primary: "FB7185", secondary: "FBBF24", paper: "FFFDF9" };
  const head = paintCitrusCompactMasthead(base, palette, 0.75, false);
  const foot = paintCitrusCompactFooter(
    { ...base, id: "letter.compact.footer", yMm: 293 },
    palette,
  );
  expect(head[0]).toBe(base);
  const split = firstPageChromePaint({
    id: "letter",
    page: { widthMm: 210, heightMm: 297 },
    artwork: [],
    headerShapes: [...head, ...foot],
  } as Parameters<typeof firstPageChromePaint>[0]);
  expect(split.header).toBeUndefined();
  expect(split.body[0].layers?.some(({ id }) => id.endsWith("citrus-ring"))).toBe(true);
  expect(split.body[1].layers?.some(({ id }) => id.endsWith("footer-edge"))).toBe(true);
});
