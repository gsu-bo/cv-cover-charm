import { expect, test } from "bun:test";
import { NEXT_TEMPLATES, type TemplateMotif } from "@/lib/docx-next/templates";

test("the 39 authored native templates avoid detached horizontal micro-rules", () => {
  const found: string[] = [];
  const check = (template: string, motifs?: readonly TemplateMotif[]) => {
    for (const m of motifs ?? []) {
      const w = m.widthFraction * 210;
      const h = m.heightMm ?? 0;
      // Leave attached edge styling, structural bands/frames, and actual rules alone.
      if ((m.shape === "rect" || m.shape === "path") &&
          m.xFraction > 0.025 && m.topMm > 6 &&
          h > 0 && h <= 2.5 && w >= 7 && w <= 48 && w / h >= 7) {
        found.push(`${template}: ${m.topMm}mm, ${w}×${h}mm`);
      }
    }
  };
  for (const [name, t] of Object.entries(NEXT_TEMPLATES)) {
    check(name, t.cover.motifs);
    check(name, t.appCoverFont?.structuralMotifs);
    check(name, t.letter.appSourceFlow?.baseMotifs);
    check(name, t.letter.appSourceFlow?.motifs);
    check(name, t.cv.appClassicFlow?.baseMotifs);
    check(name, t.cv.appClassicFlow?.motifs);
    check(name, t.chrome.band?.motifs);
    check(name, t.chrome.band?.noneMotifs);
    for (const motifs of Object.values(t.pageMotifs ?? {})) check(name, motifs);
  }
  expect(found).toEqual([]);
});
