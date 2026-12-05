import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { buildDossierDocModel } from "../../src/lib/docx-next/build-model";
import { validateDecoration, decorationAssetKey } from "../../src/lib/docx-next/decoration";
import { COVE_FIXTURES, coveFixture } from "../fixtures/docx-next/cove";
import { paintCoveCompactFooter, paintCoveCompactMasthead } from "../../src/lib/docx-next/compact-masthead";
import { firstPageChromePaint } from "../../src/lib/docx-next/page-artwork";
import { COVE } from "../../src/lib/docx-next/templates";
describe("Cove shared asymmetric stationery", () => {
  test("fixtures retain semantic identities and portable deterministic data", () => {
    for (const kind of COVE_FIXTURES) {
      const input = coveFixture(kind),
        model = buildDossierDocModel(input);
      expect(model.issues).toEqual([]);
      expect(model).toEqual(buildDossierDocModel(JSON.parse(JSON.stringify(input))));
      expect(model.templateId).toBe("cove");
    }
  });
  test("independent rectangle corners survive validation and asset identity", () => {
    const model = buildDossierDocModel(coveFixture());
    expect(model.cover.headerShapes?.map((s) => s.cornerRadiiMm)).toEqual([
      [0, 0, 46, 0],
      [0, 0, 0, 48],
    ]);
    const shape = model.cover.headerShapes![1];
    validateDecoration(shape);
    expect(() => validateDecoration({ ...shape, cornerRadiiMm: [0, 0, -1, 0] })).toThrow("corners");
    expect(() => validateDecoration({ ...shape, shape: "circle" })).toThrow("corners");
    expect(decorationAssetKey(shape)).not.toBe(
      decorationAssetKey({ ...shape, cornerRadiiMm: [0, 0, 48, 0] }),
    );
  });
  test("the native compact letter uses a rounded colour cap and hard footer split", () => {
    const {
      letter: { headerShapes },
    } = buildDossierDocModel(coveFixture("continuation"));
    const source = headerShapes![0];
    const palette = { primary: "#5a244f", secondary: "#e36d5a", bg: "#fff8f5" };
    const base = { ...source, xMm: 0, widthMm: 210, yMm: 0, heightMm: 4, cornerRadiiMm: undefined };
    const [band, cap] = paintCoveCompactMasthead(base, palette);
    validateDecoration(band);
    validateDecoration(cap);
    expect(band.fill?.color).toBe("5A244F");
    expect(cap).toMatchObject({ xMm: 162, widthMm: 48, heightMm: 8,
      cornerRadiiMm: [0, 0, 0, 8], fill: { color: "E36D5A" }, opacity: 0.94 });
    const footer = paintCoveCompactFooter({ ...base, yMm: 293 }, palette);
    footer.forEach(validateDecoration);
    expect(footer[2].xMm).toBeCloseTo(159.6);
    expect(footer[2].fill?.color).toBe("E36D5A");
    expect(footer[3].heightMm).toBe(0.35);
    const fixture = buildDossierDocModel(coveFixture("continuation")).letter;
    const isolated = {
      ...fixture,
      artwork: [],
      headerShapes: [
        ...paintCoveCompactMasthead({ ...base, id: "letter.compact.header" }, palette),
        ...paintCoveCompactFooter({ ...base, id: "letter.compact.footer", yMm: 293 }, palette),
      ],
    };
    const bundled = firstPageChromePaint(isolated);
    expect(bundled.header?.layers?.some((layer) => layer.id.includes(".wash:"))).not.toBe(true);
    expect(bundled.body.map((band) => band.layers?.length)).toEqual([2, 4]);
  });
  test("disabled header has quiet paint, while first/contact and continuation own one bay", () => {
    const none = buildDossierDocModel(coveFixture("none"));
    expect(none.letter.headerShapes?.map((s) => s.heightMm)).toEqual([8, 18, 8, 18]);
    expect(none.letter.artwork.some((a) => a.id.includes(".band."))).toBe(false);
    const hidden = coveFixture("none");
    hidden.cv.design.bgOpacity = 0;
    expect(buildDossierDocModel(hidden).cv.headerShapes).toBeUndefined();
    const continued = buildDossierDocModel(coveFixture("continuation"));
    for (const part of [continued.letter, continued.cv]) {
      expect(part.headerShapes?.map((s) => s.repeat)).toEqual(["first", "continuation"]);
      expect(new Set(part.headerShapes?.map((s) => s.id)).size).toBe(part.headerShapes?.length);
      expect(part.headerShapes?.every((s) => s.fill?.color === "E36D5A")).toBe(true);
      expect(part.headerShapes?.[0].heightMm).toBeGreaterThan(part.headerShapes?.[1].heightMm ?? 0);
    }
  });
  test("sidebar uses shared native flow and template descriptors cannot inject renderer code", async () => {
    expect(
      buildDossierDocModel(coveFixture("sidebar")).cv.blocks.some(
        (block) => block.kind === "parallel-flow",
      ),
    ).toBe(true);
    for (const file of [
      "renderer.ts",
      "build-model.ts",
      "template-composition.ts",
      "decoration.ts",
    ])
      expect(readFileSync(`src/lib/docx-next/${file}`, "utf8")).not.toMatch(
        /(?:cove|glow|horizon)["']/i,
      );
    expect(JSON.stringify(COVE)).not.toContain("<w:");
  });
});
