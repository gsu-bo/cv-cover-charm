import { test, expect } from "@playwright/test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  GALLERY_CASES,
  applyGalleryCase,
  seedCanonicalDossier,
} from "../e2e/support/dossier-gallery-shared";
import { promisify } from "node:util";
import { captureGalleryDocx, galleryFixtureForDocx } from "./dossier-gallery-docx";
import { readDocxDocument, readPages, writer } from "./docx-writer";

const run = promisify(execFile);
const brief = GALLERY_CASES.find(({ id }) => id === "brief")!;
const markers = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, index) => `${prefix} ${String(index + 1).padStart(2, "0")}`);

const contentTags = (xml: string) =>
  Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();
const normalized = (page: string) => page.replaceAll("\uF0B7", "•").replace(/\s+/g, " ").trim();

function decodedPictureDigest(image: Awaited<ReturnType<typeof loadImage>>) {
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  return createHash("sha256")
    .update(ctx.getImageData(0, 0, image.width, image.height).data)
    .digest("hex");
}

async function expectOriginalPhoto(path: string, photo: Awaited<ReturnType<typeof loadImage>>) {
  const originals: string[] = [];
  const { stdout: listing } = await run("unzip", ["-Z1", path]);
  for (const name of listing.split("\n")) {
    if (!/^word\/media\/.*\.png$/i.test(name)) continue;
    const { stdout: bytes } = await run("unzip", ["-p", path, name], {
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
    });
    const image = await loadImage(bytes);
    if (image.width === photo.width && image.height === photo.height)
      originals.push(decodedPictureDigest(image));
  }
  expect(originals, `full-resolution original photo pixels in ${path}`).toContain(
    decodedPictureDigest(photo),
  );
}

async function headerTags(path: string) {
  const { stdout: entries } = await run("unzip", ["-Z1", path]);
  const xml = await Promise.all(
    entries
      .split("\n")
      .filter((name) => /^word\/[^/]*header[^/]*\.xml$/i.test(name))
      .map(async (name) => (await run("unzip", ["-p", path, name])).stdout),
  );
  return xml.flatMap(contentTags).sort();
}

async function expectCvPhotoCrop(path: string, pageNumber: number) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(await readFile(path)),
    disableFontFace: true,
  });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 96 / 72 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    // Sample inside the canonical Brief CV's default 34 mm photo frame
    // at (150 mm, 20 mm) on the A4 page.
    for (const [u, v, color] of [
      [0.25, 0.35, [201, 72, 56]],
      [0.75, 0.35, [36, 107, 175]],
      [0.5, 0.88, [229, 197, 81]],
    ] as const) {
      const x = Math.round(((150 + 34 * u) / 210) * viewport.width);
      const y = Math.round(((20 + 34 * v) / 297) * viewport.height);
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      for (const [index, expected] of color.entries())
        expect(
          Math.abs(pixel[index] - expected),
          `photo sample ${u}/${v} in ${path}`,
        ).toBeLessThanOrEqual(12);
    }
  } finally {
    await task.destroy();
  }
}

for (const size of ["short", "long"] as const) {
  test(`Brief DOCX stable Writer roundtrip: ${size}`, async ({ page }, info) => {
    const artifactDir = info.outputPath("writer");
    await mkdir(artifactDir, { recursive: true });
    const stored = await seedCanonicalDossier(page);
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#c94838";
      context.fillRect(0, 0, 160, 200);
      context.fillStyle = "#246baf";
      context.fillRect(80, 0, 80, 200);
      context.fillStyle = "#e5c551";
      context.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    stored.cover.data.foto = stored.cv.data.person.foto = photo;
    const paragraphs = size === "long" ? markers(15, "Briefabsatz") : [];
    const experience = size === "long" ? markers(17, "Praxisstation") : [];
    if (size === "long") {
      stored.letter.data.text = paragraphs
        .map(
          (label) =>
            `${label}. ${"Ich interessiere mich für Informatik und arbeite zuverlässig im Team. ".repeat(7)}`,
        )
        .join("\n\n");
      delete stored.letter.data.richTextHtml;
      stored.cv.data.erfahrung = experience.map((titel, index) => ({
        id: `qa-brief-experience-${index + 1}`,
        zeit: "2023 – heute",
        titel,
        ort: "Beispiel AG",
        beschreibung: "Support und kleine Automatisierungen für das Team.",
      }));
    }
    await applyGalleryCase(page, galleryFixtureForDocx(stored, brief.id), brief);
    const docx = await captureGalleryDocx(page, artifactDir, size, brief.id);
    expect(docx.regular.status).toBe("blocked");
    expect(docx.preview.status).toBe("exported");

    const original = join(artifactDir, `${size}--preview.docx`);
    const saved = join(artifactDir, "writer-saved.docx");
    const firstPdf = join(artifactDir, "first.pdf");
    const reopenedPdf = join(artifactDir, "reopened.pdf");
    await writer(original, firstPdf, "pdf");
    await writer(original, saved, "docx");
    await writer(saved, reopenedPdf, "pdf");
    const [before, after] = await Promise.all([readPages(firstPdf), readPages(reopenedPdf)]);
    expect(before.length).toBeGreaterThanOrEqual(size === "short" ? 3 : 5);
    if (size === "short") expect(before).toHaveLength(3);
    expect(after.map(normalized)).toEqual(before.map(normalized));
    expect(after.join(" ")).toContain("Herr Thomas Weber");
    for (const marker of [...paragraphs, ...experience])
      expect(normalized(after.join(" "))).toContain(marker);

    const decodedPhoto = await loadImage(photo);
    await expectOriginalPhoto(original, decodedPhoto);
    await expectOriginalPhoto(saved, decodedPhoto);

    const sourceXml = await readDocxDocument(original);
    const savedXml = await readDocxDocument(saved);
    const tags = contentTags(sourceXml);
    expect(tags).toContain("cv.section.referenzen.heading");
    expect(contentTags(savedXml)).toEqual(tags);
    const originalHeaders = await headerTags(original);
    for (const part of ["cv", "letter"]) {
      expect(originalHeaders.filter((id) => id === `${part}.header.surface`)).toHaveLength(1);
      expect(originalHeaders.filter((id) => id === `${part}.header.first.surface`)).toHaveLength(1);
    }
    expect(await headerTags(saved)).toEqual(originalHeaders);
    for (const xml of [sourceXml, savedXml])
      expect(xml).toMatch(/<wp:docPr\b[^>]*\bname="cv.person.photo"/);
    const cvPage =
      before.findIndex((page) => normalized(page).toLowerCase().startsWith("lebenslauf")) + 1;
    expect(cvPage).toBeGreaterThan(2);
    await expectCvPhotoCrop(firstPdf, cvPage);
    await expectCvPhotoCrop(reopenedPdf, cvPage);
  });
}
