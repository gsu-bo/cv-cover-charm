import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import fixture from "../fixtures/docx-next/sidebar-contact-chrome-23okt.json";
import { buildAppDocxNextModel } from "../../src/lib/dossier-docx-next-export";
import {
  assertAppDocxNextSource,
  docxDownloadErrorMessage,
  DocxDownloadError,
} from "../../src/lib/docx-next/app-source";
import { buildDossierDocModel } from "../../src/lib/docx-next/build-model";
import { authoredCoverMeasurementBlocks } from "../../src/lib/docx-next/cover-authored";
import { withUserStyleKeys } from "../../src/components/cover/user-style-precedence";
import { composeTwoPageCvSidebar } from "../../src/lib/docx-next/cv-sidebar-two-page";
import { walkBlocks } from "../../src/lib/docx-next/model";
import { renderDossierDocx } from "../../src/lib/docx-next/renderer";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { DossierExportDialog } from "../../src/components/dossier/DossierExportDialog";
import type { DossierAppSnapshot } from "../../src/lib/docx-next/source";
import type { CoverTextMetrics } from "../../src/components/cover/text-metrics";
import type { CvSidebarTextMetrics } from "../../src/lib/docx-next/cv-sidebar-text-metrics";
import type { InteriorTextMetrics } from "../../src/lib/docx-next/interior-metrics";
import { DEFAULT_DOSSIER_CHROME_STATE } from "../../src/lib/dossier-chrome";
import { NEXT_TEMPLATES } from "../../src/lib/docx-next/templates";
import { isCoverFamilyDocxQaTemplate } from "../../src/lib/docx-next/cover-family-visibility";

function setup() {
  return {
    source: structuredClone(fixture.snapshot) as unknown as DossierAppSnapshot,
    measured: {
      cover: structuredClone(fixture.metrics) as CoverTextMetrics,
      sidebar: structuredClone(fixture.sidebarMetrics) as CvSidebarTextMetrics,
      interior: structuredClone(fixture.interiorMetrics) as InteriorTextMetrics,
    },
  };
}

test("Studio and Sonne preserve saved geometry instead of silently narrowing edited text rails", () => {
  const { source } = setup();
  const seed = source.cover.blocks.find((block) => block.kind === "text")!;
  for (const [template, id, expected] of [
    ["studio", "beilagen", 56],
    ["sonne", "kicker", 83],
  ] as const) {
    const cover = { ...source.cover, template };
    const defaultBlock = { ...seed, id, style: { ...seed.style, w: 97 } };
    expect(authoredCoverMeasurementBlocks([defaultBlock], cover)[0].style.w).toBe(expected);
    const moved = withUserStyleKeys(defaultBlock, { x: 40 });
    expect(authoredCoverMeasurementBlocks([moved], cover)[0].style.w).toBe(97);
    const resized = withUserStyleKeys(defaultBlock, { w: 97 });
    expect(authoredCoverMeasurementBlocks([resized], cover)[0].style.w).toBe(97);
  }
});

test("native title-page descriptors and diagnostic capabilities do not imply Word download support", () => {
  const ids = Object.keys(NEXT_TEMPLATES);
  expect(ids).toHaveLength(39);
  expect(ids.filter(isCoverFamilyDocxQaTemplate).sort()).toEqual(["freundlich", "neon", "verlauf"]);
  expect(
    ids
      .filter((id) => NEXT_TEMPLATES[id].cover.nativePhotoPlaceholder === "editable-initials")
      .sort(),
  ).toEqual(["freundlich", "neon", "verlauf"]);

  for (const id of ids) {
    expect(NEXT_TEMPLATES[id].id).toBe(id);
    const { source } = setup();
    source.cover.template = id as typeof source.cover.template;
    // Leave the other two parts on the reviewed fixture: the cover itself
    // must block the dossier, independently of Letter or CV selection.
    for (const part of ["cover", undefined] as const) {
      const approve = () => assertAppDocxNextSource(source, part);
      if (
        id === "modern" ||
        (["brief", "serioes", "human", "freundlich", "forestFlow", "studio3", "colorful", "blockig", "terracotta", "sonne", "studio", "neon", "aurora", "verlauf", "citrus", "edge", "glow", "horizon", "sunrise", "violetPulse", "studio2", "warm2", "warm3", "verlauf2", "verlauf3", "ledger", "prism", "orbit", "cove", "ribbon", "diagonal", "gallery"].includes(id) &&
          part === "cover")
      )
        expect(approve).not.toThrow();
      else if (
        ["klassisch", "monoLuxe", "edel", "welle", "pastell", "edelDark"].includes(id) &&
        part === "cover"
      )
        expect(approve).toThrow(/Schrift «Times»/);
      else
        expect(approve, `${id} must not inherit Modern's release`).toThrow(/unterstützt.*Modern/);
    }
  }
});

test("application composition retains the reviewed ordinary photo, recipient flow and measured headers", () => {
  const { source, measured } = setup(),
    before = structuredClone(source);
  const model = buildAppDocxNextModel(source, measured);
  const reviewed = buildDossierDocModel(source, {
    coverComposition: "authored-frames",
    coverTextMetrics: measured.cover,
    coverBadgePlacement: "body",
    cvSidebarComposition: "shared-body-stories",
    cvSidebarTextMetrics: measured.sidebar,
    interiorTextMetrics: measured.interior,
    chromeFirstPageIdentity: "distinct-stories",
    letterFlowComposition: "source-lines-with-recipient-guard",
    cvPhotoComposition: "ordinary-picture",
  });
  expect(model).toEqual(reviewed);
  expect(source).toEqual(before);
  const photo = model.cv.blocks.find((b) => b.kind === "image" && b.id === "cv.person.photo");
  expect(photo?.kind === "image" && photo.nativeOwner).toBe("page-picture");
  expect(model.cv.headerFrames?.length).toBeGreaterThan(0);
  const recipient = walkBlocks(model.letter.blocks).find(
    (b) => b.id === "letter.recipient.minimum-block",
  );
  expect(recipient?.kind === "table" && recipient.firstCellStartParagraph).toBe("one-twip");
  const standalone = buildAppDocxNextModel(source, measured, "letter");
  const standaloneRecipient = walkBlocks(standalone.letter.blocks).find(
    (b) => b.id === "letter.recipient.minimum-block",
  );
  expect(
    standaloneRecipient?.kind === "table" && standaloneRecipient.firstCellStartParagraph,
  ).toBeUndefined();
});

test("app export rejects unrelated model issues instead of applying the broad renderer override", () => {
  const { source, measured } = setup();
  source.settings.unresolvedTypography = ["legacy-unresolved-field"];
  measured.sidebar.sourceKey = measured.interior.sourceKey = JSON.stringify(source);
  expect(() => buildAppDocxNextModel(source, measured)).toThrow(/Layout-Einstellungen/);
});

for (const part of ["cover", "letter", "cv"] as const)
  test(`single ${part} download excludes the other documents, stories and image assets`, async () => {
    const { source, measured } = setup();
    const model = buildAppDocxNextModel(source, measured);
    const ids = ["cover", "letter", "cv"] as const;
    for (const id of ids) {
      const paragraph = walkBlocks(model[id].blocks).find((block) => block.kind === "paragraph");
      if (!paragraph || paragraph.kind !== "paragraph") throw Error("Missing paragraph fixture");
      model[id].blocks.push({
        ...structuredClone(paragraph),
        id: `${id}.download-marker`,
        runs: [{ ...paragraph.runs[0], text: `Only-this-${id}-document` }],
      });
    }
    const normalized: string[] = [];
    const image = {
      bytes: Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8Dwn4GBgQEADfsB/4fYjl4AAAAASUVORK5CYII=",
        ),
        (c) => c.charCodeAt(0),
      ),
      widthPx: 2,
      heightPx: 1,
      extension: "png" as const,
      contentType: "image/png" as const,
    };
    const blob = await renderDossierDocx(model, {
      part,
      allowUnacceptedModelIssues: true,
      normalizeImage: async (source) => {
        normalized.push(source);
        return image;
      },
      rasterizeDecoration: async () => image,
    });
    const pkg = Object.fromEntries(
      readZipEntries(new Uint8Array(await blob.arrayBuffer())).map((entry) => [
        entry.name,
        new TextDecoder().decode(entry.bytes),
      ]),
    );
    const xml = Object.values(pkg).join("\n");
    expect(xml).toContain(`Only-this-${part}-document`);
    for (const other of ids.filter((id) => id !== part)) {
      expect(xml).not.toContain(`Only-this-${other}-document`);
      expect(
        Object.keys(pkg).some(
          (key) => key.startsWith(`word/${other}-header`) || key.startsWith(`word/${other}-footer`),
        ),
      ).toBe(false);
    }
    const selected = model[part];
    const ownSources = new Set(
      walkBlocks([
        ...selected.blocks,
        ...selected.header,
        ...(selected.firstHeader ?? []),
        ...selected.footer,
        ...(selected.firstFooter ?? []),
        ...(selected.headerImages ?? []),
      ]).flatMap((block) => (block.kind === "image" ? [block.source] : [])),
    );
    expect(new Set(normalized)).toEqual(ownSources);
    if (part === "cv") {
      expect(pkg["word/document.xml"]).toContain("<wp:anchor");
      expect(pkg["word/document.xml"]).not.toContain('w:tag w:val="cv.person.photo"');
    }
  });

