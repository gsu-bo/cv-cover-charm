import { expect, test } from "bun:test";
import { briefDocxNextUiEnabled } from "../../src/lib/docx-next/brief-visibility";
import { validateBriefIntegrationModel } from "../../src/lib/brief-docx-next-export";
import { fontDeadline } from "../../src/lib/docx-next/brief-fonts.browser";
import { buildDossierDocModel } from "../../src/lib/docx-next/build-model";
import { composeSourceLetterFlow } from "../../src/lib/docx-next/letter-source-flow";
import { walkBlocks } from "../../src/lib/docx-next/model";
import { DEFAULT_DOSSIER_CHROME_STATE } from "../../src/lib/dossier-chrome";
import { briefFixture } from "../fixtures/docx-next/brief";

test("Brief integration is off unless the exact QA flag is present", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: undefined });
    expect(briefDocxNextUiEnabled()).toBe(false);
    for (const search of [
      "",
      "?docx-next-brief-qa=true",
      "?docx-next-brief-qa=0",
      "?docx-next-brief-qa=1",
    ]) {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { location: { search } },
      });
      expect(briefDocxNextUiEnabled()).toBe(search.endsWith("=1"));
    }
  } finally {
    if (before) Object.defineProperty(globalThis, "window", before);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Brief integration cannot use its renderer opt-in to waive unresolved issues or frozen compositions", () => {
  const model = buildDossierDocModel(briefFixture());
  expect(() => validateBriefIntegrationModel(model)).not.toThrow();
  model.issues.push({
    code: "unresolved-legacy-typography",
    fieldId: "old-field",
    message: "needs binding",
  });
  expect(() => validateBriefIntegrationModel(model)).toThrow("unresolved-legacy-typography");
  model.issues = [];
  model.floatingTableTextFlow = "all-pages";
  expect(() => validateBriefIntegrationModel(model)).toThrow("Nicht freigegebene");
  model.floatingTableTextFlow = undefined;
  model.cv.firstFooter = [];
  expect(() => validateBriefIntegrationModel(model)).toThrow("nicht freigegeben");
  model.cv.firstFooter = undefined;
  const paragraph = model.letter.blocks.find((b) => b.kind === "paragraph")!;
  paragraph.controlPlacement = "inline";
  expect(() => validateBriefIntegrationModel(model)).toThrow("nicht freigegeben");
  paragraph.controlPlacement = undefined;
  model.cv.blocks.push({
    kind: "paragraph-frame",
    id: "forbidden.frame",
    xMm: 20,
    yMm: 20,
    widthMm: 100,
    paragraphs: [],
  });
  expect(() => validateBriefIntegrationModel(model)).toThrow("nicht freigegeben");
});

test("Brief preview paints the compact bands with saved colours and keeps authored footer text", () => {
  const source = briefFixture();
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  source.settings.chrome.sync = false;
  Object.assign(source.settings.chrome.cv, {
    headerBackgroundColor: "#254461",
    footerHeightMm: 6,
  });
  source.letter.design.chromeContent = {
    footerTextEnabled: true,
    footerText: "Persönlicher Hinweis",
  };
  const options = { coverComposition: "authored-frames" as const };
  const previous = buildDossierDocModel(source, options);
  const model = buildDossierDocModel(source, {
    ...options,
    compactChromeComposition: "source-bands",
  });

  expect(model.cover).toEqual(previous.cover);
  expect(model.letter).toEqual(previous.letter);
  expect(
    model.letter.footer.flatMap((paragraph) => paragraph.runs.map((run) => run.text)),
  ).toContain("Persönlicher Hinweis");
  expect(model.cv.blocks).toEqual(previous.cv.blocks);
  expect(model.cv.footer).toEqual([]);
  expect(model.cv.headerShapes).toMatchObject([
    { id: "cv.compact.header", yMm: 0, heightMm: 4, fill: { color: "254461" } },
    { id: "cv.compact.footer", yMm: 291, heightMm: 6, fill: { color: "4B5563" } },
  ]);
});

test("Brief preview uses source letter insets and spacing while preserving native fields", () => {
  const source = briefFixture();
  source.letter.design.font = "sans";
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  const options = {
    coverComposition: "authored-frames",
    compactChromeComposition: "source-bands",
  } as const;
  const previous = buildDossierDocModel(source, options);
  const next = structuredClone(previous);
  composeSourceLetterFlow(next.letter, source, "brief");
  expect(() => validateBriefIntegrationModel(next)).not.toThrow();
  expect(next.letter.page.margins).toMatchObject({ left: 20, right: 20, bottom: 5 });
  expect(next.letter.blocks).toContainEqual(
    expect.objectContaining({ id: "letter.recipient.gap", heightMm: 6 }),
  );
  const fields = (blocks: typeof next.letter.blocks) =>
    walkBlocks(blocks)
      .flatMap((block) => (block.kind === "paragraph" ? block.runs : []))
      .map(({ fieldId, text }) => [fieldId, text]);
  expect(fields(next.letter.blocks)).toEqual(fields(previous.letter.blocks));

  for (const customize of [
    (saved: typeof source) => {
      saved.letter.data.richTextHtml = "<p><strong>Anders</strong></p>";
    },
    (saved: typeof source) => {
      saved.settings.chrome!.shared.letterRecipientOffsetYMm = 3;
    },
    (saved: typeof source) => {
      saved.letter.data.empfaengerFirma = "Zwei\nZeilen";
    },
  ]) {
    const saved = structuredClone(source);
    customize(saved);
    const model = buildDossierDocModel(saved, options);
    const original = structuredClone(model.letter);
    composeSourceLetterFlow(model.letter, saved, "brief");
    expect(model.letter).toEqual(original);
  }
});

