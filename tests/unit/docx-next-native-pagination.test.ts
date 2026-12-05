import { describe, expect, test } from "bun:test";
import { buildDossierDocModel } from "../../src/lib/docx-next/build-model";
import { walkBlocks } from "../../src/lib/docx-next/model";
import { citrusFixture } from "../fixtures/docx-next/citrus";
import { ledgerFixture } from "../fixtures/docx-next/ledger";

describe("independent native pagination candidates", () => {
  test("Citrus reserves two extra millimetres without changing the editable model or page artwork", () => {
    const source = citrusFixture();
    const options = { exportPart: "cover" } as const;
    const before = buildDossierDocModel(source, options);
    const after = buildDossierDocModel(source, { ...options, coverPagination: "native-gallery" });
    expect(before.cover.page.margins.bottom).toBe(20);
    expect(after.cover.page.margins).toEqual({ ...before.cover.page.margins, bottom: 18 });
    expect(after.cover.headerShapes).toEqual(before.cover.headerShapes);
    expect(after.cover.blocks).toEqual(before.cover.blocks);
    expect(after.cv).toEqual(before.cv);
    expect(after.letter).toEqual(before.letter);
  });
  test("plain Letter retains explicit blank lines without charging a second paragraph margin", () => {
    const source = ledgerFixture();
    source.letter.data.richTextHtml = "";
    source.letter.data.text = "Erste Zeile.\n\nZweiter Absatz.";
    const before = buildDossierDocModel(source, { exportPart: "letter" });
    const after = buildDossierDocModel(source, {
      exportPart: "letter",
      letterPagination: "native-gallery",
    });
    const extract = (model: typeof before) =>
      walkBlocks(model.letter.blocks).flatMap((block) =>
        block.kind === "paragraph" && block.id.startsWith("letter.body.paragraph:")
          ? [{ runs: block.runs.map((r) => r.text).join(""), afterMm: block.afterMm }]
          : [],
      );
    expect(extract(before).map((b) => b.runs)).toEqual(["Erste Zeile.", "", "Zweiter Absatz."]);
    expect(extract(after)).toEqual(extract(before).map((b) => ({ ...b, afterMm: 0 })));
    expect(() =>
      buildDossierDocModel(source, { exportPart: "cv", letterPagination: "native-gallery" }),
    ).toThrow("independent flowing Letter");
  });
  test("native-only options cannot leak into a full dossier or a different part", () => {
    const source = citrusFixture();
    expect(() => buildDossierDocModel(source, { coverPagination: "native-gallery" })).toThrow(
      "independent flowing cover",
    );
    expect(() =>
      buildDossierDocModel(source, { exportPart: "letter", coverPagination: "native-gallery" }),
    ).toThrow("independent flowing cover");
    expect(() =>
      buildDossierDocModel(ledgerFixture(), {
        cvContentComposition: "reading-rows",
        cvReadingRhythm: "native-pagination-qa",
      }),
    ).toThrow("corresponding reading preview");
  });
  test("Ledger keeps the same effective sizes and text in splittable date rows", () => {
    const source = ledgerFixture();
    source.cv.data.labels.kontakt = "Erreichbarkeit";
    source.cv.data.schule = [
      {
        id: "qa-date",
        zeit: "2023 – heute",
        titel: "Sekundarschule",
        ort: "Hubersdorf",
        beschreibung: "Ungekürzter Text für die Fortsetzung.",
      },
    ];
    const saved = structuredClone(source);
    const baseline = buildDossierDocModel(source, { exportPart: "cv" });
    const candidate = buildDossierDocModel(source, {
      exportPart: "cv",
      cvContentComposition: "reading-rows",
      cvReadingRhythm: "native-pagination-qa",
      cvContactComposition: "compact-grid",
    });
    expect(candidate.issues).toEqual([]);
    const blocks = walkBlocks(candidate.cv.blocks);
    const key = "cv.entry.schule:qa-date";
    expect(blocks.find((block) => block.id === key + ".dateRail")).toMatchObject({
      kind: "table",
      rows: [{ keepTogether: false }],
    });
    const description = (model: typeof baseline) =>
      walkBlocks(model.cv.blocks).find((block) => block.id === key + ".description");
    expect(description(candidate)).toMatchObject({
      kind: "paragraph",
      runs: [{ text: "Ungekürzter Text für die Fortsetzung." }],
    });
    expect(description(candidate)).toMatchObject({
      runs: (description(baseline) as { runs: unknown }).runs,
    });
    expect(candidate.cv.blocks.some((block) => block.kind === "page-break")).toBe(false);
    expect(source).toEqual(saved);
  });
});