test("app export rejects changed inputs with stale browser measurements", () => {
  const { source, measured } = setup();
  source.cv.data.person.vorname = "Changed after measurement";
  expect(() => buildAppDocxNextModel(source, measured)).toThrow(/veraltet/);
});

test("the two-page Word export refuses a page boundary through one native entry without mutating the model", () => {
  const { source, measured } = setup();
  const { cv } = buildAppDocxNextModel(source, measured, "cv");
  const blocks = walkBlocks(cv.blocks);
  const fields: NonNullable<CvSidebarTextMetrics["fieldPages"]> = Object.fromEntries(
    blocks.filter((block) => block.kind === "paragraph").map(({ id }) => [id, 1]),
  );
  const entry = blocks.find(
    (block) => block.kind === "entry" && block.id.startsWith("cv.entry.erfahrung:"),
  );
  if (entry?.kind !== "entry") throw Error("Missing measured experience entry");
  const [first, second] = walkBlocks(entry.blocks).filter((block) => block.kind === "paragraph");
  expect(fields[first.id]).toBe(1);
  fields[second.id] = 2;
  const before = structuredClone(cv);
  expect(() => composeTwoPageCvSidebar(cv, fields)).toThrow(/nicht sicher aufgeteilt/);
  expect(cv).toEqual(before);
});

test("availability keeps other templates, free classic layouts and unmeasured font/header modes explicit", () => {
  for (const change of [
    (s: DossierAppSnapshot) => {
      s.cover.template = "brief";
    },
    (s: DossierAppSnapshot) => {
      s.settings.cvLayout = "classic";
      s.cv.data.sectionLayouts = { person: { positioning: "free", x: 20, y: 45 } };
    },
    (s: DossierAppSnapshot) => {
      s.cv.design.font = "serif";
    },
    (s: DossierAppSnapshot) => {
      s.settings.chrome!.shared.headerMode = "none";
    },
  ]) {
    const { source } = setup();
    change(source);
    expect(() => assertAppDocxNextSource(source)).toThrow();
  }
});

for (const part of [undefined, "letter", "cv"] as const)
  test(`default compact chrome is supported for ${part ?? "the dossier"}`, () => {
    const { source } = setup();
    source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
    const before = structuredClone(source);
    expect(() => assertAppDocxNextSource(source, part)).not.toThrow();
    expect(source).toEqual(before);
  });

test("compact chrome keeps custom text, gradients and offsets blocked", () => {
  for (const change of [
    (source: DossierAppSnapshot) => {
      source.letter.design.chromeContent = { headerTextEnabled: true, headerText: "Extra header" };
    },
    (source: DossierAppSnapshot) => {
      source.settings.chrome!.shared.headerGradientColor = "#223344";
    },
    (source: DossierAppSnapshot) => {
      source.settings.chrome!.shared.footerGradientColor = "#223344";
    },
    (source: DossierAppSnapshot) => {
      source.settings.chrome!.shared.headerContentOffsetYMm = 2;
    },
    (source: DossierAppSnapshot) => {
      source.settings.chrome!.shared.letterRecipientOffsetYMm = 2;
    },
  ]) {
    const { source } = setup();
    source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
    change(source);
    expect(() => assertAppDocxNextSource(source)).toThrow(/kompakte Kopf- und Fussstreifen/);
  }
});

test("compact chrome respects whether the remembered continuation mode is active", () => {
  for (const mode of ["none", "contact"] as const) {
    const { source } = setup();
    const chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
    source.settings.chrome = chrome;
    chrome.shared.headerContinuationMode = mode;
    const before = structuredClone(source);
    for (const part of [undefined, "letter", "cv"] as const)
      expect(() => assertAppDocxNextSource(source, part)).not.toThrow();
    expect(source).toEqual(before);
    chrome.shared.headerDifferentFirstPage = true;
    for (const part of [undefined, "letter", "cv"] as const)
      expect(() => assertAppDocxNextSource(source, part)).toThrow(/Header ab Seite 2/);
  }
});

test("mixed dossier header modes stay blocked while independent single exports retain their own mode", () => {
  const { source } = setup();
  const chrome = source.settings.chrome!;
  chrome.sync = false;
  chrome.letter = { ...chrome.shared, headerMode: "compact" };
  chrome.cv = { ...chrome.shared, headerMode: "contact" };
  expect(() => assertAppDocxNextSource(source)).toThrow(/denselben Kopfzeilenmodus/);
  expect(() => assertAppDocxNextSource(source, "letter")).not.toThrow();
  expect(() => assertAppDocxNextSource(source, "cv")).not.toThrow();
});

test("contact letters and CVs may switch continuation modes", () => {
  for (const headerContinuationMode of ["compact", "none"] as const) {
    const { source } = setup();
    const chrome = source.settings.chrome!;
    chrome.shared.headerMode = "contact";
    chrome.shared.headerDifferentFirstPage = true;
    chrome.shared.headerContinuationMode = headerContinuationMode;
    expect(() => assertAppDocxNextSource(source, "letter")).not.toThrow();
    expect(() => assertAppDocxNextSource(source, "cv")).not.toThrow();
    expect(() => assertAppDocxNextSource(source)).not.toThrow();
    chrome.shared.headerDifferentFirstPage = false;
    expect(() => assertAppDocxNextSource(source)).not.toThrow();
  }
});

test("normal export dialog offers one plainly labelled Word download without technical variants", () => {
  const html = renderToStaticMarkup(
    <DossierExportDialog
      open
      cvPageCount={2}
      warnings={[]}
      coverChanged={false}
      downloading={false}
      jsonAvailable
      pdfAvailable={false}
      onClose={() => {}}
      onDownload={() => {}}
    />,
  );
  expect(html).toContain("Bearbeitbares Dossier (DOCX)");
  expect(html).not.toContain("DOCX Next");
  expect(html).not.toContain("Vorschau");
  expect(html).not.toContain("Testexport");
  expect(html).toContain("Titelblatt:");
  const editor = renderToStaticMarkup(
    <DossierExportDialog
      open
      cvPageCount={2}
      warnings={[]}
      coverChanged={false}
      downloading={false}
      onClose={() => {}}
      onDownload={() => {}}
    />,
  );
  expect(editor).not.toContain("DOCX herunterladen");
  expect(editor).not.toContain("DOCX Next");
  expect(
    docxDownloadErrorMessage(new Error("DOCX Next: native paragraph model unaccepted")),
  ).not.toContain("DOCX Next");
  expect(docxDownloadErrorMessage(new DocxDownloadError("Bitte Schrift wählen."))).toBe(
    "Bitte Schrift wählen.",
  );
});

test("Word availability rejects formatted letter text before promising a download", () => {
  const { source } = setup();
  source.letter.data.richTextHtml = '<div data-align="left">Formatierter Brief</div>';
  const before = structuredClone(source);
  expect(() => assertAppDocxNextSource(source)).toThrow("formatierten Brieftext noch nicht");
  expect(source).toEqual(before);
});

test("Word availability shares the existing source-letter layout gate", () => {
  for (const customize of [
    (source: DossierAppSnapshot) => {
      source.letter.design.bodyFontSizePt = 13;
    },
    (source: DossierAppSnapshot) => {
      source.letter.design.ruleAfterSubject = true;
    },
    (source: DossierAppSnapshot) => {
      source.settings.margins = { letter: { top: 30, right: 20, bottom: 20, left: 20 } };
    },
  ]) {
    const { source } = setup();
    customize(source);
    expect(() => assertAppDocxNextSource(source)).toThrow("Brief-Einstellungen");
  }
});