test("font capture has a bounded failure instead of hanging or returning unavailable metrics", async () => {
  expect(await fontDeadline(Promise.resolve("loaded"), 50)).toBe("loaded");
  await expect(fontDeadline(new Promise(() => {}), 10)).rejects.toThrow("Zeitlimit");
  await expect(fontDeadline(Promise.reject(new Error("load failed")), 50)).rejects.toThrow(
    "load failed",
  );
});

test("Brief reading preview keeps editable rubric rules without double-counting their default spacing", () => {
  const source = briefFixture();
  source.cv.design.headingRule = "full";
  source.cv.data.sprachen = [{ id: "language", name: "Deutsch", niveau: "Muttersprache" }];
  const headingId = "cv.section.sprachen.heading";
  const native = (input: typeof source, reading = true) =>
    walkBlocks(
      buildDossierDocModel(input, {
        cvContentComposition: "reading-rows",
        ...(reading ? { cvReadingRhythm: "brief-preview" } : {}),
      }).cv.blocks,
    );
  const paragraph = (blocks: ReturnType<typeof native>, id: string) =>
    blocks.find((block) => block.kind === "paragraph" && block.id === id);
  const preview = native(source);
  expect(paragraph(preview, headingId)).toMatchObject({
    beforeMm: 1.2,
    afterMm: 0,
    lineHeight: 1,
    ruleColor: expect.any(String),
    keepNext: true,
  });
  for (const field of ["name", "level"])
    expect(paragraph(preview, `cv.entry.sprachen:language.${field}`)).toMatchObject({
      afterMm: 0.6,
      lineHeight: 1,
      runs: [{ fieldId: `cv.entry.sprachen:language.${field}` }],
    });

  expect(paragraph(native(source, false), headingId)).toMatchObject({ lineHeight: 1.2 });
  source.cv.design.sectionTitleMarginBottomPx = 12;
  expect(paragraph(native(source), headingId)).toMatchObject({
    afterMm: (12 * 25.4) / 96,
  });
  source.cv.design.sectionTitleMarginBottomPx = 0;
  source.cv.design.headingRule = "none";
  expect(paragraph(native(source), headingId)).toMatchObject({ afterMm: 0 });
  delete source.cv.design.sectionTitleMarginBottomPx;
  expect(paragraph(native(source), headingId)).toMatchObject({ afterMm: 0.5 });
});

test("the Brief preview only admits a first-page footer cloned from that part's default footer", () => {
  const source = briefFixture();
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  source.letter.design.chromeContent = {
    footerTextEnabled: true,
    footerText: "Persönlicher Hinweis",
  };
  const model = buildDossierDocModel(source, { chromeFirstPageIdentity: "distinct-stories" });
  expect(model.letter.firstHeader?.length).toBeGreaterThan(0);
  expect(model.letter.firstFooter?.[0]?.runs[0]?.text).toBe("Persönlicher Hinweis");
  expect(() => validateBriefIntegrationModel(model)).toThrow("nicht freigegeben");
  expect(() => validateBriefIntegrationModel(model, "brief", true)).not.toThrow();
  model.letter.firstFooter![0].runs[0].text = "Nicht der gespeicherte Footer";
  expect(() => validateBriefIntegrationModel(model, "brief", true)).toThrow("nicht freigegeben");
});

test("Brief Classic uses measured proportional leading and adjacent rubric rules without changing fields", () => {
  const source = briefFixture();
  source.settings.cvLayout = "classic";
  source.cv.design.headingRule = "full";
  const id = "cv.section.schule.heading";
  const options = {
    exportPart: "cv",
    coverComposition: "authored-frames",
    cvContentComposition: "reading-rows",
    cvReadingRhythm: "brief-preview",
  } as const;
  const getHeading = (model: ReturnType<typeof buildDossierDocModel>) =>
    walkBlocks(model.cv.blocks).find((block) => block.kind === "paragraph" && block.id === id);
  const base = buildDossierDocModel(source, options);
  const heading = getHeading(base);
  if (heading?.kind !== "paragraph") throw Error("Brief school heading missing");
  const surface = {
    variant: "rule",
    widthMm: 34,
    rowWidthMm: 170,
    heightMm: 4,
    paddingXMm: 0,
    paddingYMm: 0,
    outlineMm: 0,
    ink: "223344",
    rule: { color: "223344", gapMm: 3, heightMm: 0.4, opacity: 0.72 },
  } as const;
  const measured = {
    version: 1,
    sourceKey: JSON.stringify(source),
    profile: "brief-sans-v1; unit",
    headers: {},
    textRoles: {
      [id]: {
        text: heading.runs[0].text,
        style: { ...heading.runs[0].style, allCaps: true },
        lineHeightPt: 12,
        relativeLeading: 0.9,
      },
    },
    plainCvRules: { [id]: surface },
  } as const;
  const revised = getHeading(
    buildDossierDocModel(source, { ...options, interiorTextMetrics: measured }),
  );
  expect(revised).toMatchObject({
    lineHeight: 0.9,
    flowSurface: surface,
    runs: [{ fieldId: id, text: heading.runs[0].text, style: { allCaps: true } }],
  });
  expect(revised).not.toHaveProperty("minimumLineHeightPt");
  expect(revised).not.toHaveProperty("ruleColor");
  const mismatch = getHeading(
    buildDossierDocModel(source, {
      ...options,
      interiorTextMetrics: {
        ...measured,
        textRoles: { [id]: { ...measured.textRoles[id], text: "Andere Rubrik" } },
      },
    }),
  );
  expect(mismatch).toEqual(heading);
});
