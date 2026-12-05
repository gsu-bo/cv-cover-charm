import { expect, test } from "bun:test";
import { flowSurfacePaint } from "../../src/lib/docx-next/flow-surface";
import type { Paragraph } from "../../src/lib/docx-next/model";

test("a flowing rubric carries a tapered non-semantic wash without changing editable ink", () => {
  const stops = [
    { color: "EDE7FC", offsetPct: 0 },
    { color: "F9F7FE", offsetPct: 62 },
    { color: "FFFFFF", offsetPct: 100 },
  ];
  const heading = {
    id: "cv.section.custom:familie.heading",
    flowSurface: {
      widthMm: 105, rowWidthMm: 170, heightMm: 6, paddingXMm: 3.4, paddingYMm: 1.2,
      ink: "7F5AF0", outlineMm: 0, radiusMm: 3, gradientFill: stops,
    },
  } as Paragraph;
  const [wash] = flowSurfacePaint(heading).layers!;
  expect(wash.semanticText).toBe(false);
  expect(wash.widthMm).toBe(105);
  expect(wash.cornerRadiiMm).toEqual([3, 0, 0, 3]);
  expect(wash.fill?.stops).toEqual(stops);
  expect(heading.flowSurface?.ink).toBe("7F5AF0");
});

test("optical correction changes only the non-semantic rule inside a native heading", () => {
  const heading = {
    id: "cv.section.schule.heading",
    flowSurface: {
      widthMm: 45, rowWidthMm: 170, heightMm: 6, paddingXMm: 2, paddingYMm: 1,
      ink: "7F5AF0", outlineMm: 0, rule: { color: "7F5AF0", gapMm: 2, heightMm: 0.5, opacity: 0.4 },
    },
  } as Paragraph;
  const offset = 25.4 / 72;
  const before = flowSurfacePaint(heading);
  const after = flowSurfacePaint({
    ...heading,
    flowSurface: {
      ...heading.flowSurface!,
      rule: { ...heading.flowSurface!.rule!, opticalOffsetMm: offset },
    },
  });
  expect(after.layers!.slice(0, -1)).toEqual(before.layers!.slice(0, -1));
  const rule = before.layers!.at(-1)!;
  expect(after.layers!.at(-1)).toEqual({ ...rule, yMm: rule.yMm + offset });
  expect(rule.semanticText).toBe(false);
});