test("explicit second-page rubrics support CV and dossier Word downloads", () => {
  const { source } = setup();
  const data = source.cv.data;
  const secondPage = { page: 2, positioning: "flow", width: "full" } as const;
  data.sectionLayouts = { hobbys: secondPage, schule: secondPage };
  data.hidden.schule = true;
  const hobbies = data.hobbys;
  data.hobbys = ["  "];
  expect(() => assertAppDocxNextSource(source)).not.toThrow();

  data.hobbys = hobbies;
  expect(() => assertAppDocxNextSource(source)).not.toThrow();
  for (const part of ["cover", "letter", "cv"] as const) {
    expect(() => assertAppDocxNextSource(source, part)).not.toThrow();
  }
  source.cv.design.useElements = true;
  expect(() => assertAppDocxNextSource(source)).toThrow(/Seite 2.*PDF-Download/);
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/Seite 2.*PDF-Download/);

  data.sectionLayouts = {};
  source.cv.elements = [{ id: "page-two", label: "Hinweis", text: "Text", page: 2 }];
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/Seite 2.*PDF-Download/);
  source.cv.elementStyles["page-two"] = { hidden: true };
  expect(() => assertAppDocxNextSource(source, "cv")).not.toThrow();
});

test("CV-only model retains the reviewed CV when other document templates and typography are unsupported", () => {
  const { source, measured } = setup();
  const baseline = buildAppDocxNextModel(source, measured);
  source.cover.template = "citrus";
  source.letter.design.template = "warm";
  source.letter.design.font = "serif";
  source.letter.data.richTextHtml = "<p><strong>Only in the letter</strong></p>";
  measured.sidebar.sourceKey = measured.interior.sourceKey = JSON.stringify(source);
  delete measured.interior.headers.letter;
  const before = structuredClone(source);
  expect(() => assertAppDocxNextSource(source)).toThrow();
  const result = buildAppDocxNextModel(
    source,
    { sidebar: measured.sidebar, interior: measured.interior },
    "cv",
  );
  expect(result.cv).toEqual(baseline.cv);
  expect(result.cover.blocks).toEqual([]);
  expect(result.letter.blocks).toEqual([]);
  expect(result.issues).toEqual([]);
  expect(source).toEqual(before);
});

test("CV-only download keeps the CV's own unsupported template and font blocked", () => {
  for (const change of [
    (source: DossierAppSnapshot) => {
      source.cv.design.template = "citrus";
    },
    (source: DossierAppSnapshot) => {
      source.cv.design.font = "serif";
    },
    (source: DossierAppSnapshot) => {
      source.settings.cvLayout = "classic";
      source.cv.data.sectionLayouts = { person: { positioning: "free", x: 20, y: 45 } };
    },
  ]) {
    const { source } = setup();
    change(source);
    expect(() => assertAppDocxNextSource(source, "cv")).toThrow();
  }
});

test("Modern without saved CV columns exports ordinary full-width rows without changing the draft", () => {
  const { source, measured } = setup();
  source.settings.cvLayout = "classic";
  source.cv.data.sectionLayouts = {};
  source.cv.design.useElements = false;
  source.cv.design.sectionTitlePill = false;
  measured.interior.sourceKey = JSON.stringify(source);
  measured.interior.cvMasonryColumns = [];
  const before = structuredClone(source);
  for (const part of [undefined, "cv"] as const) {
    expect(() => assertAppDocxNextSource(source, part)).not.toThrow();
    const model = buildAppDocxNextModel(source, measured, part);
    expect(model.cv.blocks.some((block) => block.id === "cv.section.person")).toBe(true);
    expect(walkBlocks(model.cv.blocks).some((block) => block.kind === "parallel-flow")).toBe(false);
  }
  expect(source).toEqual(before);
});

test("unresolved CV typography remains blocking in a CV-only model", () => {
  const { source, measured } = setup();
  source.settings.unresolvedTypography = ["cv.legacy-unknown"];
  measured.sidebar.sourceKey = measured.interior.sourceKey = JSON.stringify(source);
  expect(() => buildAppDocxNextModel(source, measured, "cv")).toThrow(/Layout-Einstellungen/);
});

test("unresolved letter typography does not block a CV-only model", () => {
  const { source, measured } = setup();
  source.settings.unresolvedTypography = ["letter.legacy-unknown"];
  measured.sidebar.sourceKey = measured.interior.sourceKey = JSON.stringify(source);
  expect(buildAppDocxNextModel(source, measured, "cv").issues).toEqual([]);
  expect(() => buildAppDocxNextModel(source, measured)).toThrow(/Layout-Einstellungen/);
});

test("CV-only metadata uses the CV name and never unrelated cover metadata", () => {
  const { source, measured } = setup();
  source.cover.data.meta = {
    title: "PRIVATE COVER TITLE",
    author: "OTHER PERSON",
    subject: "PRIVATE SUBJECT",
    keywords: "PRIVATE KEYWORDS",
  };
  measured.sidebar.sourceKey = measured.interior.sourceKey = JSON.stringify(source);
  const model = buildAppDocxNextModel(source, measured, "cv");
  expect(model.metadata.author).toBe(
    [source.cv.data.person.vorname, source.cv.data.person.nachname].filter(Boolean).join(" "),
  );
  expect(JSON.stringify(model.metadata)).not.toContain("PRIVATE");
});

test("a CV-only model exports one document by default and preserves that scope through JSON", async () => {
  const { source, measured } = setup();
  const model = buildAppDocxNextModel(source, measured, "cv");
  const image = {
    bytes: Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8Dwn4GBgQEADfsB/4fYjl4AAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    ),
    widthPx: 2,
    heightPx: 1,
    extension: "png" as const,
    contentType: "image/png" as const,
  };
  const options = {
    allowUnacceptedModelIssues: true,
    normalizeImage: async () => image,
    rasterizeDecoration: async () => image,
  };
  const bytes = new Uint8Array(await (await renderDossierDocx(model, options)).arrayBuffer());
  const restored = new Uint8Array(
    await (await renderDossierDocx(JSON.parse(JSON.stringify(model)), options)).arrayBuffer(),
  );
  expect(restored).toEqual(bytes);
  const parts = readZipEntries(bytes);
  const xml = new TextDecoder().decode(
    parts.find((part) => part.name === "word/document.xml")!.bytes,
  );
  expect((xml.match(/<w:sectPr>/g) ?? []).length).toBe(1);
  expect(xml).toContain("cv.person.name");
  expect(xml).not.toContain("letter.");
  expect(xml).not.toContain("cover.");
  await expect(renderDossierDocx(model, { ...options, part: "cover" })).rejects.toThrow(
    /ausgewählten Dossierteil/,
  );
});

