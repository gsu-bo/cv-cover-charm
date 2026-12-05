import { describe, expect, test } from "bun:test";
import { buildFullCoverFamilyQaModel } from "../../src/lib/cover-family-docx-next-export";
import { buildAppDocxNextModel } from "../../src/lib/dossier-docx-next-export";
import { walkBlocks, type Paragraph } from "../../src/lib/docx-next/model";
import { renderDossierDocx } from "../../src/lib/docx-next/renderer";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { paintPng } from "../../src/lib/docx-next/artwork";
import { graphicCandidateFixture } from "../fixtures/docx-next/graphic-candidate";
import { DEFAULT_DOSSIER_CHROME_STATE } from "../../src/lib/dossier-chrome";

describe("full saved-family native DOCX QA model", () => {
  for (const family of ["verlauf", "neon", "freundlich"] as const) {
    test(family + " preserves all three documents with one editable native cover avatar", () => {
      const snapshot = graphicCandidateFixture(family);
      const before = structuredClone(snapshot);
      const model = buildFullCoverFamilyQaModel(snapshot);
      expect(model.templateId).toBe(family);
      expect(model.issues).toEqual([]);
      expect(
        model.cover.blocks.find((block) => block.id === "cover.photo.initials.frame"),
      ).toMatchObject({
        kind: "paragraph-frame",
        wrapMode: "none",
      });
      expect(
        walkBlocks(model.cover.blocks).filter((block) => block.id === "cover.photo.initials.frame"),
      ).toHaveLength(1);
      const textFrame = model.cover.blocks.find(
        (block) => block.id === "cover.photo.initials.frame",
      );
      if (textFrame?.kind !== "paragraph-frame") throw Error("Missing frame");
      expect(textFrame.surface).toBeUndefined();
      expect(model.letter.blocks.length).toBeGreaterThan(0);
      expect(model.cv.blocks.length).toBeGreaterThan(0);
      expect(snapshot).toEqual(before);
    });
    test(family + " serializes centered editable initials in real Word page frame", async () => {
      const model = buildFullCoverFamilyQaModel(graphicCandidateFixture(family));
      const blob = await renderDossierDocx(model, {
        allowUnacceptedModelIssues: true,
        rasterizeDecoration: async () => ({
          bytes: paintPng({ color: "AABBCC" }),
          widthPx: 2,
          heightPx: 2,
          extension: "png",
          contentType: "image/png",
        }),
      });
      const data = readZipEntries(new Uint8Array(await blob.arrayBuffer()));
      const word = new TextDecoder().decode(
        data.find((part) => part.name === "word/document.xml")!.bytes,
      );
      expect(word).toContain('<w:framePr w:w="');
      expect(word).toContain('w:wrap="none" w:vAnchor="page" w:hAnchor="page"');
      expect(word).toContain("cover.photo.initials");
      expect(word).toContain('<w:t xml:space="preserve">LM</w:t>');
      expect(word).not.toContain('id="cover.photo.native-avatar-');
    });
    test(family + " retains uploaded photo without initials", () => {
      const snapshot = graphicCandidateFixture(family);
      snapshot.cover.data.foto = "synthetic-photo-data";
      const model = buildFullCoverFamilyQaModel(snapshot);
      expect(
        walkBlocks(model.cover.blocks).some((block) => block.id === "cover.photo.initials.frame"),
      ).toBe(false);
      const picture = walkBlocks(model.cover.blocks).find((block) => block.id === "cover.photo");
      const photo = snapshot.cover.blocks.find((block) => block.id === "foto")!;
      expect(picture).toMatchObject({
        kind: "image",
        placement: "free",
        coordinateOrigin: "page",
        wrapMode: "none",
        xMm: photo.style.x,
        yMm: photo.style.y,
        widthMm: photo.style.w,
        frame: {
          radiusMm: photo.style.radius,
          zoom: photo.style.imgZoom ?? 1,
          xPct: photo.style.imgX ?? 50,
          yPct: photo.style.imgY ?? 50,
        },
      });
      expect(
        walkBlocks(model.cover.blocks).some((block) => block.id === "cover.photo.source-slot"),
      ).toBe(false);
      expect(
        walkBlocks(model.cover.blocks).filter((block) => block.id === "cover.photo"),
      ).toHaveLength(1);
    });
  }

  for (const family of ["verlauf", "neon", "freundlich"] as const) {
    test(
      family + " exports the real three-part Word picture ABOVE the page background without reflow",
      async () => {
        const input = graphicCandidateFixture(family);
        const block = input.cover.blocks.find((item) => item.id === "foto")!;
        input.cover.data.foto = "synthetic-photo-data";
        block.style.imgZoom = 2;
        block.style.imgX = 25;
        block.style.imgY = 70;
        const model = buildFullCoverFamilyQaModel(input);
        const blob = await renderDossierDocx(model, {
          allowUnacceptedModelIssues: true,
          normalizeImage: async () => ({
            bytes: paintPng({ color: "AABBCC" }),
            widthPx: 2,
            heightPx: 1,
            extension: "png",
            contentType: "image/png",
          }),
          rasterizeDecoration: async () => ({
            bytes: paintPng({ color: "FFFFFF" }),
            widthPx: 1,
            heightPx: 1,
            extension: "png",
            contentType: "image/png",
          }),
        });
        const parts = readZipEntries(new Uint8Array(await blob.arrayBuffer()));
        const xml = new TextDecoder().decode(
          parts.find((entry) => entry.name === "word/document.xml")!.bytes,
        );
        const marker = xml.indexOf('name="cover.photo"');
        expect(marker).toBeGreaterThan(0);
        const start = xml.lastIndexOf("<wp:anchor", marker);
        const end = xml.indexOf("</wp:anchor>", marker);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(end).toBeGreaterThan(marker);
        const drawing = xml.slice(start, end + "</wp:anchor>".length);
        const emu = (mm: number) => Math.round(mm * 36000);
        expect(drawing).toContain('behindDoc="0"');
        expect(drawing).toContain('allowOverlap="1"');
        expect(drawing).toContain("<wp:wrapNone/>");
        expect(drawing).toContain(
          '<wp:positionH relativeFrom="page"><wp:posOffset>' +
            emu(block.style.x) +
            "</wp:posOffset>",
        );
        expect(drawing).toContain(
          '<wp:positionV relativeFrom="page"><wp:posOffset>' +
            emu(block.style.y) +
            "</wp:posOffset>",
        );
        expect(drawing).toContain('prst="ellipse"');
        expect(drawing).toMatch(/<a:srcRect l="[0-9]+" t="[0-9]+" r="[0-9]+" b="[0-9]+"/);
        expect(drawing).not.toContain('<a:srcRect l="0" t="0" r="0" b="0"/>');
        expect(parts.some((entry) => entry.name === "word/styles.xml")).toBe(true);
        expect(xml).toContain("letter.");
        expect(xml).toContain("cv.");
      },
    );
  }
  test("an authored photo with a relative anchor is never guessed", () => {
    const snapshot = graphicCandidateFixture("neon");
    snapshot.cover.data.foto = "synthetic-photo-data";
    snapshot.cover.blocks.find((block) => block.id === "foto")!.style.follows = "name";
    expect(() => buildFullCoverFamilyQaModel(snapshot)).toThrow(
      "requires safe absolute page coordinates",
    );
  });
  test("out-of-page authored photo is refused, not silently clamped", () => {
    const snapshot = graphicCandidateFixture("freundlich");
    snapshot.cover.data.foto = "synthetic-photo-data";
    snapshot.cover.blocks.find((block) => block.id === "foto")!.style.x = 180;
    expect(() => buildFullCoverFamilyQaModel(snapshot)).toThrow(
      "requires safe absolute page coordinates",
    );
  });
  test("rejects unsupported family or mismatched dossier templates", () => {
    expect(() => buildFullCoverFamilyQaModel(graphicCandidateFixture("klassisch"))).toThrow(
      "dieselbe geprüfte Vorlage",
    );
    const snapshot = graphicCandidateFixture("verlauf");
    snapshot.letter.design.template = "neon";
    expect(() => buildFullCoverFamilyQaModel(snapshot)).toThrow("dieselbe geprüfte Vorlage");
  });
});

