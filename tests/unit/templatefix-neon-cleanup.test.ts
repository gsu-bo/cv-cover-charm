import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { NEON } from "@/lib/docx-next/templates";
import { NEON_INTERIOR } from "@/lib/neon-interior";

const coverFixes = readFileSync(
  new URL("../../src/components/cover/template-typography-fixes.css", import.meta.url),
  "utf8",
);
const cvRules = readFileSync(
  new URL("../../src/components/cv/full-section-rules.css", import.meta.url),
  "utf8",
);

describe("Neon template cleanup", () => {
  test("cover hides the legacy separator above Kontakt", () => {
    expect(coverFixes).toContain(
      'div[data-dossier-document="cover"][data-dossier-template="neon"]',
    );
    expect(coverFixes).toContain('[data-block-id="trenner"]');
    expect(coverFixes).toContain("display: none !important;");
  });

  test("editable Neon interiors use a light CV masthead, unframed letter, and no cover paint", () => {
    const cv = NEON.cv.appClassicFlow?.baseMotifs ?? [];
    const letter = NEON.letter.appSourceFlow?.baseMotifs ?? [];
    expect(cv.map((m) => [m.repeat, m.fillColor, m.widthFraction])).toEqual([
      ["first", NEON_INTERIOR.tint.slice(1), 1],
      ["first", NEON_INTERIOR.rule.slice(1), 1],
    ]);
    expect(letter).toHaveLength(1);
    expect(letter[0]).toMatchObject({
      heightMm: NEON_INTERIOR.letterMark.heightMm, fillColor: NEON_INTERIOR.violet.slice(1),
    });
    expect(NEON.cover.motifs).toEqual([]);
  });

  test("Neon modern CV hides sidebar and header micro-rules without route-only attrs", () => {
    expect(cvRules).toContain('div[data-cv-template="neon"][data-dossier-document="cv"]');
    expect(cvRules).toContain('[data-cv-section="sidebar"]');
    expect(cvRules).toContain('[data-cv-accent="header"]');
  });
});