for (const part of ["cover", "letter"] as const) {
  test(`${part}-only builds the reviewed document without unrelated templates, fonts or measurements`, () => {
    const { source, measured } = setup();
    const baseline = buildAppDocxNextModel(source, measured);
    source.cv.design.template = "citrus";
    source.cv.design.font = "serif";
    source.settings.cvLayout = "classic";
    source.settings.chrome!.sync = false;
    source.settings.chrome!.cv.headerMode = "compact";
    if (part === "cover") {
      source.letter.design.template = "warm";
      source.letter.design.font = "serif";
      source.letter.data.richTextHtml = "<p><strong>Unrelated</strong></p>";
    } else {
      source.cover.template = "citrus";
      delete measured.interior.headers.cv;
    }
    measured.interior.sourceKey = JSON.stringify(source);
    const before = structuredClone(source);
    const result = buildAppDocxNextModel(
      source,
      part === "cover" ? { cover: measured.cover } : { interior: measured.interior },
      part,
    );
    const baselineBlocks = structuredClone(baseline[part].blocks);
    if (part === "letter") {
      const table = baselineBlocks.find((b) => b.id === "letter.recipient.minimum-block");
      if (table?.kind !== "table") throw Error("Missing dossier recipient table");
      delete table.firstCellStartParagraph;
    }
    expect(result[part].blocks).toEqual(baselineBlocks);
    expect(result[part].headerFrames).toEqual(baseline[part].headerFrames);
    expect(result[part].artwork).toEqual(baseline[part].artwork);
    for (const other of ["cover", "letter", "cv"] as const)
      if (other !== part) {
        expect(result[other].blocks).toEqual([]);
        expect(result[other].header).toEqual([]);
        expect(result[other].artwork).toEqual([]);
      }
    expect(result.exportPart).toBe(part);
    expect(source).toEqual(before);
    expect(() => assertAppDocxNextSource(source)).toThrow();
  });

  test(`${part}-only retains its own unsupported template and typography gates`, () => {
    const { source } = setup();
    if (part === "cover") source.cover.template = "frame" as typeof source.cover.template;
    else source.letter.design.template = "warm";
    expect(() => assertAppDocxNextSource(source, part)).toThrow(/Vorlage/);
    const font = setup().source;
    if (part === "cover")
      font.cover.blocks.find((block) => block.kind === "text" && !block.style.hidden)!.style.font =
        "serif";
    else font.letter.design.fontOverride = "serif";
    expect(() => assertAppDocxNextSource(font, part)).toThrow(/Sans/);
  });

  test(`${part}-only excludes known unrelated legacy typography but retains unresolved own or ambiguous fields`, () => {
    const { source, measured } = setup();
    source.settings.unresolvedTypography = [
      "cv.unknown",
      ...(part === "cover" ? ["letter.unknown"] : ["cover.unknown"]),
    ];
    measured.interior.sourceKey = JSON.stringify(source);
    expect(() => buildAppDocxNextModel(source, measured, part)).not.toThrow();
    for (const field of [`${part}.unknown`, "ambiguous-legacy-field"]) {
      source.settings.unresolvedTypography = [field];
      measured.interior.sourceKey = JSON.stringify(source);
      expect(() => buildAppDocxNextModel(source, measured, part)).toThrow(/Layout-Einstellungen/);
    }
  });

  test(`${part}-only exports a single section by default and retains scope after JSON restore`, async () => {
    const { source, measured } = setup();
    const model = buildAppDocxNextModel(source, measured, part);
    const image = {
      bytes: Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8Dwn4GBgQEADfsB/4fYjl4AAAAASUVORK5CYII=",
        ),
        (c) => c.charCodeAt(0),
      ),
      widthPx: 2,
      heightPx: 1,
      extension: "png" as const,
      contentType: "image/png" as const,
    };
    const options = {
      allowUnacceptedModelIssues: true,
      normalizeImage: async () => image,
      rasterizeDecoration: async () => image,
    };
    const bytes = new Uint8Array(await (await renderDossierDocx(model, options)).arrayBuffer());
    const restored = new Uint8Array(
      await (await renderDossierDocx(JSON.parse(JSON.stringify(model)), options)).arrayBuffer(),
    );
    expect(restored).toEqual(bytes);
    const pkg = readZipEntries(bytes);
    const xml = new TextDecoder().decode(pkg.find((p) => p.name === "word/document.xml")!.bytes);
    expect((xml.match(/<w:sectPr>/g) ?? []).length).toBe(1);
    expect(xml).toContain(`${part}.`);
    if (part === "cover") {
      const sectionStart = xml.indexOf("<w:sectPr>");
      const closingParagraph = xml.slice(xml.lastIndexOf("<w:p>", sectionStart), sectionStart);
      expect(closingParagraph).toContain("</w:p>");
      expect(closingParagraph).not.toContain("<w:framePr");
      expect(closingParagraph).not.toContain("<w:sdt");
    }
    for (const other of ["cover", "letter", "cv"].filter((id) => id !== part)) {
      expect(xml).not.toContain(`${other}.`);
      expect(pkg.some((entry) => entry.name.startsWith(`word/${other}-header`))).toBe(false);
    }
    await expect(renderDossierDocx(model, { ...options, part: "cv" })).rejects.toThrow(
      /ausgewählten Dossierteil/,
    );
  });
}

test("standalone letter still blocks rich text and metadata comes from its own subject and sender", () => {
  const { source, measured } = setup();
  source.cover.data.meta = {
    title: "UNRELATED TITLE",
    author: "UNRELATED AUTHOR",
    subject: "UNRELATED SUBJECT",
    keywords: "UNRELATED KEYWORDS",
  };
  measured.interior.sourceKey = JSON.stringify(source);
  const model = buildAppDocxNextModel(source, measured, "letter");
  expect(model.metadata).toEqual({
    title: "Motivationsschreiben",
    author: [source.cover.data.vorname, source.cover.data.nachname].filter(Boolean).join(" "),
    subject: source.letter.data.betreff,
    keywords: "",
  });
  source.letter.data.richTextHtml = "<p><strong>Formatted</strong></p>";
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/formatierten Brieftext/);
});

test("acceptance matrix: a non-Modern part cannot enter regular DOCX via a mixed dossier", () => {
  const parts = ["cover", "letter", "cv"] as const;
  for (const id of Object.keys(NEXT_TEMPLATES)) {
    for (const part of parts) {
      const { source } = setup();
      const template = id as typeof source.cover.template;
      if (part === "cover") source.cover.template = template;
      if (part === "letter") {
        source.letter.design.template = template;
        if (["brief", "serioes", "human", "freundlich", "forestFlow", "studio3", "colorful", "blockig", "terracotta", "sonne", "studio", "neon", "aurora", "verlauf", "citrus", "edge", "glow", "horizon", "sunrise", "violetPulse", "studio2", "warm2", "warm3", "verlauf2", "verlauf3", "ledger", "prism", "orbit", "cove", "ribbon", "diagonal", "gallery"].includes(id)) {
          source.settings.chrome!.sync = false;
          source.settings.chrome!.letter.headerMode = "compact";
          source.settings.chrome!.letter.headerDifferentFirstPage = false;
        }
      }
      if (part === "cv") {
        source.cv.design.template = template;
        if (id === "ledger" || id === "prism" || id === "orbit" || id === "cove" || id === "ribbon" || id === "diagonal" || id === "gallery") {
          source.settings.cvLayout = "classic";
          source.cv.data.sectionLayouts = {};
          source.cv.design.useElements = false;
          source.settings.chrome!.sync = false;
          source.settings.chrome!.cv.headerMode = "compact";
          source.settings.chrome!.cv.headerDifferentFirstPage = false;
        }
      }
      const solo = () => assertAppDocxNextSource(source, part);
      const dossier = () => assertAppDocxNextSource(source);
      if (id === "modern") {
        expect(solo).not.toThrow();
        expect(dossier).not.toThrow();
      } else {
        if (
          (["brief", "serioes"].includes(id) && part !== "cv") ||
          (id === "human" && part !== "cv") ||
          (id === "freundlich" && part !== "cv") ||
          (id === "forestFlow" && part !== "cv") ||
          (id === "studio3" && part !== "cv") ||
          (id === "colorful" && part !== "cv") ||
          (id === "blockig" && part !== "cv") ||
          (id === "terracotta" && part !== "cv") ||
          (id === "sonne" && part !== "cv") ||
          (id === "studio" && part !== "cv") ||
          (id === "neon" && part !== "cv") ||
          (id === "aurora" && part !== "cv") ||
          (id === "verlauf" && part !== "cv") ||
          (id === "citrus" && part !== "cv") ||
          (id === "edge" && part !== "cv") ||
          (id === "glow" && part !== "cv") ||
          (id === "horizon" && part !== "cv") ||
          (id === "sunrise" && part !== "cv") ||
          (id === "violetPulse" && part !== "cv") ||
          (id === "studio2" && part !== "cv") ||
          (id === "warm2" && part !== "cv") ||
          (id === "warm3" && part !== "cv") ||
          (id === "verlauf2" && part !== "cv") ||
          (id === "verlauf3" && part !== "cv") ||
          id === "ledger" ||
          id === "prism" ||
          id === "orbit" ||
          id === "cove" ||
          id === "ribbon" ||
          id === "diagonal" ||
          id === "gallery"
        )
          expect(solo).not.toThrow();
        else if (
          (id === "klassisch" && (part === "cover" || part === "letter")) ||
          (id === "monoLuxe" && (part === "cover" || part === "letter")) ||
          (id === "edel" && (part === "cover" || part === "letter")) ||
          (id === "edelDark" && (part === "cover" || part === "letter")) ||
          (id === "welle" && (part === "cover" || part === "letter")) ||
          (id === "pastell" && (part === "cover" || part === "letter"))
        )
          expect(solo).toThrow(/Schrift «Times»/);
        else expect(solo, `${id}/${part}`).toThrow(/unterstützt.*Modern/);
        expect(dossier, `${id}/${part} in a mixed dossier`).toThrow(/unterstützt.*Modern/);
        for (const other of parts.filter((candidate) => candidate !== part))
          expect(() => assertAppDocxNextSource(source, other)).not.toThrow();
      }
    }
  }
});

test("Brief-specific plain letter flow is fail-closed without the compact profile", () => {
  const { source } = setup();
  source.letter.design.template = "brief";
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.letter;
  chrome.headerMode = "compact";
  chrome.headerDifferentFirstPage = false;
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(model.templateId).toBe("brief");
  expect(model.exportPart).toBe("letter");
  expect(model.letter.blocks.some((block) => block.id === "letter.recipient.minimum-block")).toBe(
    true,
  );
  expect(() => assertAppDocxNextSource(source)).toThrow();
  chrome.headerMode = "contact";
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/kompakten Kopfstreifen/);
  expect(() =>
    buildDossierDocModel(source, {
      exportPart: "letter",
      letterFlowComposition: "brief-source-lines",
    }),
  ).toThrow(/Brief\/Sans/);
});