test("graphic gallery compacts only eligible CVs and keeps both other documents and authored text", () => {
  const options = { cvProfile: "compact-gallery" } as const;
  for (const family of ["neon", "verlauf"] as const) {
    const source = graphicCandidateFixture(family);
    const before = structuredClone(source);
    const baseline = buildFullCoverFamilyQaModel(source);
    const compact = buildFullCoverFamilyQaModel(source, options);
    const cvText = (part: typeof compact.cv) =>
      walkBlocks(part.blocks)
        .flatMap((block) =>
          block.kind === "paragraph" && block.id !== "cv.section.person.heading"
            ? block.runs.map(({ fieldId, text }) => [fieldId, text])
            : [],
        )
        .map((entry) => JSON.stringify(entry))
        .sort();
    expect(cvText(compact.cv)).toEqual(cvText(baseline.cv));
    expect(compact.cover).toEqual(baseline.cover);
    expect(compact.letter).toEqual(baseline.letter);
    expect(compact.cv).not.toEqual(baseline.cv);
    expect(source).toEqual(before);

    source.cv.data.labels.kontakt = "Individuelle Überschrift";
    expect(() => buildFullCoverFamilyQaModel(source, options)).toThrow("Standardrubriken");
    delete source.cv.data.labels.kontakt;
    source.cv.data.sectionLayouts = { schule: { page: 2 } };
    expect(() => buildFullCoverFamilyQaModel(source, options)).toThrow("Standardrubriken");
  }
  const unsupported = graphicCandidateFixture("freundlich");
  unsupported.cv.design.useElements = true;
  expect(() => buildFullCoverFamilyQaModel(unsupported, options)).toThrow("Standardrubriken");
});

