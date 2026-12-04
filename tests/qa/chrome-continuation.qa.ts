import { expect, test } from "@playwright/test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { importNativeDossier } from "../e2e/support/native-docx-fixture";
import { readDocxDocument, readPages, writer } from "./docx-writer";

const head = [19, 86, 131];
const foot = [137, 72, 39];
const white = [255, 255, 255];
const bands = (
  ctx: ReturnType<ReturnType<typeof createCanvas>["getContext"]>,
  w: number,
  h: number,
) =>
  [2, 295].map((y) =>
    [65, 105, 157].map((x) =>
      Array.from(
        ctx.getImageData(Math.round((x * w) / 210), Math.round((y * h) / 297), 1, 1).data,
      ).slice(0, 3),
    ),
  );
const norm = (s: string) => s.replaceAll("\uF0B7", "•").trim().split(/\s+/).sort();
const tags = (xml: string) =>
  Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, tag]) => tag).sort();

async function webBands(file: string) {
  const image = await loadImage(file);
  const ctx = createCanvas(image.width, image.height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  return bands(ctx, image.width, image.height);
}

async function pdfBands(file: string, start: number, count: number) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(file)), disableFontFace: true });
  const pdf = await task.promise;
  try {
    const result = [];
    for (let n = start; n < start + count; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 96 / 72 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as never, viewport }).promise;
      result.push(bands(canvas.getContext("2d"), viewport.width, viewport.height));
    }
    return result;
  } finally {
    await task.destroy();
  }
}

function expectColor(samples: number[][], rgb: number[], message: string) {
  for (const sample of samples)
    for (let c = 0; c < 3; c++)
      expect(Math.abs(sample[c] - rgb[c]), message + ": " + sample.join(",")).toBeLessThanOrEqual(
        12,
      );
}

for (const hidden of [false, true]) {
  test(`Modern custom chrome through continuation output: ${hidden ? "first-only header" : "repeating header"}`, async ({
    page,
  }, info) => {
    const folder = info.outputPath("chrome");
    await mkdir(folder, { recursive: true });
    await importNativeDossier(page, (project) => {
      for (const chrome of [project.chrome.shared, project.chrome.letter]) {
        Object.assign(chrome, {
          headerMode: "compact",
          headerDifferentFirstPage: hidden,
          headerContinuationMode: "none",
          headerBackgroundColor: "#135683",
          headerGradientColor: null,
          footerMode: "compact",
          footerBackgroundColor: "#894827",
          footerGradientColor: null,
        });
      }
      project.letter.data.text = Array.from(
        { length: 8 },
        (_, i) =>
          `Testabsatz ${i + 1}: ` +
          "Synthetischer Text für die Fortsetzung auf der zweiten Seite. ".repeat(8),
      ).join("\n\n");
    });
    await page.goto("http://127.0.0.1:4173/anschreiben", { waitUntil: "networkidle" });
    const pages = page.locator("main [data-letter-document-pages] [data-letter-page]");
    await expect(pages).toHaveCount(2);
    const web = [];
    for (let n = 0; n < 2; n++) {
      const path = join(folder, `web-${n + 1}.png`);
      await pages.nth(n).screenshot({ path, animations: "disabled" });
      web.push(await webBands(path));
    }
    await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    let dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    const appPdf = join(folder, "app.pdf");
    let pending = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "PDF herunterladen", exact: true }).click();
    await (await pending).saveAs(appPdf);
    if (!(await dialog.isVisible())) {
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    }
    const docxOption = dialog.getByRole("radio", {
      name: "Bearbeitbares Dossier (DOCX)",
      exact: true,
    });
    if (hidden) {
      await expect(docxOption).toBeDisabled();
      const check = dialog.locator("[data-dossier-export-check]");
      await check.locator("summary").click();
      await expect(check).toContainText("Header ab Seite 2");
      expect(await readPages(appPdf)).toHaveLength(4);
      const evidence = { web, appPdf: await pdfBands(appPdf, 2, 2) };
      await writeFile(join(folder, "bands.json"), JSON.stringify(evidence, null, 2) + "\n");
      for (const [path, [first, continuation]] of Object.entries(evidence)) {
        expectColor(first[0], head, path + " p1 header");
        expectColor(first[1], foot, path + " p1 footer");
        expectColor(continuation[0], white, path + " p2 header");
        expectColor(continuation[1], foot, path + " p2 footer");
      }
      return;
    }
    await expect(docxOption).toBeEnabled();
    await docxOption.click();
    const source = join(folder, "regular.docx");
    pending = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "DOCX herunterladen", exact: true }).click();
    await (await pending).saveAs(source);
    const firstPdf = join(folder, "writer.pdf");
    const saved = join(folder, "saved.docx");
    const savedPdf = join(folder, "reopened.pdf");
    await writer(source, firstPdf, "pdf");
    await writer(source, saved, "docx");
    await writer(saved, savedPdf, "pdf");
    const original = await readPages(firstPdf);
    expect(original).toHaveLength(4);
    expect(await readPages(appPdf)).toHaveLength(4);
    expect((await readPages(savedPdf)).map(norm)).toEqual(original.map(norm));
    expect(tags(await readDocxDocument(saved))).toEqual(tags(await readDocxDocument(source)));
    const evidence = {
      web,
      appPdf: await pdfBands(appPdf, 2, 2),
      writer: await pdfBands(firstPdf, 2, 2),
      reopened: await pdfBands(savedPdf, 2, 2),
    };
    await writeFile(join(folder, "bands.json"), JSON.stringify(evidence, null, 2) + "\n");
    for (const [path, [first, continuation]] of Object.entries(evidence)) {
      expectColor(first[0], head, path + " p1 header");
      expectColor(first[1], foot, path + " p1 footer");
      expectColor(continuation[0], head, path + " p2 header");
      expectColor(continuation[1], foot, path + " p2 footer");
    }
  });
}