test.each(["aurora", "horizon", "sunrise", "violetPulse", "studio2", "warm2", "warm3", "verlauf2", "verlauf3", "ledger", "prism", "orbit", "cove", "ribbon", "diagonal", "gallery"] as const)("%s CV opts in only for its classic native rows", (template) => {
  const { source } = setup();
  source.cv.design.template = template;
  source.cv.design.useElements = false;
  source.settings.cvLayout = "classic";
  source.cv.data.sectionLayouts = {};
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.cv;
  chrome.headerMode = "compact";
  chrome.headerDifferentFirstPage = false;
  chrome.footerMode = "compact";
  expect(() => assertAppDocxNextSource(source, "cv")).not.toThrow();
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  source.settings.cvLayout = "sidebar";
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/klassischen Layout/);
});

test("Brief CV's standalone classic rows do not unlock other layouts or the dossier", () => {
  const { source } = setup();
  source.cv.design.template = "brief";
  source.cv.design.sectionTitlePill = false;
  source.cv.design.useElements = false;
  source.settings.cvLayout = "classic";
  source.cv.data.sectionLayouts = {};
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.cv;
  chrome.headerMode = "compact";
  chrome.headerDifferentFirstPage = false;
  chrome.footerMode = "compact";
  const samplePhoto = source.cv.data.person.foto;
  source.cv.data.person.foto = null;
  const model = buildAppDocxNextModel(source, {}, "cv");
  expect(model.templateId).toBe("brief");
  expect(model.exportPart).toBe("cv");
  expect(model.cv.layout.mode).toBe("classic");
  expect(model.cover.blocks).toEqual([]);
  expect(model.letter.blocks).toEqual([]);
  expect(() => assertAppDocxNextSource(source)).toThrow();
  source.cv.data.person.foto = samplePhoto;
  source.settings.cvPhotoPlacement = { ...source.settings.cvPhotoPlacement!, mode: "right" };
  expect(() => buildAppDocxNextModel(source, {}, "cv")).toThrow(/Brief-Fotobreite/);
  const withPhoto = buildAppDocxNextModel(source, { classicAutoPhotoWidth: 30 }, "cv");
  const photo = withPhoto.cv.blocks.find((block) => block.id === "cv.person.photo");
  expect(photo?.kind === "image" && photo.widthMm).toBe(30);
  source.settings.cvPhotoPlacement.mode = "left";
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/Foto rechts oder frei/);
  source.cv.data.person.foto = null;
  chrome.headerMode = "contact";
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/kompakten Kopfstreifen/);
  chrome.headerMode = "compact";
  source.cv.data.sectionLayouts.person = { width: "half" };
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/klassischen Layout/);
  source.cv.data.sectionLayouts.person = { page: 2 };
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/klassischen Layout/);
  source.cv.data.sectionLayouts.person = { positioning: "free" };
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/klassischen Layout/);
});

for (const [template, label] of [
  ["serioes", "Seriös"],
  ["human", "Human"],
  ["klassisch", "Editorial"],
  ["freundlich", "Warm"],
  ["edel", "Edel"],
] as const)
  test(`${label} CV measures its automatic left portrait before composing the contact rail`, () => {
    const { source } = setup();
    source.cv.design.template = template;
    if (template === "edel") {
      source.cv.design.font = "times";
      source.cv.design.colors = { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" };
      source.cv.design.paperColor = null;
      source.cv.design.bgOpacity = 1;
    }
    if (template === "freundlich") {
      source.cv.design.font = "sans";
      source.cv.design.colors = {
        bg: "#fff9ef",
        primary: "#0f766e",
        secondary: "#f59e0b",
        ink: "#0b1f24",
      };
    }
    if (template === "klassisch") {
      source.cv.design.font = "times";
      source.cv.design.colors = { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" };
      source.cv.design.bgOpacity = 1;
    }
    if (template === "human") {
      source.cv.design.colors = {
        bg: "#fdf6f0",
        primary: "#9c5b3c",
        secondary: "#e7d3c4",
        ink: "#3b2a22",
      };
      source.cv.design.bgOpacity = 0.5;
    }
    source.cv.design.personalInfoAligned = true;
    source.cv.design.sectionTitlePill = false;
    source.cv.design.useElements = false;
    source.settings.cvLayout = "classic";
    source.cv.data.sectionLayouts = {};
    source.settings.chrome!.sync = false;
    const chrome = source.settings.chrome!.cv;
    chrome.headerMode = "compact";
    chrome.headerDifferentFirstPage = false;
    chrome.footerMode = "compact";
    source.settings.cvPhotoPlacement = { ...source.settings.cvPhotoPlacement!, mode: "left" };
    expect(source.cv.data.person.foto).toBeTruthy();
    const measuredBody = ["freundlich", "klassisch", "edel"].includes(template);
    const geometry = measuredBody ? {
      classicCvBody: {
        firstTopMm: 20, headerHeightMm: 37, headerAfterMm: 3.2,
        headerContentInsetLeftMm: 0, headerContentInsetRightMm: 0, leftMm: 20, rightMm: 20,
      },
    } : {};
    if (measuredBody) {
      expect(() => buildAppDocxNextModel(source, { classicAutoPhotoWidth: 30 }, "cv"))
        .toThrow(/Classic-CV-Messgeometrie/);
    }
    expect(() => buildAppDocxNextModel(source, geometry, "cv")).toThrow(
      new RegExp(`${label}-Fotobreite`),
    );
    const model = buildAppDocxNextModel(source, { ...geometry, classicAutoPhotoWidth: 30 }, "cv");
    expect(model.cv.blocks).toContainEqual(
      expect.objectContaining({ id: "cv.person.photo", placement: "left", widthMm: 30, gapMm: 7 }),
    );
    const contact = walkBlocks(model.cv.blocks).find((block) => block.id === "cv.person.contact");
    expect(contact?.kind).toBe("table");
    expect(contact?.kind === "table" ? contact.indentMm : 0).toBe(37);
    if (template === "edel") {
      expect(model.cv.artwork.find((paint) => paint.id === "cv.artwork.paper")?.fill.color).toBe(
        "FFFDFA",
      );
      expect(model.cv.headerShapes?.map((shape) => shape.id)).toContain("cv.compact.footer-seal");
      const name = walkBlocks(model.cv.blocks).find((block) => block.id === "cv.person.name");
      expect(name?.kind === "paragraph" ? name.runs[0]?.style.sizePt : 0).toBeGreaterThan(25);
      source.cv.design.paperColor = "#fff7ec";
      const custom = buildAppDocxNextModel(source, { ...geometry, classicAutoPhotoWidth: 30 }, "cv");
      expect(custom.cv.artwork.find((paint) => paint.id === "cv.artwork.paper")?.fill.color).toBe(
        "FFF7EC",
      );
    }
    if (template === "human") {
      expect(model.cv.artwork.find((paint) => paint.id === "cv.artwork.paper")?.fill.color).toBe(
        "FDF6F0",
      );
      const shapes = model.cv.headerShapes ?? [];
      expect(
        shapes
          .filter((shape) => shape.id.includes("quiet-surface"))
          .map((shape) => [shape.repeat, shape.opacity]),
      ).toEqual([
        ["first", 0.8],
        ["continuation", 0.8],
      ]);
      expect(
        shapes.filter((shape) => shape.id.includes(".wash:")).map((shape) => shape.opacity),
      ).toEqual([0.22, 0.09]);
      expect(model.letter.blocks).toEqual([]);
      expect(model.cover.blocks).toEqual([]);
      source.cover.template = source.letter.design.template = template;
    }
    if (template === "freundlich") {
      expect(model.cv.artwork.find((paint) => paint.id === "cv.artwork.paper")?.fill.color).toBe(
        "FFF9EF",
      );
      expect(model.cv.headerShapes?.map((paint) => paint.id)).toEqual([
        "cv.compact.header",
        "cv.compact.footer",
        "cv.artwork.motif.first:0",
      ]);
    }
    if (template === "klassisch") {
      expect(
        model.cv.headerShapes
          ?.filter((shape) => shape.id.includes(".motif."))
          .map((shape) => shape.opacity),
      ).toEqual([0.3, 0.3]);
      expect(
        walkBlocks(model.cv.blocks).every(
          (block) =>
            block.kind !== "paragraph" ||
            block.runs.every((run) => run.style.font === "Times New Roman"),
        ),
      ).toBe(true);
      source.cv.design.font = "serif";
      expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/Schrift «Times»/);
      source.cv.design.font = "times";
    }
    expect(() => assertAppDocxNextSource(source)).toThrow();
    chrome.headerDifferentFirstPage = true;
    expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/kompakten Kopfstreifen/);
    chrome.headerDifferentFirstPage = false;
    source.cv.data.sectionLayouts.person = { positioning: "free" };
    expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/klassischen Layout/);
  });