test("graphic gallery reserves the left portrait rail only in the compact contact table", () => {
  const snapshot = graphicCandidateFixture("neon");
  const contact = (options: Parameters<typeof buildFullCoverFamilyQaModel>[1]) => {
    const cv = buildFullCoverFamilyQaModel(snapshot, options).cv;
    const table = walkBlocks(cv.blocks).find((block) => block.id === "cv.person.contact");
    if (table?.kind !== "table") throw Error("Missing contact table");
    return table;
  };
  const compact = { cvProfile: "compact-gallery" } as const;
  const withoutPhoto = contact(compact);
  expect(withoutPhoto.indentMm).toBeUndefined();

  snapshot.cv.data.person.foto = "synthetic-photo-data";
  snapshot.settings.cvPhotoPlacement = {
    mode: "left",
    xMm: 22,
    yMm: 21,
    widthMm: 34,
    frameColor: null,
  };
  const withPhoto = contact(compact);
  expect(withPhoto.indentMm).toBeGreaterThanOrEqual(37);
  expect(withPhoto.rows).toEqual(withoutPhoto.rows);
  expect(
    walkBlocks(buildFullCoverFamilyQaModel(snapshot).cv.blocks).some(
      (block) => block.kind === "table" && block.id === "cv.person.contact" && !!block.indentMm,
    ),
  ).toBe(false);

  snapshot.settings.cvPhotoPlacement.mode = "right";
  expect(contact(compact).indentMm).toBeUndefined();
});

