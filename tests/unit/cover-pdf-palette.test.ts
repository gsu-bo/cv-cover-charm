import { expect, test } from "bun:test";
import { resolveCoverPalette } from "../../src/components/cover/template-slots";
import type { TemplateId } from "../../src/components/cover/types";
import { coverPdfDocumentFromSaved } from "../../src/lib/dossier-pdf-document";

test("empty imported palettes keep the theme, including dark and gradient PDF covers", () => {
  for (const template of ["gallery", "verlauf2", "verlauf3", "edelDark"] as TemplateId[]) {
    const standard = resolveCoverPalette(template);
    const snapshot = coverPdfDocumentFromSaved({ template, data: {}, colors: { [template]: {} } });
    expect(snapshot?.colors).toEqual(standard);
    expect(snapshot?.colors.bg).toBeDefined();
    expect(snapshot?.colors.ink).toBeDefined();
  }
  expect(resolveCoverPalette("edelDark" as TemplateId).bg).toBe("#171716");
});

test("incomplete palettes retain user overrides and only fill absent slots", () => {
  const template = "gallery" as TemplateId;
  const input = { accent: "#831243", coverPaper: "#fcfaf1", primary: "" };
  const before = { ...input };
  const colors = coverPdfDocumentFromSaved({
    template,
    data: {},
    colors: { [template]: input },
  })?.colors;
  expect(colors).toEqual({
    ...resolveCoverPalette(template),
    accent: input.accent,
    coverPaper: input.coverPaper,
  });
  expect(input).toEqual(before);
});