for (const template of ["brief", "serioes", "human", "klassisch"] as const) {
  test(`the ${template} Dossier requires all three eligible parts and never enables a mixed composition`, () => {
    const { source, measured } = setup();
    source.cover.template = source.letter.design.template = source.cv.design.template = template;
    source.settings.cvLayout = "classic";
    source.cv.data.sectionLayouts = {};
    source.cv.data.person.foto = null;
    source.cv.design.sectionTitlePill = false;
    source.cv.design.useElements = false;
    source.settings.chrome!.sync = false;
    for (const id of ["letter", "cv"] as const) {
      const options = source.settings.chrome![id];
      options.headerMode = "compact";
      options.headerDifferentFirstPage = false;
      options.footerMode = "compact";
    }
    if (template === "human") source.cover.data.showBeilagenOnCover = false;
    if (template === "klassisch") {
      source.letter.design.font =
        source.letter.design.fontOverride =
        source.cv.design.font =
          "times";
      for (const block of source.cover.blocks) block.style.font = "times";
    }
    expect(() => assertAppDocxNextSource(source)).not.toThrow();
    if (template !== "klassisch") {
      const model = buildAppDocxNextModel(source, { cover: measured.cover });
      expect(model.templateId).toBe(template);
      expect(model.exportPart).toBeUndefined();
      for (const id of ["cover", "letter", "cv"] as const)
        expect(model[id].blocks.length).toBeGreaterThan(0);
      expect(
        model.letter.blocks.some((block) => block.id === "letter.recipient.minimum-block"),
      ).toBe(true);
    }
    for (const part of ["cover", "letter", "cv"] as const) {
      const setTemplate = (next: "brief" | "serioes" | "human" | "klassisch" | "modern") => {
        if (part === "cover") source.cover.template = next;
        else source[part].design.template = next;
      };
      for (const wrong of ["modern", template === "brief" ? "serioes" : "brief"] as const) {
        setTemplate(wrong);
        expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
      }
      setTemplate(template);
    }
    source.settings.chrome!.cv.headerDifferentFirstPage = true;
    expect(() => assertAppDocxNextSource(source)).toThrow(/kompakten Kopfstreifen/);
    source.settings.chrome!.cv.headerDifferentFirstPage = false;
    const visible = source.cover.blocks.find(
      (block) => !block.style.hidden && block.kind === "text" && block.id === "beruf",
    );
    if (!visible) throw Error("Missing a visible cover title");
    visible.style.font = "serif";
    expect(() => assertAppDocxNextSource(source)).toThrow(
      template === "brief"
        ? /Titelblatt einheitlich «Cabin» oder «Sans»/
        : template === "klassisch"
          ? /Titelblatt die Schrift «Times»/
          : /Titelblatt die Schrift «Sans»/,
    );
  });
}

test("Seriös letter paints its own compact palette above repeated stationery", () => {
  const { source } = setup();
  source.letter.design.template = "serioes";
  source.letter.design.colors = {
    bg: "#ffffff",
    ink: "#1f2937",
    primary: "#1e3a5f",
    accent: "#94a3b8",
  };
  source.letter.design.font = "sans";
  source.letter.design.fontOverride = "sans";
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.letter;
  chrome.headerMode = "compact";
  chrome.headerHeightMm = null;
  chrome.headerDifferentFirstPage = false;
  chrome.footerMode = "compact";
  chrome.headerBackgroundColor = "#31596b";
  chrome.footerBackgroundColor = null;
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(model.templateId).toBe("serioes");
  expect(model.exportPart).toBe("letter");
  expect(model.cover.blocks).toEqual([]);
  expect(model.cv.blocks).toEqual([]);
  const shapes = model.letter.headerShapes ?? [];
  expect(shapes.find((shape) => shape.id === "letter.compact.header")?.fill?.color).toBe("31596B");
  expect(shapes.find((shape) => shape.id === "letter.compact.footer")?.fill?.color).toBe("94A3B8");
  expect(shapes.slice(0, 3).map((shape) => shape.yMm)).toEqual([0, 22, 294]);
  expect(shapes.slice(-2).map((shape) => shape.id)).toEqual([
    "letter.compact.header",
    "letter.compact.footer",
  ]);
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  chrome.headerDifferentFirstPage = true;
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Seriös.*kompakten Kopfstreifen/);
  chrome.headerDifferentFirstPage = false;
  source.letter.data.richTextHtml = "<strong>Fett</strong>";
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/formatierten Brieftext/);
});

test("Human letter requires explicit Sans, paints its own palette and does not unlock the CV or dossier", () => {
  const { source } = setup();
  source.letter.design.template = "human";
  source.letter.design.font = "sans";
  source.letter.design.fontOverride = "sans";
  source.letter.design.bgOpacity = 0.5;
  source.letter.design.colors = {
    bg: "#fdf6f0",
    primary: "#9c5b3c",
    secondary: "#e7d3c4",
    ink: "#3b2a22",
  };
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.letter;
  Object.assign(chrome, {
    headerMode: "compact",
    headerDifferentFirstPage: false,
    headerHeightMm: null,
    headerBackgroundColor: null,
    footerMode: "compact",
    footerBackgroundColor: null,
  });
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(model.templateId).toBe("human");
  expect(model.letter.pagePaintComposition).toBe("single-asset");
  expect(
    model.letter.artwork.find((paint) => paint.id === "letter.artwork.paper")?.fill.color,
  ).toBe("FDF6F0");
  const shapes = model.letter.headerShapes ?? [];
  expect(shapes.find((shape) => shape.id === "letter.compact.header")).toMatchObject({
    heightMm: 4,
    fill: { color: "9C5B3C", endColor: "AA7154", startPct: 70 },
  });
  expect(
    shapes.filter((shape) => shape.id.includes(".wash:")).map((shape) => shape.opacity),
  ).toEqual([0.22, 0.09]);
  expect(
    shapes.filter((shape) => shape.id.includes(".motif.")).map((shape) => shape.opacity),
  ).toEqual([0.175, 0.04, 0.175, 0.04]);
  expect(model.cover.blocks).toEqual([]);
  expect(model.cv.blocks).toEqual([]);
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  source.cv.design.template = "human";
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/CV-Word-Download/);
  source.letter.design.fontOverride = undefined;
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Schrift «Sans»/);
  source.letter.design.fontOverride = "sans";
  chrome.headerDifferentFirstPage = true;
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Human.*kompakten Kopfstreifen/);
  chrome.headerDifferentFirstPage = false;
  chrome.headerBackgroundColor = "#31596b";
  expect(
    buildAppDocxNextModel(source, {}, "letter").letter.headerShapes?.some((shape) =>
      shape.id.includes(".wash:"),
    ),
  ).toBe(false);
});

test("Editorial cover requires the independently reviewed Times profile", () => {
  const { source } = setup();
  source.cover.template = "klassisch";
  for (const block of source.cover.blocks) block.style.font = "serif";
  expect(() => assertAppDocxNextSource(source, "cover")).toThrow(/Schrift «Times»/);
  for (const block of source.cover.blocks) block.style.font = "times";
  expect(() => assertAppDocxNextSource(source, "cover")).not.toThrow();
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  source.letter.design.template = source.cv.design.template = "klassisch";
  // The same template may be used separately with its independently selected font.
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Schrift «Times»/);
  expect(() => assertAppDocxNextSource(source, "cv")).toThrow(/CV-Word-Download/);
  expect(() => assertAppDocxNextSource(source)).toThrow();
});

test("Editorial and Edel Dark letters independently require explicit Times", () => {
  const { source } = setup();
  source.letter.design.template = "klassisch";
  source.letter.design.colors = { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" };
  source.letter.design.font = "times";
  source.letter.design.fontOverride = "times";
  source.letter.design.bgOpacity = 0.5;
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.letter;
  Object.assign(chrome, {
    headerMode: "compact",
    headerDifferentFirstPage: false,
    headerHeightMm: null,
    headerBackgroundColor: null,
    footerMode: "compact",
    footerBackgroundColor: null,
  });
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(model.exportPart).toBe("letter");
  expect(model.letter.pagePaintComposition).toBe("single-asset");
  const shapes = model.letter.headerShapes ?? [];
  expect(shapes.find((shape) => shape.id === "letter.compact.header")?.fill?.color).toBe("8A6A3B");
  expect(shapes.find((shape) => shape.id === "letter.compact.footer")?.fill?.color).toBe("8A6A3B");
  expect(
    shapes.filter((shape) => shape.id.includes(".motif.")).map((shape) => shape.opacity),
  ).toEqual([0.15, 0.15]);
  expect(
    walkBlocks(model.letter.blocks).every(
      (block) =>
        block.kind !== "paragraph" ||
        block.runs.every((run) => run.style.font === "Times New Roman"),
    ),
  ).toBe(true);
  source.letter.design.fontOverride = undefined;
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Schrift «Times»/);
  source.letter.design.template = "edelDark";
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Schrift «Times»/);
  source.letter.design.fontOverride = "times";
  expect(() => assertAppDocxNextSource(source, "letter")).not.toThrow();
});