test("Warm gallery keeps source contact groups and gold band, shortening only CV entry rhythm", async () => {
  const snapshot = graphicCandidateFixture("freundlich");
  snapshot.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  snapshot.settings.chrome.shared.headerMode = "contact";
  snapshot.settings.chrome.shared.headerTextLayout = "stacked";
  snapshot.settings.chrome.shared.headerHeightMm = 32;
  const before = structuredClone(snapshot);
  const regular = buildFullCoverFamilyQaModel(snapshot);
  const gallery = buildFullCoverFamilyQaModel(snapshot, { cvProfile: "compact-gallery" });
  expect(gallery.cover).toEqual(regular.cover);
  expect(gallery.letter).toEqual(regular.letter);
  expect(gallery.cv.artwork.find((art) => art.id === "cv.artwork.band.first")?.heightMm).toBe(32);
  const sun = gallery.cv.headerShapes?.filter((shape) => shape.id.startsWith("cv.artwork.motif.first"));
  expect(sun).toHaveLength(2);
  expect(sun?.[1]).toMatchObject({ fill: { color: "F59E0B" }, opacity: 0.9, repeat: "first" });
  const fields = (part: typeof gallery.cv) =>
    (part.firstHeader ?? part.header).flatMap((paragraph) =>
      paragraph.runs.flatMap((run) => (run.fieldId ? [run.text] : [])),
    );
  expect(fields(gallery.cv)).toEqual(fields(regular.cv));
  expect(gallery.cv.firstHeader ?? gallery.cv.header).toHaveLength(3);
  expect(gallery.cv.page.headerDistanceMm).toBeLessThan(regular.cv.page.headerDistanceMm);
  snapshot.settings.chrome.shared.headerContentOffsetYMm = 2;
  const shifted = buildFullCoverFamilyQaModel(snapshot, { cvProfile: "compact-gallery" });
  expect(shifted.cv.page.headerDistanceMm).toBeCloseTo(gallery.cv.page.headerDistanceMm + 2);
  snapshot.settings.chrome.shared.headerContentOffsetYMm =
    before.settings.chrome!.shared.headerContentOffsetYMm;
  const headerTags = async (model: typeof gallery) => {
    const blob = await renderDossierDocx(model, {
      allowUnacceptedModelIssues: true,
      rasterizeDecoration: async () => ({
        bytes: paintPng({ color: "AABBCC" }),
        widthPx: 2,
        heightPx: 2,
        extension: "png",
        contentType: "image/png",
      }),
    });
    const paths = readZipEntries(new Uint8Array(await blob.arrayBuffer()));
    const header = new TextDecoder().decode(
      paths.find((entry) => entry.name === "word/cv-header-first.xml")!.bytes,
    );
    return [...header.matchAll(/<w:tag w:val="([^"]+)"/g)].map((found) => found[1]);
  };
  const expectedTags = await headerTags(regular);
  expect(expectedTags).toHaveLength(5);
  expect(await headerTags(gallery)).toEqual(expectedTags);
  const visit = (part: typeof gallery.cv) =>
    walkBlocks(part.blocks).find(
      (block) =>
        block.kind === "paragraph" &&
        block.id.endsWith(".title") &&
        block.id.startsWith("cv.entry."),
    );
  expect(visit(regular.cv)).toMatchObject({ lineHeight: 1.2 });
  expect(visit(gallery.cv)).toMatchObject({ lineHeight: 0.88 });
  expect(
    walkBlocks(gallery.cv.blocks).find((block) => block.id === "cv.section.schule.heading"),
  ).toMatchObject({ lineHeight: 1 });
  const editableRows = walkBlocks(gallery.cv.blocks).filter(
    (block): block is Paragraph => block.kind === "paragraph" && block.id.startsWith("cv.entry."),
  );
  expect(editableRows.length).toBeGreaterThan(0);
  expect(editableRows.every((row) => row.lineHeight === 0.88)).toBe(true);
  const originalEntry = visit(regular.cv);
  const compactEntry = visit(gallery.cv);
  if (originalEntry?.kind !== "paragraph" || compactEntry?.kind !== "paragraph")
    throw Error("Expected the same editable entry paragraph in both models.");
  expect(compactEntry.runs).toEqual(originalEntry.runs);
  expect(snapshot).toEqual(before);

  snapshot.cv.design.chromeContent = { headerTitleEnabled: true, headerTitle: "Eigener Kopf" };
  const authored = buildFullCoverFamilyQaModel(snapshot, { cvProfile: "compact-gallery" });
  expect(
    authored.cv.firstHeader?.some((paragraph) => paragraph.controlPlacement === "field-runs"),
  ).toBe(false);
  expect(
    authored.cv.firstHeader?.flatMap((paragraph) => paragraph.runs).map((run) => run.text),
  ).toContain("Eigener Kopf");
});

test("Neon letter keeps a quiet white ground and preserves independent paper color", () => {
  const source = graphicCandidateFixture("neon");
  source.settings.chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  source.settings.chrome.shared.headerMode = "compact";
  source.settings.chrome.shared.footerMode = "compact";
  source.letter.design.fontOverride = "sans";
  source.letter.design.bgOpacity = 0.25;
  source.letter.design.colors = {};
  const stationery = (paper: string | null) => {
    source.letter.design.paperColor = paper;
    const { letter } = buildAppDocxNextModel(source, {}, "letter");
    return {
      paper: letter.artwork.find((s) => s.id.endsWith(".paper"))?.fill?.color ?? "FFFFFF",
      marks: letter.headerShapes?.filter((s) => s.id.startsWith("letter.artwork.motif")).length ?? 0,
    };
  };
  expect(stationery(null)).toEqual({ paper: "FFFFFF", marks: 0 });
  expect(stationery("#FFF7EC")).toEqual({ paper: "FFF7EC", marks: 0 });
});