test("Warm letter keeps the native sender in the first header only and preserves the continuation top", () => {
  const { source } = setup();
  source.letter.design.template = "freundlich";
  source.letter.design.font = source.letter.design.fontOverride = "sans";
  source.letter.design.colors = {
    bg: "#fff9ef",
    primary: "#0f766e",
    secondary: "#f59e0b",
    ink: "#0b1f24",
  };
  source.settings.flowPageTops = { letter: { firstMm: 58, continuationMm: 24 } };
  source.settings.chrome!.sync = false;
  const chrome = source.settings.chrome!.letter;
  Object.assign(chrome, {
    headerMode: "compact",
    headerDifferentFirstPage: false,
    headerHeightMm: null,
    footerMode: "compact",
    footerHeightMm: null,
  });
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(model.exportPart).toBe("letter");
  expect(model.letter.page.margins.top).toBe(24);
  expect(model.letter.layout.pagination?.firstPageLeadMm).toBe(33);
  expect(model.letter.firstPageChromePaintOwner).toBeUndefined();
  expect(model.letter.headerFrames?.map((frame) => [frame.repeat, frame.widthMm])).toEqual([
    ["first", 82],
  ]);
  expect(model.letter.headerFrames?.[0].paragraphs.some((p) => p.id === "letter.sender.name")).toBe(
    true,
  );
  expect(model.letter.blocks.some((b) => b.id.startsWith("letter.sender."))).toBe(false);
  expect(
    model.letter.headerShapes?.some(
      (shape) => shape.id === "letter.compact.header" && shape.repeat === "continuation",
    ),
  ).toBe(true);
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  source.letter.design.senderAlign = "right";
  expect(() => assertAppDocxNextSource(source, "letter")).toThrow(/Brief-Einstellungen/);
});

test("Mono Luxe cover accepts explicit Times without unlocking Times on Edge or a mixed dossier", () => {
  const { source } = setup();
  source.cover.template = "monoLuxe" as typeof source.cover.template;
  for (const block of source.cover.blocks) block.style.font = "times";
  expect(() => assertAppDocxNextSource(source, "cover")).not.toThrow();
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
  source.cover.template = "edge" as typeof source.cover.template;
  expect(() => assertAppDocxNextSource(source, "cover")).toThrow(/Sans/);
});

test("Light Edel owns its native paper and each compact diamond independently", () => {
  const { source } = setup();
  source.letter.design.template = "edel";
  source.letter.design.font = source.letter.design.fontOverride = "times";
  source.letter.design.colors = { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" };
  source.letter.design.paperColor = null;
  source.settings.chrome!.sync = false;
  Object.assign(source.settings.chrome!.letter, {
    headerMode: "compact",
    headerDifferentFirstPage: false,
    headerHeightMm: 4,
    headerBackgroundColor: null,
    footerMode: "compact",
    footerHeightMm: 4,
    footerBackgroundColor: null,
  });
  const model = buildAppDocxNextModel(source, {}, "letter");
  expect(
    model.letter.artwork.find((shape) => shape.id === "letter.artwork.paper")?.fill.color,
  ).toBe("FFFDFA");
  expect(
    model.letter.headerShapes
      ?.filter((shape) => shape.id.endsWith("-seal"))
      .map((shape) => shape.id),
  ).toEqual(["letter.compact.header-seal", "letter.compact.footer-seal"]);
  expect(() => assertAppDocxNextSource(source)).toThrow(/gemischte/);
});

test.each(["left", "right", "frei"] as const)(
  "Modern Classic keeps contact text out of the measured %s portrait rail",
  (mode) => {
    const { source, measured } = setup();
    source.settings.cvLayout = "classic";
    source.settings.cvPhotoPlacement = { mode, xMm: 150, yMm: 20, widthMm: 34, frameColor: null };
    source.cv.design.useElements = false;
    source.cv.design.sectionTitlePill = false;
    source.cv.data.sectionLayouts = {};
    measured.interior.sourceKey = JSON.stringify(source);
    measured.interior.cvMasonryColumns = [];
    const model = buildAppDocxNextModel(
      source,
      { ...measured, ...(mode !== "frei" ? { classicAutoPhotoWidth: 27 } : {}) },
      "cv",
    );
    const photo = walkBlocks(model.cv.blocks).find((block) => block.id === "cv.person.photo");
    const grid = walkBlocks(model.cv.blocks).find((block) => block.id === "cv.person.contact");
    expect(photo?.kind).toBe("image");
    expect(grid?.kind).toBe("table");
    if (photo?.kind !== "image" || grid?.kind !== "table") throw Error("Missing Classic header");
    if (mode === "frei") {
      expect(photo.widthMm).toBe(34);
      expect(grid.indentMm).toBeUndefined();
    } else {
      expect(photo.widthMm).toBe(27);
      if (mode === "left") {
        expect(grid.indentMm).toBeGreaterThanOrEqual(34);
      } else {
        expect(grid.indentMm).toBeUndefined();
        const { widthMm, margins } = model.cv.page;
        expect(grid.widthMm!).toBeLessThanOrEqual(widthMm - margins.left - margins.right - 34);
      }
    }
  },
);

test("Measured Modern Classic reduces vertical portrait clearance without shrinking the contact rail", () => {
  const { source, measured } = setup();
  source.settings.cvLayout = "classic";
  source.settings.cvPhotoPlacement = { mode: "left", xMm: 150, yMm: 20, widthMm: 34, frameColor: null };
  source.cv.design.useElements = false;
  source.cv.design.sectionTitlePill = false;
  source.cv.data.sectionLayouts = {};
  const interior = {
    ...measured.interior,
    sourceKey: JSON.stringify(source),
    cvMasonryColumns: [] as [string[], string[]][],
    plainCvRules: {},
  };
  const model = buildAppDocxNextModel(source, {
    ...measured,
    interior,
    classicAutoPhotoWidth: 27,
    classicCvBody: {
      firstTopMm: 20, headerHeightMm: 38, leftMm: 20, rightMm: 20,
      headerContentInsetLeftMm: 0, headerContentInsetRightMm: 0,
    },
  }, "cv");
  expect(model.cv.page.margins).toMatchObject({ left: 20, right: 20 });
  const blocks = walkBlocks(model.cv.blocks);
  expect(blocks.find((b) => b.id === "cv.person.photo")).toMatchObject({
    kind: "image", widthMm: 27, gapMm: 7, verticalWrapGapMm: 1,
  });
  expect(blocks.find((b) => b.id === "cv.person.contact")).toMatchObject({ indentMm: 34 });
});

test("Sonne letter band ends before flowing text on the first and continuation pages", () => {
  const { source } = setup();
  source.letter.design.template = "sonne";
  source.letter.design.font = source.letter.design.fontOverride = "sans";
  source.letter.design.colors = { primary: "#fbbf24", accent: "#765711" };
  source.settings.chrome!.sync = false;
  Object.assign(source.settings.chrome!.letter, {
    headerMode: "compact", headerDifferentFirstPage: false, headerHeightMm: 4,
    footerMode: "compact", footerHeightMm: 4,
  });
  source.settings.flowPageTops = { letter: { firstMm: 16, continuationMm: 12 } };
  const { letter } = buildAppDocxNextModel(source, {}, "letter");
  for (const [repeat, heightMm] of [["first", 16], ["continuation", 12]] as const)
    expect(letter.headerShapes?.find((shape) => shape.id === `letter.artwork.motif.${repeat}:0.base`))
      .toMatchObject({ repeat, heightMm, fill: { color: "FBBF24" } });
});

test("compact source Letter compensates native baseline and wrapping without changing fields", () => {
  const { source } = setup();
  source.letter.design.template = "brief";
  source.letter.design.font = source.letter.design.fontOverride = "sans";
  source.settings.chrome!.sync = false;
  Object.assign(source.settings.chrome!.letter, {
    headerMode: "compact",
    headerDifferentFirstPage: false,
    headerHeightMm: 4,
    footerMode: "compact",
  });
  source.settings.flowPageTops = { letter: { firstMm: 16, continuationMm: 16 } };
  const base = {
    exportPart: "letter",
    coverComposition: "authored-frames",
    compactChromeComposition: "source-bands",
    letterFlowComposition: "brief-source-lines",
  } as const;
  const ordinary = buildDossierDocModel(source, base).letter;
  const revised = buildAppDocxNextModel(source, {}, "letter").letter;
  expect(revised.page.margins.top).toBeCloseTo(ordinary.page.margins.top - 0.6);
  const content = (model: typeof revised) =>
    walkBlocks(model.blocks).flatMap((b) =>
      b.kind === "paragraph" ? b.runs.map((r) => [r.fieldId, r.text]) : [],
    );
  expect(content(revised)).toEqual(content(ordinary));
  expect(walkBlocks(revised.blocks).find((b) => b.id === "letter.salutation")).toMatchObject({
    afterMm: 4.5,
  });
  expect(walkBlocks(revised.blocks).find((b) => b.id.startsWith("letter.body.paragraph:")))
    .toMatchObject({ runs: [{ style: { trackingPt: 0.05 } }] });
});

test("compact Classic row boundaries keep native date and language table fields", () => {
  const { source, measured } = setup();
  source.settings.cvLayout = "classic";
  source.cv.design.useElements = false;
  source.cv.design.sectionTitlePill = false;
  source.cv.data.sectionLayouts = {};
  source.cv.data.person.foto = null;
  const interior = { ...measured.interior, sourceKey: JSON.stringify(source), cvMasonryColumns: [] };
  const result = buildAppDocxNextModel(source, { ...measured, interior }, "cv");
  const tables = walkBlocks(result.cv.blocks).filter((b) => b.kind === "table");
  const regularRows = tables.filter((b) => /\.(dateRail|languageRow)$/.test(b.id));
  expect(regularRows.length).toBeGreaterThan(0);
  expect(regularRows.every((b) => b.compactReadingBoundaries === "one-twip")).toBe(true);
  expect(tables.find((b) => b.id === "cv.person.contact")?.compactReadingBoundaries).toBeUndefined();

  const half = { width: "half", packing: "masonry", positioning: "flow", page: 1 } as const;
  source.cv.data.sectionLayouts = { schule: half, erfahrung: half };
  const columns: [string[], string[]][] = [[["cv.section.schule"], ["cv.section.erfahrung"]]];
  const masonry = buildAppDocxNextModel(source, {
    ...measured,
    interior: { ...interior, sourceKey: JSON.stringify(source), cvMasonryColumns: columns },
  }, "cv");
  expect(walkBlocks(masonry.cv.blocks).filter((b) => b.kind === "table").some((b) => b.compactReadingBoundaries)).toBe(false);
});

for (const template of ["blockig", "sonne"] as const)
  test(`${template} Classic CV applies matching measured typography without replacing field styles`, () => {
    const { source, measured } = setup();
    source.cv.design.template = template;
    source.settings.cvLayout = "classic";
    source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
    source.cv.design.useElements = false;
    source.cv.design.sectionTitlePill = false;
    source.cv.data.sectionLayouts = {};
    const portrait = source.cv.data.person.foto;
    source.cv.data.person.foto = null;
    source.cv.data.hidden.schule = false;
    source.cv.data.labels.schule = "Schulbildung";
    const field = "cv.section.schule.heading";
    const build = (text: string, id = field, measuredFlow = true) => {
      const interior = {
        ...measured.interior, sourceKey: JSON.stringify(source), headers: {}, ...(measuredFlow ? { plainCvRules: {} } : {}),
        textRoles: {
          [field]: {
            text, style: { font: "Arial", color: "203040", bold: true, sizePt: 12.5 },
            lineHeightPt: 15, relativeLeading: 1.09,
          },
        },
      };
      return walkBlocks(buildAppDocxNextModel(source, {
        ...measured, interior, classicAutoPhotoWidth: 32,
        classicCvBody: {
          firstTopMm: 12, headerHeightMm: 36, headerAfterMm: 3.2,
          headerContentInsetLeftMm: 0, headerContentInsetRightMm: 0, leftMm: 20, rightMm: 20,
        },
      }, "cv").cv.blocks).find((b) => b.id === id);
    };
    expect(build("Schulbildung")).toMatchObject({
      lineHeight: 1.09, runs: [{ style: { font: "Arial", color: "203040", sizePt: 12.5 } }],
    });
    expect(build("Andere Rubrik")).not.toMatchObject({ lineHeight: 1.09 });
    source.settings.fieldStyles = { ...source.settings.fieldStyles, [field]: { sizePt: 13 } };
    expect(build("Schulbildung")).toMatchObject({ runs: [{ style: { sizePt: 13 } }] });
    source.cv.data.person.foto = portrait;
    source.settings.cvPhotoPlacement = { ...source.settings.cvPhotoPlacement, mode: "left" };
    expect(build("Schulbildung", "cv.person.photo")).toMatchObject({ gapMm: 7, verticalWrapGapMm: 3.2 });
    expect(build("Schulbildung", "cv.person.photo", false)).not.toHaveProperty("verticalWrapGapMm");
  });

test("reviewed Editorial Classic CV uses calibrated native entry leading without changing heading rhythm", () => {
  const { source, measured } = setup();
  source.settings.cvLayout = "classic";
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  source.cv.design.template = "klassisch";
  source.cv.design.font = "times";
  source.cv.design.useElements = false;
  source.cv.design.sectionTitlePill = false;
  source.cv.data.sectionLayouts = {};
  source.cv.data.person.foto = null;
  const model = buildAppDocxNextModel(source, {
    ...measured,
    classicCvBody: {
      firstTopMm: 20, headerHeightMm: 37, headerAfterMm: 3.2,
      headerContentInsetLeftMm: 0, headerContentInsetRightMm: 0, leftMm: 20, rightMm: 20,
    },
    interior: { ...measured.interior, headers: {}, sourceKey: JSON.stringify(source) },
  }, "cv");
  const entries = walkBlocks(model.cv.blocks);
  expect(entries.find((b) => b.kind === "paragraph" && b.id.startsWith("cv.entry.schule")))
    .toMatchObject({ lineHeight: 0.95 });
  expect(entries.find((b) => b.kind === "paragraph" && b.id === "cv.section.schule.heading"))
    .toMatchObject({ lineHeight: 1 });
  expect(entries.find((b) => b.kind === "table" && b.id.endsWith(".dateRail")))
    .toMatchObject({ compactReadingBoundaries: "one-twip" });
});

test("a serif Classic role packet cannot replace chrome, letter or unmatched typography", () => {
  const { source, measured } = setup();
  source.cv.design.template = "klassisch";
  source.cv.design.font = "times";
  source.settings.cvLayout = "classic";
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  source.cv.design.useElements = false;
  source.cv.design.sectionTitlePill = false;
  source.cv.data.sectionLayouts = {};
  source.cv.data.person.foto = null;
  source.cv.data.hidden.schule = false;
  source.cv.data.labels.schule = "Schulbildung";
  const field = "cv.section.schule.heading";
  const role = {
    text: "Schulbildung",
    style: { font: "Times New Roman", color: "203040", bold: true, sizePt: 12.5 },
    lineHeightPt: 15,
    relativeLeading: 1.09,
  };
  const clean = {
    version: 1 as const,
    profile: "brief-times-v1;test",
    sourceKey: JSON.stringify(source),
    headers: {},
    plainCvRules: {},
    textRoles: { [field]: role },
  };
  const build = (interior: typeof clean) => buildAppDocxNextModel(source, {
    ...measured, interior, classicCvBody: {
      firstTopMm: 12, headerHeightMm: 36, headerAfterMm: 3.2,
      headerContentInsetLeftMm: 0, headerContentInsetRightMm: 0, leftMm: 20, rightMm: 20,
    },
  }, "cv");
  expect(walkBlocks(build(clean).cv.blocks).find((b) => b.id === field))
    .toMatchObject({ lineHeight: 1.09, runs: [{ style: role.style }] });
  expect(() => build({ ...clean, headers: measured.interior.headers }))
    .toThrow(/Innenlayout-Messwerte/);
  expect(() => build({ ...clean, textRoles: { "letter.body": role } }))
    .toThrow(/Innenlayout-Messwerte/);
  expect(() => build({ ...clean, textRoles: { [field]: {
    ...role, style: { ...role.style, font: "Arial" },
  } } })).toThrow(/Innenlayout-Messwerte/);
});
