import { createCanvas, loadImage } from "@napi-rs/canvas";
import { expect, test } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { importNativeDossier, waitForNativeEditorSaved } from "../e2e/support/native-docx-fixture";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { runtimeProvenance } from "./pagination-browser";
import { readDocxDocument, readPages, readTextPages, writer } from "./docx-writer";

const out = "artifacts/lo-product-roundtrip";
const testWriter = Boolean(process.env.CV_QA_LO_KIT ?? process.env.CLASSIC_CV_QA_LO_KIT);
const cases = ["cover-only", "cv-left", "cv-right", "letter-two-pages", "dossier"] as const;
const runCases = testWriter
  ? ([...cases, "dossier-no-company", "dossier-compact-long"] as const)
  : cases;

function fieldTags(xml: string) {
  return Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();
}

async function visibleWords(file: string) {
  return (await readPages(file)).map((page) =>
    page.replaceAll("\uF0B7", "•").trim().split(/\s+/).sort(),
  );
}

async function photoPixels(bytes: Uint8Array) {
  const image = await loadImage(Buffer.from(bytes));
  if (image.width !== 160 || image.height !== 200) return null;
  const canvas = createCanvas(160, 200);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  return createHash("sha256")
    .update(ctx.getImageData(0, 0, 160, 200).data)
    .digest("hex");
}

async function originalPhotoPresent(path: string, fingerprint: string) {
  // Writer uses deflate; the app ZIP reader deliberately accepts only its own
  // stored entries. Read Writer packages with the same unzip used for XML.
  const media = execFileSync("unzip", ["-Z1", path], { encoding: "utf8" })
    .split("\n")
    .filter((name) => /^word\/media\/.*\.(?:png|jpe?g)$/i.test(name));
  for (const name of media) {
    const bytes = execFileSync("unzip", ["-p", path, name], { maxBuffer: 8 * 1024 * 1024 });
    if ((await photoPixels(bytes)) === fingerprint) return true;
  }
  return false;
}

for (const name of runCases) {
  test(`LibreOffice input through actual DOCX download: ${name}`, async ({ page }, info) => {
    await mkdir(out, { recursive: true });
    const dossier = name.startsWith("dossier");
    const hasPhoto = name !== "letter-two-pages";
    const compactLong = name === "dossier-compact-long";
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 160, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      ctx.fillStyle = "#172c39";
      ctx.beginPath();
      ctx.arc(47, 62, 26, 0, 2 * Math.PI);
      ctx.fill();
      return canvas.toDataURL("image/png");
    });
    const input = await importNativeDossier(page, (project) => {
      project.cv.data.person.foto = photo;
      Object.assign(project.cover.data, { foto: photo });
      project.cv.portableState.photoStyle = {
        shape: name === "cv-right" ? "portrait" : "circle",
        zoom: name === "cv-right" ? 1.65 : 1.35,
        x: name === "cv-right" ? 85 : 30,
        y: name === "cv-right" ? 20 : 70,
        borderWidth: name === "cv-right" ? 1.2 : 0.3,
      };
      project.cv.portableState.mirrored = name === "cv-right";
      project.cv.portableState.infoPosition = name === "cv-right" ? "mirrored" : "standard";
      if (name === "dossier-no-company") project.letter.data.empfaengerFirma = "";
      if (compactLong) {
        for (const value of [project.chrome.shared, project.chrome.letter, project.chrome.cv])
          value.headerMode = "compact";
      }
      if (name === "letter-two-pages" || compactLong) {
        project.letter.data.text = Array.from(
          { length: 8 },
          (_, i) =>
            `Abschnitt ${i + 1}: ` +
            "Bei diesem synthetischen Prüftext geht es um Planung, Dokumentation und Zusammenarbeit. ".repeat(
              5,
            ),
        ).join("\n\n");
      }
    });
    const route =
      name === "cover-only"
        ? "titelblatt"
        : name.startsWith("cv")
          ? "lebenslauf"
          : name === "letter-two-pages"
            ? "anschreiben"
            : "";
    await page.goto(`http://127.0.0.1:4173/${route}`, { waitUntil: "networkidle" });
    if (route) await waitForNativeEditorSaved(page);
    if (name === "letter-two-pages") {
      await expect(
        page.locator("main [data-letter-document-pages] [data-letter-page]"),
      ).toHaveCount(2);
    }
    const before = await page.evaluate(() =>
      JSON.stringify(
        Object.fromEntries(
          ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) => [
            key,
            localStorage.getItem(key),
          ]),
        ),
      ),
    );
    const pending = page.waitForEvent("download", { timeout: 60_000 });
    if (dossier) {
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
      await dialog
        .getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)", exact: true })
        .click();
      const button = dialog.getByRole("button", { name: "DOCX herunterladen", exact: true });
      await expect(button).toBeEnabled();
      await button.click();
    } else {
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const button = page
        .locator("[data-editor-download-menu]")
        .getByRole("menuitem", { name: "DOCX", exact: true });
      await expect(button).toBeEnabled();
      await button.click();
    }
    await (await pending).saveAs(join(out, `${name}.docx`));
    expect(
      await page.evaluate(() =>
        JSON.stringify(
          Object.fromEntries(
            ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) => [
              key,
              localStorage.getItem(key),
            ]),
          ),
        ),
      ),
    ).toEqual(before);
    const bytes = await readFile(join(out, `${name}.docx`));
    if (name === "cover-only") {
      const content = await readDocxDocument(join(out, `${name}.docx`));
      expect(content).toContain('name="cover.photo"');
      expect(fieldTags(content).some((id) => /^(letter|cv)\./.test(id))).toBe(false);
    }
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw new Error("Expected the synthetic 160×200 photo");
    if (hasPhoto)
      expect(await originalPhotoPresent(join(out, `${name}.docx`), fingerprint)).toBe(true);
    if (dossier) {
      const document = readZipEntries(bytes).find((entry) => entry.name === "word/document.xml");
      const xml = new TextDecoder().decode(document?.bytes);
      const photo = xml
        .match(/<wp:anchor\b[^>]*>[\s\S]*?<\/wp:anchor>/g)
        ?.find((anchor) => anchor.includes('name="cover.photo"'));
      expect(photo).toContain("<a:tile ");
      expect(photo).toContain('<mc:Choice Requires="a14">');
    }
    if (testWriter) {
      await test.step("Keep native fields and original photo pixels through Writer save/reopen", async () => {
        const directory = info.outputPath("writer");
        await mkdir(directory, { recursive: true });
        const source = join(out, `${name}.docx`);
        const originalFields = fieldTags(await readDocxDocument(source));
        const firstField =
          name === "dossier-no-company" ? "letter.recipient.name" : "letter.recipient.company";
        expect(originalFields.length).toBeGreaterThan(0);
        if (dossier || name === "letter-two-pages")
          expect(originalFields.filter((id) => id === firstField)).toHaveLength(1);
        if (name === "dossier-no-company")
          expect(originalFields).not.toContain("letter.recipient.company");
        const firstPdf = join(directory, "first.pdf");
        await writer(source, firstPdf, "pdf");
        const originalWords = await visibleWords(firstPdf);
        expect(originalWords).toHaveLength(
          compactLong ? 4 : dossier ? 3 : name === "letter-two-pages" ? 2 : 1,
        );
        let previous = source;
        for (let cycle = 1; cycle <= 3; cycle++) {
          const saved = join(directory, `save-${cycle}.docx`);
          const pdf = join(directory, `reopened-${cycle}.pdf`);
          await writer(previous, saved, "docx");
          await writer(saved, pdf, "pdf");
          expect(
            fieldTags(await readDocxDocument(saved)),
            `native fields after save ${cycle}`,
          ).toEqual(originalFields);
          expect(await visibleWords(pdf), `visible content after save ${cycle}`).toEqual(
            originalWords,
          );
          if (hasPhoto)
            expect(
              await originalPhotoPresent(saved, fingerprint),
              `photo after save ${cycle}`,
            ).toBe(true);
          previous = saved;
        }
      });
    }
    await writeFile(
      join(out, `${name}.json`),
      JSON.stringify(
        {
          name,
          input,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          ...runtimeProvenance(),
        },
        null,
        2,
      ),
    );
  });
}

test("mixed JSON roundtrip preserves its template and keeps the PDF fallback usable", async ({
  page,
  browser,
}, info) => {
  const marker = "Archivmarke Freigabeprüfung";
  const input = await importNativeDossier(page, (project) => {
    project.cv.design.template = "brief";
    project.cv.data.person.untertitel = marker;
  });
  const openPreview = async (target: typeof page) => {
    await target.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    return target.getByRole("dialog", { name: "Dossier herunterladen" });
  };
  let dialog = await openPreview(page);
  await expect(
    dialog.getByRole("radio", { name: /^Bearbeitbares Dossier \(DOCX\)/ }),
  ).toBeDisabled();
  const snapshot = () =>
    page.evaluate(() =>
      ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) => localStorage.getItem(key)),
    );
  const before = await snapshot();
  await dialog.getByRole("radio", { name: /^Projektdatei \(JSON\)/ }).click();
  const stored = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Projekt speichern", exact: true }).click();
  const backup = await stored;
  expect(backup.suggestedFilename()).toMatch(/\.json$/);
  const backupBytes = await readFile((await backup.path())!);
  const exported = JSON.parse(backupBytes.toString("utf8"));
  expect(exported.cv.design.template).toBe("brief");
  expect(exported.cv.data.person.untertitel).toBe(marker);
  expect(exported.cover.template).toBe(input.cover.template);
  expect(exported.letter.design.template).toBe(input.letter.design.template);

  if (!(await dialog.isVisible())) dialog = await openPreview(page);
  await dialog.getByRole("radio", { name: /^Fertiges Dossier \(PDF\)/ }).click();
  const pdfButton = dialog.getByRole("button", { name: "PDF herunterladen", exact: true });
  await expect(pdfButton).toBeEnabled({ timeout: 30_000 });
  const pendingPdf = page.waitForEvent("download");
  await pdfButton.click();
  const pdf = await pendingPdf;
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const path = info.outputPath("mixed-template.pdf");
  await pdf.saveAs(path);
  const pages = await readPages(path);
  expect(pages).toHaveLength(3);
  expect(pages[2].replace(/\s+/g, " ")).toContain(marker);
  expect(await snapshot()).toEqual(before);

  const clean = await browser.newContext();
  try {
    const reopened = await clean.newPage();
    await reopened.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
    await expect(
      reopened.getByRole("button", { name: "Dossier laden", exact: true }),
    ).toBeVisible();
    reopened.once("dialog", (dialog) => void dialog.accept());
    const ready = reopened.waitForEvent("domcontentloaded", { timeout: 20_000 });
    await reopened.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: "mixed-roundtrip.json",
      mimeType: "application/json",
      buffer: backupBytes,
    });
    await ready;
    const restored = await openPreview(reopened);
    await expect(
      restored.getByRole("radio", { name: /^Bearbeitbares Dossier \(DOCX\)/ }),
    ).toBeDisabled();
    await expect(restored.getByRole("radio", { name: /^Fertiges Dossier \(PDF\)/ })).toBeEnabled();
    await expect
      .poll(() =>
        reopened.evaluate(() => {
          const cv = JSON.parse(localStorage.getItem("lebenslauf:v1") ?? "{}");
          return [cv.design?.template, cv.data?.person?.untertitel];
        }),
      )
      .toEqual(["brief", marker]);
  } finally {
    await clean.close();
  }
});

for (const withPhoto of [true, false]) {
  test(`Brief cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "brief";
      project.cover.font = "sans";
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      throw new Error(`Brief cover export: ${await menu.textContent()} (${String(error)})`);
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Brief-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectSerioesCoverPaint(
  path: string,
  withPhoto: boolean,
  dossier?: { custom: boolean; photoMarker: boolean },
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const pdf = await task.promise;
    if (!dossier) expect(pdf.numPages).toBe(1);
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const primary = (dossier ? !dossier.custom : withPhoto) ? [30, 58, 95] : [49, 89, 107];
    const samples: [number, number, number[]][] = [
      [105, 3, primary],
      [105, 295, primary],
      [105, 10, [255, 255, 255]],
    ];
    if (withPhoto)
      samples.push([89, 76, [201, 72, 56]], [116, 76, [36, 107, 175]], [105, 103, [229, 197, 81]]);
    if (dossier?.photoMarker) samples.push([96, 75, [128, 50, 131]]);
    for (const [x, y, rgb] of samples) {
      const sample = ctx.getImageData(
        Math.round((x * 96) / 25.4),
        Math.round((y * 96) / 25.4),
        1,
        1,
      ).data;
      rgb.forEach((v, i) =>
        expect(
          Math.abs(v - sample[i]),
          `Seriös paint at ${x}/${y} mm in ${path}`,
        ).toBeLessThanOrEqual(12),
      );
    }
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Seriös cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "serioes";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      if (withPhoto) Object.assign(project.cover.data, { ort: "", datum: "" });
      else
        Object.assign(project.cover.colors, {
          serioes: { bg: "#ffffff", primary: "#31596b", accent: "#94a3b8", ink: "#1f2937" },
        });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectSerioesCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Seriös cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Serioes-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectSerioesCoverPaint(originalPdf, withPhoto);
      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectSerioesCoverPaint(rendered, withPhoto);
        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectHumanCoverPaint(
  path: string,
  withPhoto: boolean,
  pages = 1,
  photoMarker = false,
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(pages);
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const paper = [253, 246, 240];
    const samples = [
      [50, 12, [234, 217, 203]],
      [190, 267, [239, 225, 214]],
      [105, 173, paper],
      [26, 140.6, [185, 137, 113]],
      [23, 47, [234, 217, 203]], // outside the circular portrait
      [32, photoMarker ? 70 : 58, withPhoto ? [201, 72, 56] : paper],
      [55, 58, withPhoto ? [36, 107, 175] : paper],
      [44, 85, withPhoto ? [229, 197, 81] : paper],
      ...(photoMarker ? ([[38, 59, [128, 50, 131]]] as const) : []),
    ] as const;
    for (const [x, y, color] of samples) {
      const sample = ctx.getImageData(
        Math.round((x * 96) / 25.4),
        Math.round((y * 96) / 25.4),
        1,
        1,
      ).data;
      color.forEach((value, channel) =>
        expect(
          Math.abs(sample[channel] - value),
          "Human cover " + x + "/" + y + " mm in " + path,
        ).toBeLessThanOrEqual(12),
      );
    }
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Human cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "human";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectHumanCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Human cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Human-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectHumanCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectHumanCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectEditorialCoverPaint(
  path: string,
  withPhoto: boolean,
  pages = 1,
  marker = false,
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(pages);
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const at = (x: number, y: number) =>
      Array.from(
        ctx.getImageData(Math.round((x * 96) / 25.4), Math.round((y * 96) / 25.4), 1, 1).data,
      ).slice(0, 3);
    const paper = [245, 239, 228];
    for (const [x, y, rgb] of [
      [4, 4, paper],
      [12, 12, paper],
      [105, 120, paper],
      ...(withPhoto
        ? [
            [92, 66, [201, 72, 56]],
            [118, 73, [36, 107, 175]],
            [103, 105, [229, 197, 81]],
          ]
        : []),
      ...(marker ? [[95, 74, [128, 50, 131]]] : []),
    ] as [number, number, number[]][]) {
      const actual = at(x, y);
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - actual[k]),
          `Editorial paint ${x}/${y} in ${path}: ${actual}`,
        ).toBeLessThanOrEqual(12),
      );
    }
    const rule = [9.75, 10, 10.25].map((y) => at(50, y)[0]);
    expect(Math.min(...rule), `Editorial cover rule in ${path}`).toBeLessThan(235);
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Editorial cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "klassisch";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectEditorialCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Editorial cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Editorial-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectEditorialCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectEditorialCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectEdelCoverPaint(path: string, withPhoto: boolean, pages = 1) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(pages);
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const at = (x: number, y: number) =>
      Array.from(
        ctx.getImageData(Math.round((x * 96) / 25.4), Math.round((y * 96) / 25.4), 1, 1).data,
      ).slice(0, 3);
    const paper = [252, 251, 248];
    for (const [x, y, rgb] of [
      [4, 4, paper],
      [18, 18, paper],
      [105, 120, paper],
      ...(withPhoto
        ? [
            [93, 68, [201, 72, 56]],
            [116, 68, [36, 107, 175]],
            [104, 88, [229, 197, 81]],
          ]
        : []),
    ] as [number, number, number[]][]) {
      const actual = at(x, y);
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - actual[k]),
          `Edel paint ${x}/${y} in ${path}: ${actual}`,
        ).toBeLessThanOrEqual(/(?:web|browser)\.pdf$/.test(path) ? 14 : 12),
      );
    }
    for (const rail of [12, 15]) {
      const rule = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => at(50, rail + d)[2]);
      expect(Math.min(...rule), `Edel frame ${rail} mm in ${path}`).toBeLessThan(240);
    }
    const center = [195.5, 195.75, 196, 196.25, 196.5].map((y) => at(105, y)[2]);
    expect(Math.min(...center), `Edel center rule in ${path}`).toBeLessThan(240);
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Edel cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "edel";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectEdelCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Edel cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Edel-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    expect(xml).toContain('w:ascii="Times New Roman"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectEdelCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectEdelCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectEdelDarkCoverPaint(path: string, withPhoto: boolean, pages = 1) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(pages);
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const at = (x: number, y: number) =>
      Array.from(
        ctx.getImageData(Math.round((x * 96) / 25.4), Math.round((y * 96) / 25.4), 1, 1).data,
      ).slice(0, 3);
    const paper = [23, 23, 22];
    for (const [x, y, rgb] of [
      [4, 4, paper],
      [18, 18, paper],
      [105, 120, paper],
      ...(withPhoto
        ? [
            [93, 68, [201, 72, 56]],
            [116, 68, [36, 107, 175]],
            [104, 88, [229, 197, 81]],
          ]
        : []),
    ] as [number, number, number[]][]) {
      const actual = at(x, y);
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - actual[k]),
          `Edel Dark paint ${x}/${y} in ${path}: ${actual}`,
        ).toBeLessThanOrEqual(/(?:web|browser)\.pdf$/.test(path) ? 14 : 12),
      );
    }
    for (const rail of [12, 15]) {
      const rule = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => at(50, rail + d)[0]);
      expect(Math.max(...rule), `Edel Dark frame ${rail} mm in ${path}`).toBeGreaterThan(31);
    }
    const center = [195.5, 195.75, 196, 196.25, 196.5].map((y) => at(105, y)[0]);
    expect(Math.max(...center), `Edel Dark center rule in ${path}`).toBeGreaterThan(31);
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Edel Dark cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "edelDark";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectEdelDarkCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Edel Dark cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Edel-Dark-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    expect(xml).toContain('w:ascii="Times New Roman"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectEdelDarkCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectEdelDarkCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectRahmenCoverPaint(path: string, photo: boolean, total = 1) {
  const checks: [number, number, number[]][] = [
    [4, 4, [251, 250, 248]],
    [30, 13.5, [232, 228, 222]],
    [60, 19, [251, 250, 248]],
    ...(photo
      ? ([
          [96, 70, [201, 72, 56]],
          [115, 69, [36, 107, 175]],
          [103, 91, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const rails = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => [12 + d, 163]);
  const divider = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => [38, 242 + d]);
  const [actual] = await sampleHumanInteriorPaint(
    path,
    1,
    [...checks.map(([x, y]) => [x, y]), ...rails, ...divider],
    { first: 1, total },
  );
  checks.forEach(([x, y, rgb], i) =>
    rgb.forEach((v, k) =>
      expect(
        Math.abs(v - actual[i][k]),
        `Rahmen ${x}/${y} in ${path}: ${actual[i]}`,
      ).toBeLessThanOrEqual(/(?:web|browser)\.pdf$/.test(path) ? 15 : 12),
    ),
  );
  expect(
    Math.min(...actual.slice(checks.length, checks.length + 5).map((c) => c[2])),
    "visible paper frame",
  ).toBeLessThan(246);
  expect(
    Math.min(...actual.slice(checks.length + 5).map((c) => c[2])),
    "visible contact divider",
  ).toBeLessThan(242);
}

for (const withPhoto of [true, false]) {
  test(`Rahmen cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "pastell";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectRahmenCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Rahmen cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Rahmen-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    expect(xml).toContain('w:ascii="Times New Roman"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectRahmenCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectRahmenCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectForestCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [7, 45, [31, 77, 67]],
    [45, 155, [31, 77, 67]],
    [100, 15, [185, 215, 209]],
    [52.3, 35, [163, 197, 164]],
    [54, 65, [245, 248, 244]],
    [90, 155, [245, 248, 244]],
    ...(photo
      ? ([
          [distinctPhoto ? 152 : 158, 46, [201, 72, 56]],
          [180, 46, [36, 107, 175]],
          [175, 80, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [samples] = await sampleHumanInteriorPaint(
    path,
    1,
    checks.map(([x, y]) => [x, y]),
    { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - samples[index][channel]),
        `Forest Flow ${x}/${y} in ${path}: ${samples[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

for (const withPhoto of [true, false]) {
  test(`Forest Flow cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "forestFlow";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectForestCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Forest Flow cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Forest-Flow-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:color w:val="D7E0DD"');
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectForestCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const foot = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 < 33)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(foot).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectForestCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectStudio3CoverPaint(
  path: string,
  photo: boolean,
  total = 1,
  distinctPortrait = false,
) {
  const checks: [number, number, number[]][] = [
    [25, 30, [29, 65, 63]],
    [170, 32, [89, 185, 170]],
    [130, 114, [23, 61, 58]],
    [40, 117, [247, 251, 250]],
    [100, 135, [247, 251, 250]],
    ...(photo
      ? ([
          [136, 77, [201, 72, 56]],
          [165, 77, [36, 107, 175]],
          [153, 104, [229, 197, 81]],
          ...(distinctPortrait ? [[145, 73, [128, 50, 131]]] : []),
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path,
    1,
    checks.map(([x, y]) => [x, y]),
    { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Studio 3 ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 5 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 9);
}

async function expectStudio3NativeHero(path: string) {
  const [page] = await readTextPages(path);
  const name = page.find((item) => /^Lea(?:\s|$)/.test(item.str.trim()));
  const profession = page.find((item) =>
    item.str.trim().startsWith("Bewerbung") && 297 - (item.transform[5] * 25.4) / 72 > 135,
  );
  for (const part of [name, profession]) {
    expect(part, `Studio 3 cover hero in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 18)).toBeLessThanOrEqual(2);
  }
}

async function expectColorfulCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [25, 7, [239, 68, 68]],
    [14, 60, [59, 130, 246]],
    [83, 62, [250, 204, 21]],
    [108, 112, [255, 253, 247]],
    [203, 150, [255, 253, 247]],
    [10, 294, [59, 130, 246]],
    ...(photo
      ? ([
          [136, 66, [201, 72, 56]],
          ...(distinctPhoto ? [[145, 64, [128, 50, 131]]] : []),
          [169, 66, [36, 107, 175]],
          [160, 91, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Colorful ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

async function expectColorfulNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 125, 145],
    ["Lea", 171, 183],
  ] as const) {
    const part = page.find((item) => item.str.trim().startsWith(text));
    expect(part, `Colorful ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 18)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Colorful cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "colorful";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectColorfulCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Colorful cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Colorful-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectColorfulCoverPaint(originalPdf, withPhoto);
      await expectColorfulNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const top = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 > 274)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(top).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectColorfulCoverPaint(rendered, withPhoto);
        await expectColorfulNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectBlockigCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [15, 8, [31, 41, 55]],
    [80, 12, [249, 115, 22]],
    [194, 5, [31, 41, 55]],
    [5, 259, [31, 41, 55]],
    [74, 91, [244, 244, 242]],
    [206, 160, [244, 244, 242]],
    ...(photo
      ? ([
          [140, 54, [201, 72, 56]],
          ...(distinctPhoto ? [[147, 54, [128, 50, 131]]] : []),
          [166, 54, [36, 107, 175]],
          [157, 76, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Blockig ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

async function expectBlockigNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 105, 135],
    ["Lea", 163, 178],
  ] as const) {
    const part = page.find((item) => item.str.trim().toUpperCase().startsWith(text.toUpperCase()));
    expect(part, `Blockig ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 86)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Blockig cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "blockig";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectBlockigCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Blockig cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Blockig-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectBlockigCoverPaint(originalPdf, withPhoto);
      await expectBlockigNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const top = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 > 274)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(top).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectBlockigCoverPaint(rendered, withPhoto);
        await expectBlockigNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectKolumneCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [10, 8, [140, 63, 40]],
    [66.6, 58, [216, 178, 151]],
    [68.5, 100, [140, 63, 40]],
    [5, 259, [140, 63, 40]],
    [75, 91, [253, 250, 246]],
    [206, 160, [253, 250, 246]],
    ...(photo
      ? ([
          [19, 37, [201, 72, 56]],
          ...(distinctPhoto ? [[24.5, 33.5, [128, 50, 131]]] : []),
          [40, 37, [36, 107, 175]],
          [31, 50, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Kolumne ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

async function expectKolumneNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 129, 147],
    ["Lea", 199, 212],
  ] as const) {
    const part = page.find((item) =>
      item.str.trim().toUpperCase().startsWith(text.toUpperCase()) &&
      (text !== "Lea" || /^LEA(?:\s|$)/i.test(item.str.trim())),
    );
    expect(part, `Kolumne ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 82)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Kolumne cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "terracotta";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectKolumneCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Kolumne cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Kolumne-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectKolumneCoverPaint(originalPdf, withPhoto);
      await expectKolumneNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const dateLine = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 < 37)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(dateLine).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectKolumneCoverPaint(rendered, withPhoto);
        await expectKolumneNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectSonneCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [10, 8, [251, 191, 36]],
    [60, 110, [251, 191, 36]],
    [155, 10, [51, 51, 51]],
    [101, 128, [51, 51, 51]],
    [45, 141, [187, 146, 41]],
    [200, 290, [51, 51, 51]],
    ...(photo
      ? ([
          [129, 45, [201, 72, 56]],
          ...(distinctPhoto ? [[139, 38, [128, 50, 131]]] : []),
          [173, 45, [36, 107, 175]],
          [152, 81, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Sonne ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

async function expectSonneNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 69, 83],
    ["Lea", 43, 59],
  ] as const) {
    const part = page.find((item) =>
      item.str.trim().toUpperCase().startsWith(text.toUpperCase()) &&
      (text !== "Lea" || /^LEA(?:\s|$)/i.test(item.str.trim())),
    );
    expect(part, `Sonne ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 20)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Sonne cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "sonne";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectSonneCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Sonne cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Sonne-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectSonneCoverPaint(originalPdf, withPhoto);
      await expectSonneNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const dateLine = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 > 255)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(dateLine).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectSonneCoverPaint(rendered, withPhoto);
        await expectSonneNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectStudioCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [3, 4, [35, 43, 58]],
    [80, 25, [245, 213, 71]],
    [80, 65, [255, 255, 255]],
    [158, 155, [252, 247, 215]],
    [120, 234, [255, 255, 255]],
    [101, 292, [245, 213, 71]],
    ...(photo
      ? ([
          [20, 38, [201, 72, 56]],
          ...(distinctPhoto ? [[27, 35, [128, 50, 131]]] : []),
          [48, 36, [36, 107, 175]],
          [36, 67, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Studio ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 6 ? (/(?:web|browser)\.pdf$/.test(path) ? 15 : 12) : 8);
}

async function expectStudioNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 39, 55],
    ["Lea", 71, 87],
  ] as const) {
    const part = page.find((item) =>
      item.str.trim().toUpperCase().startsWith(text.toUpperCase()) &&
      (text !== "Lea" || /^LEA(?:\s|$)/i.test(item.str.trim())),
    );
    expect(part, `Studio ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 84)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Studio cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "studio";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectStudioCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Studio cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Studio-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectStudioCoverPaint(originalPdf, withPhoto);
      await expectStudioNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const dateLine = sheet
          .filter((text) => { const y = 297 - (text.transform[5] * 25.4) / 72; return y > 100 && y < 118; })
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(dateLine).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectStudioCoverPaint(rendered, withPhoto);
        await expectStudioNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectNeonCoverPaint(path: string, photo: boolean, total = 1, distinctPhoto = false) {
  const checks: [number, number, number[]][] = [
    [10, 8, [152, 44, 192]],
    [45, 26, [170, 38, 176]],
    [170, 10, [13, 11, 43]],
    [185, 85, [13, 11, 43]],
    [180, 175, [134, 37, 166]],
    [30, 215, [88, 28, 120]],
    [205, 288, [13, 11, 43]],
    [24, 156, [156, 22, 109]],
    ...(photo
      ? ([
          [143, 47, [201, 72, 56]],
          ...(distinctPhoto ? [[147, 39, [128, 50, 131]]] : []),
          [168, 44, [36, 107, 175]],
          [153, 66, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Neon ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 8 ? 15 : 12);
}

async function expectNeonNativeHero(path: string) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    ["Informatiker", 135, 155],
    ["Lea", 112, 135],
  ] as const) {
    const part = page.find((item) =>
      item.str.trim().toUpperCase().startsWith(text.toUpperCase()) &&
      (text !== "Lea" || /^LEA(?:\s|$)/i.test(item.str.trim())),
    );
    expect(part, `Neon ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 22)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const withPhoto of [true, false]) {
  test(`Neon cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "neon";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectNeonCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Neon cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Neon-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectNeonCoverPaint(originalPdf, withPhoto);
      await expectNeonNativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const dateLine = sheet
          .filter((text) => { const y = 297 - (text.transform[5] * 25.4) / 72; return y > 100 && y < 118; })
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(dateLine).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectNeonCoverPaint(rendered, withPhoto);
        await expectNeonNativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}


for (const fixture of ["photo", "date initials"] as const) {
  test(`Verlauf cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "verlauf";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, verlauf: { primary: "#7f5af0", secondary: "#2cb67d", ink: "#ffffff", bg: "#ffffff" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("verlauf-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [108, 4], [207, 6], [191, 28], [62, 190], [35, 221], [155, 224], [201, 286], [8, 289], [103, 164.5],
      ...(withPhoto ? [[92, 68], [118, 68], [101, 90]] : [])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][2]).toBeGreaterThan(paint[0][7][2] + 95);
    expect(paint[0][2][1]).toBeGreaterThan(paint[0][1][1] + 17);
    expect(paint[0][9][0]).toBeGreaterThan(150);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Verlauf cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Verlauf.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Citrus cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "citrus";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, citrus: { primary: "#fb7185", secondary: "#fbbf24", ink: "#3f1d2b", bg: "#fffdf9" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("citrus-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[4, 8], [190, 22], [9, 132], [16, 52], [30, 59], [41, 185], [192, 270], [206, 288], [104, 154],
      ...(withPhoto ? [[95, 74], [116, 74], [105, 95]] : [[95, 74]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][2]).toBeGreaterThan(paint[0][7][2] + 70);
    expect(paint[0][3][1]).toBeLessThan(150);
    expect(paint[0][4][1]).toBeGreaterThan(241);
    expect(paint[0][8][0]).toBeGreaterThan(230);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Citrus cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Citrus.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Edge cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "edge";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, edge: { primary: "#182433", secondary: "#4da3ff", accent: "#2f7de1", ink: "#18202a", bg: "#f7f7f4" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("edge-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[2, 4], [8, 4], [197, 23], [122, 28], [145, 31], [204, 52], [202, 91],
      [198, 102], [7, 187], [95, 273], [192, 270],
      ...(withPhoto ? [[164, 54], [175, 54], [169, 71]] : [[165, 61]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][2]).toBeGreaterThan(paint[0][1][2] + 140);
    expect(paint[0][3][2]).toBeGreaterThan(paint[0][1][2] + 100);
    expect(paint[0][7][1]).toBeGreaterThan(235);
    expect(paint[0][8][0]).toBeGreaterThan(235);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Edge cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Edge.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Glow cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "glow";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, glow: { primary: "#6d5dfb", secondary: "#7dd3fc", accent: "#4f46e5", ink: "#172033", bg: "#f7f9ff" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("glow-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[4, 5], [100, 7], [200, 6], [163, 8], [175, 19], [195, 23],
      [205, 28], [40, 32.2], [70, 32.2], [5, 182], [194, 270],
      ...(withPhoto ? [[132, 86], [158, 86], [146, 108]] : [[132, 86]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][1]).toBeGreaterThan(paint[0][0][1] + 50);
    expect(paint[0][6][1]).toBeGreaterThan(233);
    expect(paint[0][7][1]).toBeGreaterThan(236);
    expect(paint[0][8][1]).toBeGreaterThan(236);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Glow cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Glow.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Horizon cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "horizon";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, horizon: { primary: "#11233f", secondary: "#2f6dff", accent: "#6fc3ff", ink: "#152033", bg: "#f6f9ff" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("horizon-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [60, 7], [118, 7], [145, 6], [176, 5], [202, 6], [14, 30],
      [184, 40], [206, 95], [21, 104], [12, 124], [6, 194], [194, 277],
      ...(withPhoto ? [[131, 79], [157, 79], [147, 104]] : [[131, 79]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][2]).toBeGreaterThan(paint[0][0][2] + 110);
    expect(paint[0][8][1]).toBeGreaterThan(233);
    expect(paint[0][9][1]).toBeLessThan(90);
    expect(paint[0][10][1]).toBeGreaterThan(236);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Horizon cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Horizon.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Sunrise cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "sunrise";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, sunrise: { primary: "#ff7a59", secondary: "#ffb27a", accent: "#f4c76a", ink: "#3a2a24", bg: "#fff8f2" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("sunrise-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [60, 7], [118, 7], [175, 7], [202, 6], [14, 30],
      [184, 40], [206, 63], [5, 77], [44, 81], [194, 88], [7, 194],
      [7, 239], [77, 245], [153, 244], [194, 277], [110, 212], [197, 227],
      ...(withPhoto ? [[135, 78], [164, 78], [153, 104]] : [[135, 78]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][1]).toBeGreaterThan(paint[0][0][1] + 25);
    expect(paint[0][8][1]).toBeGreaterThan(235);
    expect(paint[0][9][1]).toBeLessThan(155);
    expect(paint[0][12][2]).toBeLessThan(144);
    expect(paint[0][17][2]).toBeGreaterThan(229);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Sunrise cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Sunrise.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Violet Pulse cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "violetPulse";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, violetPulse: { primary: "#4338ca", secondary: "#7c3aed", accent: "#d946ef", ink: "#1f1733", bg: "#faf7ff" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("violetPulse-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 7], [60, 7], [118, 7], [175, 7], [202, 6], [14, 30],
      [184, 40], [204, 70], [204, 93], [70, 95], [101, 104], [171, 110],
      [6, 194], [194, 277], ...(withPhoto ? [[133, 78], [165, 78], [153, 104]] : [[133, 78]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][0]).toBeGreaterThan(paint[0][0][0] + 30);
    expect(paint[0][8][1]).toBeGreaterThan(235);
    expect(paint[0][9][0]).toBeGreaterThan(130);
    expect(paint[0][11][1]).toBeGreaterThan(235);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Violet Pulse cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Violet Pulse.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Studio 2 cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "studio2";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, studio2: { primary: "#202a3b", secondary: "#f2c84b", accent: "#e78a2f", ink: "#1b2430", bg: "#fbfbf8" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("studio2-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [60, 7], [119, 7], [128, 6], [155, 30], [200, 10], [192, 70],
      [126, 88], [201, 94], [6, 109], [155, 113], [6, 194], [194, 277],
      ...(withPhoto ? [[138, 71], [167, 74], [155, 93]] : [[138, 71]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][0]).toBeLessThan(70);
    expect(paint[0][3][0]).toBeGreaterThan(215);
    expect(paint[0][7][0]).toBeLessThan(70);
    expect(paint[0][8][0]).toBeGreaterThan(215);
    expect(paint[0][9][1]).toBeGreaterThan(235);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Studio 2 cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Studio 2.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Warm 2 cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "warm2";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, warm2: { primary: "#0f766e", secondary: "#f3b24d", accent: "#d96c50", ink: "#16312d", bg: "#fffaf2" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("warm2-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [60, 7], [119, 7], [145, 6], [177, 14], [200, 10], [192, 57],
      [150, 71], [195, 70], [8, 88], [8, 103], [6, 194], [194, 277],
      ...(withPhoto ? [[89, 101], [118, 101], [106, 132]] : [[89, 101]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][0]).toBeLessThan(55);
    expect(paint[0][3][0]).toBeGreaterThan(190);
    expect(paint[0][7][0]).toBeLessThan(55);
    expect(paint[0][8][1]).toBeGreaterThan(235);
    expect(paint[0][10][1]).toBeGreaterThan(235);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Warm 2 cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Warm 2.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Warm 3 cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "warm3";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, warm3: { primary: "#1e6f68", secondary: "#e5a84f", accent: "#c86648", ink: "#24312e", bg: "#fbf7ef" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("warm3-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 5], [60, 7], [115, 7], [145, 6], [178, 14], [200, 10], [190, 52],
      [119, 59], [201, 71], [8, 65], [8, 79], [6, 194], [194, 277],
      ...(withPhoto ? [[135, 83], [164, 83], [151, 106]] : [[135, 83]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][0]).toBeLessThan(75);
    expect(paint[0][3][0]).toBeGreaterThan(185);
    expect(paint[0][7][0]).toBeLessThan(70);
    expect(paint[0][8][1]).toBeGreaterThan(235);
    expect(paint[0][10][1]).toBeGreaterThan(235);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Warm 3 cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Warm 3.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Verlauf 2 cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "verlauf2";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, verlauf2: { primary: "#2447b8", secondary: "#35b7c8", accent: "#9be7e5", ink: "#ffffff", bg: "#f5f9ff" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("verlauf2-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[4, 6], [106, 6], [190, 6], [205, 30], [205, 115], [4, 180],
      [4, 208], [70, 208], [106, 208], [4, 293], [205, 293],
      ...(withPhoto ? [[135, 75], [160, 75], [150, 97]] : [[135, 75], [160, 75]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0]).toBeLessThan(48);
    expect(paint[0][2][0]).toBeGreaterThan(78);
    expect(paint[0][4][0]).toBeLessThan(60);
    expect(paint[0][6][0] - paint[0][5][0]).toBeGreaterThan(22);
    expect(paint[0][10][0]).toBeGreaterThan(138);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Verlauf 2 cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Verlauf 2.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Verlauf 3 cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "verlauf3";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, verlauf3: { primary: "#7b315d", secondary: "#e77b52", accent: "#f4bb8a", ink: "#ffffff", bg: "#fff8f5" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("verlauf3-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[4, 6], [95, 10], [185, 10], [205, 45], [75, 115], [18, 178],
      [198, 223], [115, 225], [4, 262], [205, 288], [28, 290],
      ...(withPhoto ? [[134, 78], [160, 78], [150, 101]] : [[134, 78], [160, 78]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][1][0]).toBeLessThan(170);
    expect(paint[0][9][0]).toBeGreaterThan(224);
    expect(paint[0][9][1] - paint[0][1][1]).toBeGreaterThan(85);
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Verlauf 3 cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Verlauf 3.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Ledger cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "ledger";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, ledger: { primary: "#253846", secondary: "#d8c9b2", accent: "#a05f38", ink: "#20262c", bg: "#f7f4ee" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("ledger-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[4, 6], [95, 4], [205, 20], [4, 24], [4, 29], [4, 150],
      [50, 145], [57, 145], [205, 30], [4, 284], [205, 284],
      ...(withPhoto ? [[29, 75], [55, 75], [43, 91]] : [[31, 61], [48, 84], [44, 91]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0]).toBeLessThan(70);
    expect(paint[0][4][0]).toBeGreaterThan(190);
    expect(paint[0][7][0] - paint[0][6][0]).toBeGreaterThan(15);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Ledger cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Ledger.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Orbit cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "orbit";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, orbit: { primary: "#24204f", secondary: "#625fe8", accent: "#8578e5", ink: "#19182d", bg: "#f7f8fc" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("orbit-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[20, 15], [205, 8], [116, 23], [208, 88], [82, 94], [85, 111],
      [40, 135], [5, 150], [205, 150], [205, 281], [4, 284],
      ...(withPhoto ? [[141, 63], [171, 63], [156, 82]] : [[146, 55], [146, 72], [160, 77]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0]).toBeGreaterThan(230);
    expect(paint[0][1][0]).toBeLessThan(70);
    expect(paint[0][4][2] - paint[0][4][0]).toBeGreaterThan(85);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Orbit cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Orbit.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Prism cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "prism";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, prism: { primary: "#182655", secondary: "#2a62dc", accent: "#6f95f2", ink: "#18223a", bg: "#f5f7fc" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("prism-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[10, 20], [130, 10], [186, 5], [204, 75], [5, 91], [5, 98],
      [30, 145], [195, 140], [165, 106], [205, 281], [4, 284],
      ...(withPhoto ? [[132, 73], [163, 72], [148, 91]] : [[136, 65], [145, 87], [160, 81]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0]).toBeLessThan(50);
    expect(paint[0][2][2] - paint[0][0][2]).toBeGreaterThan(100);
    expect(paint[0][5][0] - paint[0][4][0]).toBeGreaterThan(180);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Prism cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Prism.docx");
    await download.saveAs(source);
    const checkLegacyDate = (xml: string) => {
      const control = xml.match(/<w:tag\b[^>]*w:val="cover\.ortDatum"[^>]*\/>[\s\S]*?<\/w:sdt>/)?.[0];
      expect(control).toBeTruthy();
      const colors = new Set([...control!.matchAll(/<w:color\b[^>]*w:val="([0-9a-f]{6})"/gi)].map((m) => m[1]));
      expect(colors.size, "Editable date keeps its two different background tones").toBeGreaterThan(1);
    };
    const xml = await readDocxDocument(source);
    if (!withPhoto) checkLegacyDate(xml);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          const savedXml = await readDocxDocument(saved);
          expect(fieldTags(savedXml)).toEqual(tags);
          if (!withPhoto) checkLegacyDate(savedXml);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Cove cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "cove";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, cove: { primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#2b1f2a", bg: "#fff8f5" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("cove-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[10, 8], [120, 7], [205, 15], [120, 65], [40, 70], [40, 80],
      [205, 92], [201, 115], [5, 160], [205, 281], [4, 284],
      ...(withPhoto ? [[141, 46], [171, 46], [156, 65]] : [[145, 37], [149, 57], [170, 58]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0]).toBeLessThan(112);
    expect(paint[0][2][0] - paint[0][0][0]).toBeGreaterThan(110);
    expect(paint[0][5][0] - paint[0][4][0]).toBeGreaterThan(140);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Cove cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Cove.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Ribbon cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "ribbon";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, ribbon: { primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a", bg: "#fafbf7" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("ribbon-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[2, 10], [49, 18.6], [54, 18.6], [10, 100], [47, 210], [3, 280],
      [110, 55], [187, 33], [196, 54], [110, 89], [205, 280],
      ...(withPhoto ? [[39, 54], [56, 54], [48, 68]] : [[41, 45], [55, 45], [58, 65]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][2][0] - paint[0][1][0]).toBeGreaterThan(180);
    expect(paint[0][2][0] - paint[0][0][0]).toBeGreaterThan(180);
    expect(paint[0][6][0] - paint[0][0][0]).toBeGreaterThan(140);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Ribbon cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Ribbon.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Diagonal cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "diagonal";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, diagonal: { primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033", bg: "#f8fafc" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("diagonal-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[5, 10], [205, 25], [35, 100], [12, 206], [199, 248], [75, 262],
      [25, 282], [205, 285], [80, 292], [183, 86], [10, 280],
      ...(withPhoto ? [[160, 47], [176, 46], [169, 61]] : [[157, 44], [169, 55], [176, 49]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][1][0] - paint[0][0][0]).toBeGreaterThan(160);
    expect(paint[0][3][0] - paint[0][2][0]).toBeGreaterThan(160);
    expect(paint[0][6][0] - paint[0][7][0]).toBeGreaterThan(160);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Diagonal cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Diagonal.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

for (const fixture of ["photo", "date initials"] as const) {
  test(`Gallery cover regular DOCX remains independent: ${fixture}`, async ({ page }, info) => {
    const photo = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 160;
      image.height = 200;
      const ctx = image.getContext("2d")!;
      for (const [x, y, w, h, fill] of [
        [0, 0, 80, 200, "#c94838"], [80, 0, 80, 200, "#246baf"], [0, 140, 160, 60, "#e5c551"],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return image.toDataURL("image/png");
    });
    const withPhoto = fixture === "photo";
    await importNativeDossier(page, (project) => {
      project.cover.template = "gallery";
      project.cover.font = "sans";
      Object.assign(project.cover, {
        layout: {},
        colors: { ...project.cover.colors, gallery: { primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429", bg: "#fbf7f2" } },
      });
      Object.assign(project.cover.data, {
        foto: withPhoto ? photo : null,
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    await open();
    const pendingPdf = page.waitForEvent("download", { timeout: 35000 });
    await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const web = info.outputPath("gallery-cover-web.pdf");
    await (await pendingPdf).saveAs(web);
    const probes = [[8, 15], [180, 10], [205, 140], [128, 145], [200, 178], [5, 235],
      [40, 235], [10, 270], [205, 279], [15, 200], [80, 290],
      ...(withPhoto ? [[150, 61], [174, 61], [160, 82]] : [[145, 62], [167, 68], [174, 73]])];
    const paint = await sampleHumanInteriorPaint(web, 1, probes);
    expect(paint[0][0][0] - paint[0][1][0]).toBeGreaterThan(150);
    expect(paint[0][4][0] - paint[0][2][0]).toBeGreaterThan(150);
    expect(paint[0][5][1] - paint[0][6][1]).toBeGreaterThan(35);
    if (withPhoto) {
      expect(paint[0][11][0] - paint[0][11][2]).toBeGreaterThan(100);
      expect(paint[0][12][2] - paint[0][12][0]).toBeGreaterThan(100);
      expect(paint[0][13][1] - paint[0][13][2]).toBeGreaterThan(75);
    }
    await open();
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const pending = page.waitForEvent("download", { timeout: 16000 });
    await docx.click();
    const download = await pending.catch(async (error: unknown) => {
      const reason = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(() => "no direct error", String);
      });
      throw Error(`Gallery cover: ${String(error)}; ${reason}`);
    });
    const source = info.outputPath("Gallery.docx");
    await download.saveAs(source);
    const tags = fieldTags(await readDocxDocument(source));
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.profession");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(tags.includes("cover.ortDatum")).toBe(!withPhoto);
    expect(tags.includes("cover.photo.initials")).toBe(!withPhoto);
    const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing synthetic photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const check = async (pdf: string) => {
        await expectHumanInteriorPaint(pdf, paint, probes);
        const pages = await readPages(pdf);
        expect(pages).toHaveLength(1);
        const text = pages[0].replace(/\s+/g, "").toUpperCase();
        expect(text).toContain("LEAMÜLLER");
        expect(text).toContain("INFORMATIKER");
        if (!withPhoto) expect(text).toContain("BIEL,04.12.2026");
      };
      let prior = source;
      for (let index = 0; index <= 2; index++) {
        const pdf = info.outputPath(`writer-${index}.pdf`);
        if (index) {
          const saved = info.outputPath(`save-${index}.docx`);
          await writer(prior, saved, "docx");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
          prior = saved;
        }
        await writer(prior, pdf, "pdf");
        await check(pdf);
      }
    }
  });
}

async function expectAuroraCoverPaint(path: string, photo: boolean, total = 1) {
  const checks: [number, number, number[]][] = [
    [5, 6, [16, 160, 231]],
    [90, 8, [46, 120, 225]],
    [195, 8, [84, 72, 220]],
    [5, 122, [35, 135, 229]],
    [205, 114, [255, 255, 255]],
    [4, 132, [255, 255, 255]],
    [23, 151, [24, 150, 232]],
    [112, 215, [255, 255, 255]],
    [7, 294, [16, 160, 231]],
    [200, 294, [103, 45, 217]],
    ...(photo
      ? ([
          [150, 64, [201, 72, 56]],
          [175, 64, [36, 107, 175]],
          [162, 84, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path, 1, checks.map(([x, y]) => [x, y]), { first: 1, total },
  );
  for (const [index, [x, y, rgb]] of checks.entries())
    for (const [channel, value] of rgb.entries())
      expect(
        Math.abs(value - actual[index][channel]),
        `Aurora ${x}/${y} in ${path}: ${actual[index]}`,
      ).toBeLessThanOrEqual(index >= 10 ? 15 : 12);
}

async function expectAuroraNativeHero(path: string, longTitle: boolean) {
  const [page] = await readTextPages(path);
  for (const [text, minY, maxY] of [
    [longTitle ? "Fachfrau" : "Informatiker", 60, 81],
    ["Lea", 154, 173],
  ] as const) {
    const part = page.find((item) =>
      item.str.trim().toUpperCase().startsWith(text.toUpperCase()) &&
      (text !== "Lea" || /^LEA(?:\s|$)/i.test(item.str.trim())),
    );
    expect(part, `Aurora ${text} in ${path}`).toBeDefined();
    expect(Math.abs((part!.transform[4] * 25.4) / 72 - 20)).toBeLessThanOrEqual(2);
    const y = 297 - (part!.transform[5] * 25.4) / 72;
    expect(y).toBeGreaterThan(minY);
    expect(y).toBeLessThan(maxY);
  }
}

for (const variant of ["photo", "no photo", "long title"] as const) {
  const withPhoto = variant !== "no photo";
  const longTitle = variant === "long title";
  test(`Aurora cover regular DOCX remains independent: ${variant}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "aurora";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      if (longTitle) project.cover.data.beruf = "Fachfrau für vernetzte Informatiksysteme und digitale Kundenlösungen EFZ";
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectAuroraCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Aurora cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Aurora-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectAuroraCoverPaint(originalPdf, withPhoto);
      await expectAuroraNativeHero(originalPdf, longTitle);
      if (longTitle)
        expect((await readPages(originalPdf))[0].replace(/\s+/g, " ")).toContain("digitale Kundenlösungen EFZ");
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const dateLine = sheet
          .filter((text) => { const y = 297 - (text.transform[5] * 25.4) / 72; return y > 17 && y < 31; })
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(dateLine).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectAuroraCoverPaint(rendered, withPhoto);
        await expectAuroraNativeHero(rendered, longTitle);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

for (const withPhoto of [true, false]) {
  test(`Studio 3 cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "studio3";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectStudio3CoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Studio 3 cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Studio-3-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Arial"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectStudio3CoverPaint(originalPdf, withPhoto);
      await expectStudio3NativeHero(originalPdf);
      if (!withPhoto) {
        const [sheet] = await readTextPages(originalPdf);
        const top = sheet
          .filter((text) => (text.transform[5] * 25.4) / 72 > 274)
          .map((text) => text.str)
          .join("")
          .replace(/\s+/g, "")
          .toUpperCase();
        expect(top).toContain("BIEL,04.12.2026");
      }

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectStudio3CoverPaint(rendered, withPhoto);
        await expectStudio3NativeHero(rendered);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectHorizontCoverPaint(path: string, photo: boolean, total = 1) {
  const checks: [number, number, number[]][] = [
    [50, 155, [251, 248, 244]],
    [50, 180, [35, 51, 70]],
    [50, 260, [35, 51, 70]],
    [40, 176.25, [192, 132, 87]],
    ...(photo
      ? ([
          [149, 90, [201, 72, 56]],
          [173, 90, [36, 107, 175]],
          [161, 112, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path,
    1,
    checks.map(([x, y]) => [x, y]),
    { first: 1, total },
  );
  checks.forEach(([x, y, rgb], i) =>
    rgb.forEach((v, k) =>
      expect(
        Math.abs(v - actual[i][k]),
        `Horizont ${x}/${y} in ${path}: ${actual[i]}`,
      ).toBeLessThanOrEqual(/(?:web|browser)\.pdf$/.test(path) ? 14 : 12),
    ),
  );
}

for (const withPhoto of [true, false]) {
  test(`Horizont cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "welle";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectHorizontCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Horizont cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Horizont-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain("cover.profession");
    expect(xml).toContain('w:ascii="Times New Roman"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      await expectHorizontCoverPaint(originalPdf, withPhoto);
      if (!withPhoto) expect(words[0]).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        await expectHorizontCoverPaint(rendered, withPhoto);

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectWarmCoverPaint(path: string, withPhoto: boolean, total = 1) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(total);
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    const at = (x: number, y: number) =>
      Array.from(
        ctx.getImageData(Math.round((x * 96) / 25.4), Math.round((y * 96) / 25.4), 1, 1).data,
      ).slice(0, 3);
    const paper = [255, 249, 239];
    for (const [x, y, rgb] of [
      [20, 28, [15, 118, 110]],
      [180, 25, [222, 154, 21]],
      [115, 215, paper],
      ...(withPhoto
        ? [
            [95, 105, [201, 72, 56]],
            [116, 106, [36, 107, 175]],
            [104, 130, [229, 197, 81]],
          ]
        : []),
    ] as [number, number, number[]][]) {
      const actual = at(x, y);
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - actual[k]),
          `Warm paint ${x}/${y} in ${path}: ${actual}`,
        ).toBeLessThanOrEqual(14),
      );
    }
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const px = (mm: number) => Math.round((mm * 96) / 25.4);
    let left = canvas.width,
      top = canvas.height,
      right = 0,
      bottom = 0,
      count = 0;
    const fillCounts = new Map<string, number>();
    for (let y = px(155); y < px(209); y++)
      for (let x = px(50); x < px(160); x++) {
        const idx = 4 * (y * canvas.width + x);
        const rgb = [data[idx], data[idx + 1], data[idx + 2]];
        if (rgb[0] < 230 || rgb[1] < 140 || rgb[1] > 215 || rgb[2] > 111) continue;
        const hex = rgb.join(",");
        fillCounts.set(hex, (fillCounts.get(hex) ?? 0) + 1);
        count++;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    expect(count, `orange starting-date badge in ${path}`).toBeGreaterThan(1000);
    const fill = [...fillCounts]
      .sort((a, b) => b[1] - a[1])[0][0]
      .split(",")
      .map(Number);
    return [left, top, right, bottom, ...fill];
  } finally {
    await task.destroy();
  }
}

for (const withPhoto of [true, false]) {
  test(`Warm cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "freundlich";
      project.cover.font = "sans";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    const browserBadge = await expectWarmCoverPaint(webPdf, withPhoto);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Warm cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Warm-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toMatch(/<w:i\b/);
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      const firstBadge = await expectWarmCoverPaint(originalPdf, withPhoto);
      firstBadge.forEach((v, i) =>
        expect(
          Math.abs(v - browserBadge[i]),
          `badge edge ${i}: ${firstBadge} / ${browserBadge}`,
        ).toBeLessThanOrEqual(i >= 4 ? 16 : 6),
      );
      if (!withPhoto)
        expect((await readPages(originalPdf))[0].replace(/\s+/g, "")).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        const badge = await expectWarmCoverPaint(rendered, withPhoto);
        badge.forEach((v, i) => expect(Math.abs(v - firstBadge[i])).toBeLessThanOrEqual(2));

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectMonoLuxeCoverPaint(path: string, photo: boolean, native = false, total = 1) {
  const checks: [number, number, number[]][] = [
    [40, 5, [23, 23, 23]],
    [103, 31.5, [149, 120, 76]],
    [103, 33.5, [248, 246, 241]],
    [45, 120, [248, 246, 241]],
    [75, 212, [248, 246, 241]],
    [25, 183.5, [191, 168, 131]],
    ...(photo
      ? ([
          [136, 91, [201, 72, 56]],
          [157, 91, [36, 107, 175]],
          [143, 113, [229, 197, 81]],
        ] as [number, number, number[]][])
      : []),
  ];
  const [actual] = await sampleHumanInteriorPaint(
    path,
    1,
    checks.map(([x, y]) => [x, y]),
    { first: 1, total },
  );
  checks.forEach(([x, y, rgb], i) =>
    rgb.forEach((v, j) =>
      expect(
        Math.abs(v - actual[i][j]),
        `Mono Luxe paint ${x}/${y} in ${path}: ${actual[i]}`,
      ).toBeLessThanOrEqual(13),
    ),
  );
  if (!native) return;
  const [items] = await readTextPages(path);
  return ["Lea", "Bewerbung um eine Lehrstelle", "Informatiker/in EFZ", "Lehrbeginn"].map(
    (text) => {
      const item = items.find((part) => part.str.includes(text));
      expect(item, `visible semantic cover line: ${text} in ${path}`).toBeDefined();
      return [(item!.transform[4] * 25.4) / 72, 297 - (item!.transform[5] * 25.4) / 72];
    },
  );
}

for (const withPhoto of [true, false]) {
  test(`Mono Luxe cover regular DOCX remains independent: ${withPhoto ? "photo" : "no photo"}`, async ({
    page,
  }, info) => {
    const sourceImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c94838";
      ctx.fillRect(0, 0, 80, 200);
      ctx.fillStyle = "#246baf";
      ctx.fillRect(80, 0, 80, 200);
      ctx.fillStyle = "#e5c551";
      ctx.fillRect(0, 140, 160, 60);
      return canvas.toDataURL("image/png");
    });
    await importNativeDossier(page, (project) => {
      project.cover.template = "monoLuxe";
      project.cover.font = "times";
      Object.assign(project.cover, { layout: {} });
      Object.assign(project.cover.data, {
        ort: withPhoto ? "" : "Biel",
        datum: withPhoto ? "" : "04.12.2026",
        showBetriebOnCover: false,
      });
      Object.assign(project.cover.data, { foto: withPhoto ? sourceImage : null });
      project.cv.design.template = "brief";
      project.letter.design.template = "warm";
    });
    await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const currentParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await currentParts();
    const button = page.getByRole("button", { name: "Download", exact: true });
    await button.click();
    const webPdfRequest = page.waitForEvent("download", { timeout: 35_000 });
    await page
      .locator("[data-editor-download-menu]")
      .getByRole("menuitem", { name: "PDF", exact: true })
      .click();
    const webPdf = info.outputPath("web.pdf");
    await (await webPdfRequest).saveAs(webPdf);
    await expectMonoLuxeCoverPaint(webPdf, withPhoto);
    const cover = page
      .locator('[data-dossier-document="cover"][data-cover-template="monoLuxe"]')
      .first();
    const previewHero = await cover.evaluate((root) => {
      const sheet = root.getBoundingClientRect();
      return ["name", "beruf", "lehrbeginn"].map((id) => {
        const block = root.querySelector(`[data-block-id="${id}"]`)!;
        const rect = block.getBoundingClientRect();
        const style = getComputedStyle(block.firstElementChild!);
        return {
          xMm: (210 * (rect.x - sheet.x)) / sheet.width,
          align: style.textAlign,
          font: style.fontFamily,
        };
      });
    });
    for (const row of previewHero) {
      expect(row.align).toBe("left");
      expect(row.font).toMatch(/^"?Times New Roman/);
    }
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeDisabled();
    const requested = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    const result = await requested.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext("cover").then(
          () => "no direct error",
          (e: unknown) => String(e),
        );
      });
      throw new Error(
        `Mono Luxe cover export: ${await menu.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(result.suggestedFilename()).toMatch(/^Titelblatt-.*\.docx$/);
    const source = info.outputPath("Mono-Luxe-cover.docx");
    await result.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    expect(tags).toContain("cover.beilagen");
    expect(xml).toContain('w:ascii="Times New Roman"');
    if (withPhoto) expect(tags).not.toContain("cover.ortDatum");
    else expect(tags).toContain("cover.ortDatum");
    if (!withPhoto) expect(tags).toContain("cover.photo.initials");
    expect(tags.every((tag) => tag.startsWith("cover."))).toBe(true);
    if (withPhoto) expect(xml).toContain('name="cover.photo"');
    expect(await currentParts()).toEqual(before);
    const fingerprint = await photoPixels(Buffer.from(sourceImage.split(",")[1], "base64"));
    if (!fingerprint) throw Error("Missing test photo");
    if (withPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
    if (testWriter) {
      const originalPdf = info.outputPath("source.pdf");
      await writer(source, originalPdf, "pdf");
      const words = await visibleWords(originalPdf);
      const firstHero = (await expectMonoLuxeCoverPaint(originalPdf, withPhoto, true))!;
      firstHero.forEach(([x], i) => {
        // Badge text has its own padding; its paint is checked separately on both PDFs.
        if (i !== 3)
          expect(
            Math.abs(x - previewHero[Math.min(1, i)].xMm),
            "left alignment persists",
          ).toBeLessThanOrEqual(1);
      });
      if (!withPhoto)
        expect((await readPages(originalPdf))[0].replace(/\s+/g, "")).toContain("04.12.2026");

      expect(words).toHaveLength(1);
      let prior = source;
      for (let index = 1; index <= 2; index++) {
        const saved = info.outputPath(`save-${index}.docx`);
        const rendered = info.outputPath(`save-${index}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, rendered, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(rendered)).toEqual(words);
        const savedHero = (await expectMonoLuxeCoverPaint(rendered, withPhoto, true))!;
        savedHero.forEach((xy, i) =>
          xy.forEach((v, k) => expect(Math.abs(v - firstHero[i][k])).toBeLessThanOrEqual(0.8)),
        );

        if (withPhoto) expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
        prior = saved;
      }
    }
  });
}

async function expectSerioesInteriorPaint(
  path: string,
  custom: boolean,
  isCv = false,
  range?: { start: number; end: number },
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    if (!isCv && !range) expect(doc.numPages).toBe(custom ? 2 : 1);
    for (let number = range?.start ?? 1; number <= (range?.end ?? doc.numPages); number++) {
      const page = await doc.getPage(number);
      const viewport = page.getViewport({ scale: 96 / 72 });
      expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
      expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as never, viewport }).promise;
      const ctx = canvas.getContext("2d");
      const samples: [number, number[]][] = [
        [2, custom ? [49, 89, 107] : [30, 58, 95]],
        [5, isCv ? [255, 255, 255] : [30, 58, 95]],
        [8, [255, 255, 255]],
        [295, custom ? [118, 67, 56] : [148, 163, 184]],
        [291, [255, 255, 255]],
      ];
      for (const [y, color] of samples) {
        const sample = ctx.getImageData(
          Math.round((50 * 96) / 25.4),
          Math.round((y * 96) / 25.4),
          1,
          1,
        ).data;
        color.forEach((v, i) =>
          expect(
            Math.abs(v - sample[i]),
            `Seriös interior page ${number} at ${y} mm in ${path}`,
          ).toBeLessThanOrEqual(14),
        );
      }
      if (isCv) continue;
      const rule = ctx.getImageData(
        Math.round((45 * 96) / 25.4),
        Math.floor((21.8 * 96) / 25.4),
        1,
        4,
      ).data;
      expect(
        Math.min(rule[0], rule[4], rule[8], rule[12]),
        `Seriös motif rule on page ${number} in ${path}`,
      ).toBeLessThan(249);
    }
  } finally {
    await task.destroy();
  }
}

const HUMAN_LETTER_PAINT_PROBES = [
  [50, 2],
  [171, 2],
  [200, 2],
  [110, 8],
  [195, 6],
  [8, 250],
  [20, 276],
  [73, 255],
  [50, 295],
  [82, 291],
];
const HUMAN_CV_PAINT_PROBES = [
  [50, 2],
  [171, 2],
  [200, 2],
  [110, 8],
  [206, 18],
  [176, 18],
  [7, 262],
  [20, 268],
  [75, 275],
  [50, 295],
  [82, 291],
];

async function sampleHumanInteriorPaint(
  path: string,
  pages: number,
  probes = HUMAN_LETTER_PAINT_PROBES,
  range?: { first: number; total: number },
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const pdf = await doc.promise;
    expect(pdf.numPages).toBe(range?.total ?? pages);
    const paint: number[][][] = [];
    const first = range?.first ?? 1;
    for (let index = first; index < first + pages; index++) {
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale: 96 / 72 });
      expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
      expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as never, viewport }).promise;
      const ctx = canvas.getContext("2d");
      paint.push(
        probes.map(([x, y]) =>
          Array.from(
            ctx.getImageData(Math.round((x * 96) / 25.4), Math.round((y * 96) / 25.4), 1, 1).data,
          ).slice(0, 3),
        ),
      );
    }
    return paint;
  } finally {
    await doc.destroy();
  }
}

async function expectHumanInteriorPaint(
  path: string,
  expected: number[][][],
  probes = HUMAN_LETTER_PAINT_PROBES,
  range?: { first: number; total: number },
) {
  const samples = await sampleHumanInteriorPaint(path, expected.length, probes, range);
  for (const [page, row] of samples.entries())
    for (const [point, rgb] of row.entries()) {
      for (const [channel, value] of rgb.entries()) {
        expect(
          Math.abs(value - expected[page][point][channel]),
          `Human page ${page + 1}, paint sample ${point} in ${path}: ${rgb} / ${expected[page][point]}`,
        ).toBeLessThanOrEqual(point === 1 || point === 2 ? 9 : 5);
      }
    }
}

async function expectEditorialInteriorPaint(
  path: string,
  long: boolean,
  cv = false,
  range?: { first: number; total: number; custom?: boolean },
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const doc = await task.promise;
    const pages = long ? 2 : 1;
    const first = range?.first ?? 1;
    const custom = range?.custom ?? long;
    expect(doc.numPages).toBe(range?.total ?? pages);
    for (let index = first; index < first + pages; index++) {
      const page = await doc.getPage(index);
      const viewport = page.getViewport({ scale: 144 / 72 });
      expect((viewport.width * 25.4) / 144).toBeCloseTo(210, 0);
      expect((viewport.height * 25.4) / 144).toBeCloseTo(297, 0);
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as never, viewport }).promise;
      const ctx = canvas.getContext("2d");
      const at = (x: number, y: number) => [
        ...ctx.getImageData(Math.round((x * 144) / 25.4), Math.round((y * 144) / 25.4), 1, 1).data,
      ];
      const paper = custom ? [255, 247, 236] : [245, 239, 228];
      for (const [x, y, rgb] of [
        [50, 2, custom ? [49, 89, 107] : [138, 106, 59]],
        [50, 295, custom ? [118, 67, 56] : [138, 106, 59]],
        [110, 8, paper],
        [82, 291, paper],
      ] as [number, number, number[]][]) {
        const actual = at(x, y);
        rgb.forEach((v, k) =>
          expect(
            Math.abs(v - actual[k]),
            `Editorial Letter ${index} ${x}/${y} in ${path}`,
          ).toBeLessThanOrEqual(6),
        );
      }
      const stroke = (cv ? [9.45, 9.55, 9.7, 9.8, 9.95, 10.1] : [9.75, 9.9, 10, 10.1, 10.25]).map(
        (y) => at(50, y)[0],
      );
      expect(Math.min(...stroke), `Editorial Letter frame ${index} in ${path}`).toBeLessThan(
        paper[0] - 10,
      );
    }
  } finally {
    await task.destroy();
  }
}

async function expectEdelLetterMarks(
  path: string,
  custom: boolean,
  range?: { first: number; total: number },
) {
  const samples = [
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((d) => [48, 21 + d]),
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((d) => [48, 24 + d]),
    ...[2.05, 2.3, 2.55, 2.8, 3.05, 3.3].map((y) => [105, y]),
    ...[291.75, 292, 292.25, 292.5, 292.75, 293].map((y) => [105, y]),
  ];
  const rows = await sampleHumanInteriorPaint(path, custom ? 2 : 1, samples, range);
  for (const line of rows) {
    const min = (start: number, end: number) =>
      Math.min(...line.slice(start, end).map((rgb) => rgb[2]));
    expect(min(0, 5), `Edel outer frame in ${path}`).toBeLessThan(220);
    expect(min(5, 10), `Edel inner frame in ${path}`).toBeLessThan(231);
    expect(min(10, 16), `Edel head seal in ${path}`).toBeLessThan(120);
    expect(min(16, 22), `Edel foot seal in ${path}`).toBeLessThan(120);
  }
}

const EDEL_DARK_PAINT_PROBES = [[105, 2], [5, 150], [50, 20], [170, 180], [100, 295]];

function edelDarkColors(custom: boolean) {
  return {
    bg: "#171716", sheet: "#171716", ink: "#f3eee5",
    accent: custom ? "#d9b979" : "#c7a35a",
  };
}

async function expectEdelDarkInteriorFrame(
  path: string, long: boolean, range?: { first: number; total: number },
) {
  const frame = [9, 12].flatMap((y) => [-0.5, -0.25, 0, 0.25, 0.5].map((offset) => [100, y + offset]));
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, [[50, 20], ...frame], range);
  for (const line of rows) {
    expect(line[0][0], `dark writing paper in ${path}`).toBeLessThan(53);
    expect(Math.max(...line.slice(1, 6).map((rgb) => rgb[0]))).toBeGreaterThan(line[0][0] + 10);
    expect(Math.max(...line.slice(6, 11).map((rgb) => rgb[0]))).toBeGreaterThan(line[0][0] + 17);
  }
}

async function expectNeonInteriorPaint(
  path: string, expected: number[][][], points: number[][], defaultMasthead: boolean,
  range?: { first: number; total: number },
) {
  const actual = await sampleHumanInteriorPaint(path, expected.length, points, range);
  for (const [page, row] of actual.entries())
    for (const [point, rgb] of row.entries())
      rgb.forEach((value, channel) => {
        // The 4 mm decorative masthead is sampled into native gradient strips.
        // The glow may round differently at a strip boundary; the surrounding
        // blooms, card, custom solid bands and footer have the tighter limit.
        const tolerance = defaultMasthead && point < 4 ? 14 : 8;
        expect(
          Math.abs(value - expected[page][point][channel]),
          `Neon page ${page + 1}, paint ${point} in ${path}: ${rgb} / ${expected[page][point]}`,
        ).toBeLessThanOrEqual(tolerance);
      });
}

const AURORA_LETTER_PAINT_PROBES = [
  [10, 2], [195, 2], [15, 8], [100, 8], [195, 8], [12, 30], [193, 53],
  [8, 60], [15, 150], [100, 291], [100, 292.65], [100, 295],
];

function auroraColors() {
  return { bg: "#ffffff", primary: "#0ea5e9", secondary: "#6d28d9", ink: "#111827" };
}

function neonLetterColors() {
  return { bg: "#0d0b2b", primary: "#e11d8f", secondary: "#7c3aed", ink: "#f8fafc" };
}

function studioColors() {
  return { bg: "#ffffff", primary: "#232b3a", accent: "#f5d547", ink: "#1f2937" };
}

function sonneColors() {
  return { bg: "#333333", primary: "#fbbf24", light: "#f7f5f0", ink: "#141414" };
}

function kolumneColors() {
  return { bg: "#fdfaf6", primary: "#8c3f28", secondary: "#e0bfa3", ink: "#2b211c" };
}

function blockigColors() {
  return { bg: "#f4f4f2", primary: "#1f2937", accent: "#f97316", ink: "#111111" };
}

function colorfulColors() {
  return { bg: "#fffdf7", primary: "#ef4444", secondary: "#3b82f6", tertiary: "#facc15", ink: "#161616" };
}

function studio3Colors() {
  return {
    bg: "#f7fbfa",
    primary: "#173d3a",
    secondary: "#5ec6b6",
    accent: "#e2a94b",
    ink: "#18302d",
  };
}

for (const template of [
  "brief",
  "serioes",
  "human",
  "klassisch",
  "freundlich",
  "monoLuxe",
  "edel",
  "welle",
  "pastell",
  "forestFlow",
  "edelDark",
  "studio3",
  "colorful",
  "blockig",
  "terracotta",
  "sonne",
  "studio",
  "neon",
  "aurora",
  "verlauf",
  "citrus",
  "edge",
  "glow",
  "horizon",
  "sunrise",
  "violetPulse",
  "studio2",
  "warm2",
  "warm3",
  "verlauf2",
  "verlauf3",
  "ledger",
  "prism",
  "orbit",
  "cove",
  "ribbon",
  "diagonal",
  "gallery",
] as const)
  for (const length of ["short", "long"] as const) {
    const label =
      template === "brief"
        ? "Brief"
        : template === "serioes"
          ? "Seriös"
          : template === "human"
            ? "Human"
            : template === "klassisch"
              ? "Editorial"
              : template === "monoLuxe"
                ? "Mono Luxe"
                : template === "edel"
                  ? "Edel"
                  : template === "welle"
                    ? "Horizont"
                    : template === "pastell"
                      ? "Rahmen"
                      : template === "forestFlow"
                        ? "Forest Flow"
                        : template === "edelDark"
                          ? "Edel Dark"
                          : template === "studio3"
                            ? "Studio 3"
                            : template === "colorful"
                              ? "Colorful"
                              : template === "blockig"
                                ? "Blockig"
                                : template === "terracotta"
                                  ? "Kolumne"
                                  : template === "sonne"
                                    ? "Sonne"
                                    : template === "studio"
                                      ? "Studio"
                                      : template === "neon"
                                        ? "Neon"
                                        : template === "aurora" ? "Aurora" : template === "verlauf" ? "Verlauf" : template === "citrus" ? "Citrus" : template === "edge" ? "Edge" : template === "glow" ? "Glow" : template === "horizon" ? "Horizon" : template === "sunrise" ? "Sunrise" : template === "violetPulse" ? "Violet Pulse" : template === "studio2" ? "Studio 2" : template === "warm2" ? "Warm 2" : template === "warm3" ? "Warm 3" : template === "verlauf2" ? "Verlauf 2" : template === "verlauf3" ? "Verlauf 3" : template === "ledger" ? "Ledger" : template === "prism" ? "Prism" : template === "orbit" ? "Orbit" : template === "cove" ? "Cove" : template === "ribbon" ? "Ribbon" : template === "diagonal" ? "Diagonal" : template === "gallery" ? "Gallery" : "Warm";
    test(`${label} letter regular DOCX stays in its own document: ${length}`, async ({
      page,
    }, info) => {
      const markers =
        length === "short"
          ? ["Kurztext"]
          : Array.from({ length: 8 }, (_, i) => `Abschnitt ${i + 1}`);
      const input = await importNativeDossier(page, (project) => {
        project.letter.design.template = template;
        Object.assign(project.letter.design, {
          font:
            template === "klassisch" ||
            template === "monoLuxe" ||
            template === "edel" ||
            template === "welle" ||
            template === "pastell" ||
            template === "edelDark"
              ? "times"
              : "sans",
          fontOverride:
            template === "klassisch" ||
            template === "monoLuxe" ||
            template === "edel" ||
            template === "welle" ||
            template === "pastell" ||
            template === "edelDark"
              ? "times"
              : "sans",
        });
        project.chrome.sync = false;
        project.chrome.letter.headerMode = "compact";
        project.chrome.letter.headerDifferentFirstPage = false;
        project.chrome.letter.footerMode = "compact";
        if (template === "serioes") {
          Object.assign(project.chrome.letter, { headerHeightMm: null });
          Object.assign(project.letter.design, {
            colors: { bg: "#ffffff", ink: "#1f2937", primary: "#1e3a5f", accent: "#94a3b8" },
          });
          if (length === "long") {
            Object.assign(project.chrome.letter, {
              headerBackgroundColor: "#31596b",
              footerBackgroundColor: "#764338",
            });
          }
        }
        if (template === "human") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fdf6f0", primary: "#9c5b3c", secondary: "#e7d3c4", ink: "#3b2a22" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          project.chrome.sync = length === "long";
          const chrome = project.chrome.sync ? project.chrome.shared : project.chrome.letter;
          Object.assign(chrome, {
            headerMode: "compact",
            headerHeightMm: null,
            headerDifferentFirstPage: false,
            footerMode: "compact",
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "klassisch") {
          Object.assign(project.letter.design, {
            colors: { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" },
            bgOpacity: length === "short" ? 1 : 0.8,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "welle") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fbf8f4", primary: "#243447", secondary: "#c08457", ink: "#1b232c" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "neon") {
          Object.assign(project.letter.design, {
            colors: neonLetterColors(), bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "aurora") {
          Object.assign(project.letter.design, {
            colors: auroraColors(), bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "verlauf") {
          Object.assign(project.letter.design, {
            colors: { bg: "#ffffff", primary: "#7f5af0", secondary: "#2cb67d", ink: "#ffffff" }, bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "horizon") {
          Object.assign(project.letter.design, {
            colors: { bg: "#f6f9ff", primary: "#11233f", secondary: "#2f6dff", accent: "#6fc3ff", ink: "#152033" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "sunrise") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fff8f2", primary: "#ff7a59", secondary: "#ffb27a", accent: "#f4c76a", ink: "#3a2a24" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "violetPulse") {
          Object.assign(project.letter.design, {
            colors: { bg: "#faf7ff", primary: "#4338ca", secondary: "#7c3aed", accent: "#d946ef", ink: "#1f1733" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "studio2") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fbfbf8", primary: "#202a3b", secondary: "#f2c84b", accent: "#e78a2f", ink: "#1b2430" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }

        if (template === "ledger" || template === "prism" || template === "orbit" || template === "cove" || template === "ribbon" || template === "diagonal" || template === "gallery") {
          const long = length === "long";
          Object.assign(project.letter.design, {
            colors: long
              ? { bg: "#fbf7ef", primary: "#284353", secondary: "#c49c79", accent: "#936237", ink: "#28323a" }
              : template === "prism"
                ? { bg: "#f5f7fc", primary: "#172554", secondary: "#2f66e6", accent: "#6f95f2", ink: "#18223a" }
                : template === "orbit"
                  ? { bg: "#f7f8fc", primary: "#24204f", secondary: "#625fe8", accent: "#8d8af0", ink: "#19182d" }
                  : template === "cove"
                    ? { bg: "#fff8f5", primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#111111" }
                    : template === "ribbon"
                      ? { bg: "#fafbf7", primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a" }
                      : template === "diagonal"
                        ? { bg: "#f8fafc", primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033" }
                        : template === "gallery"
                          ? { bg: "#fbf7f2", primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429" }
                          : { bg: "#f7f4ee", primary: "#1f2933", secondary: "#d8c9b2", accent: "#b56a43", ink: "#20262c" },
            bgOpacity: long ? 0.76 : 1, paperColor: long ? "#fbf7ef" : null,
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "verlauf2" || template === "verlauf3") {
          Object.assign(project.letter.design, {
            colors: template === "verlauf2"
              ? { bg: "#f5f9ff", primary: "#2447b8", secondary: "#35b7c8", accent: "#9be7e5", ink: "#203040" }
              : { bg: "#fff8f5", primary: "#7b315d", secondary: "#e77b52", accent: "#f4bb8a", ink: "#472237" },
            bgOpacity: length === "short" ? 1 : 0.75, paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "warm3") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fbf7ef", primary: "#1e6f68", secondary: "#e5a84f", accent: "#c86648", ink: "#24312e" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "warm2") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fffaf2", primary: "#0f766e", secondary: "#f3b24d", accent: "#d96c50", ink: "#16312d" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "glow") {
          Object.assign(project.letter.design, {
            colors: { bg: "#f7f9ff", primary: "#6d5dfb", secondary: "#7dd3fc", accent: "#4f46e5", ink: "#172033" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "edge") {
          Object.assign(project.letter.design, {
            colors: { bg: "#f7f7f4", primary: "#182433", secondary: "#4da3ff", accent: "#2f7de1", ink: "#18202a" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "citrus") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fffdf9", primary: "#fb7185", secondary: "#fbbf24", ink: "#3f1d2b" }, bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null, footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "studio") {
          Object.assign(project.letter.design, {
            colors: studioColors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "sonne") {
          Object.assign(project.letter.design, {
            colors: sonneColors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "terracotta") {
          Object.assign(project.letter.design, {
            colors: kolumneColors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#f6f9ff",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "blockig") {
          Object.assign(project.letter.design, {
            colors: blockigColors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#f6f9ff",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "colorful") {
          Object.assign(project.letter.design, {
            colors: colorfulColors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "studio3") {
          Object.assign(project.letter.design, {
            colors: studio3Colors(),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "forestFlow") {
          Object.assign(project.letter.design, {
            colors: {
              bg: "#f5f8f4",
              primary: "#1f4d43",
              secondary: "#2e8b7f",
              accent: "#9abf9c",
              ink: "#1d2b27",
            },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "pastell") {
          Object.assign(project.letter.design, {
            colors: {
              bg: "#fbfaf8",
              primary: "#4a4e69",
              secondary: "#e8e4de",
              ...(length === "long" ? { accent: "#dedbd5" } : {}),
              ink: "#22212b",
            },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "edelDark") {
          Object.assign(project.letter.design, {
            colors: edelDarkColors(length === "long"),
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#273341",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#715c32",
            footerBackgroundColor: length === "short" ? null : "#5a574f",
          });
        }
        if (template === "edel") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "monoLuxe") {
          Object.assign(project.letter.design, {
            colors: {
              bg: "#f8f6f1",
              primary: "#171717",
              secondary: "#b08d57",
              accent: "#8e6f42",
              ink: "#171717",
            },
            bgOpacity: length === "short" ? 1 : 0.75,
            paperColor: length === "short" ? null : "#fff7ec",
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (template === "freundlich") {
          Object.assign(project.letter.design, {
            colors: { bg: "#fff9ef", primary: "#0f766e", secondary: "#f59e0b", ink: "#0b1f24" },
            bgOpacity: length === "short" ? 1 : 0.75,
          });
          Object.assign(project.chrome.letter, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: length === "short" ? null : "#31596b",
            footerBackgroundColor: length === "short" ? null : "#764338",
          });
        }
        if (length === "long") {
          project.letter.data.empfaengerFirma = "";
          Object.assign(project.letter.data, {
            bodyMode: "unified-v1",
            anrede: "",
            gruss: "",
            unterschrift: "",
          });
        }
        project.letter.data.text = markers
          .map(
            (marker) =>
              `${marker}: ${"Bei diesem synthetischen Prüftext geht es um Planung, Dokumentation und Zusammenarbeit. ".repeat(length === "short" ? 1 : 5)}`,
          )
          .join("\n\n");
      });
      await page.goto("http://127.0.0.1:4173/anschreiben", { waitUntil: "networkidle" });
      await waitForNativeEditorSaved(page);
      const currentParts = () =>
        page.evaluate(() =>
          ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
            localStorage.getItem(key),
          ),
        );
      const before = await currentParts();
      let humanPalette: Awaited<ReturnType<typeof sampleHumanInteriorPaint>> | undefined;
      let warmPalette: typeof humanPalette;
      let monoPalette: typeof humanPalette;
      let edelPalette: typeof humanPalette;
      let edelDarkPalette: typeof humanPalette;
      let wellePalette: typeof humanPalette;
      let rahmenPalette: typeof humanPalette;
      let forestPalette: typeof humanPalette;
      let studio3Palette: typeof humanPalette;
      let colorfulPalette: typeof humanPalette;
      let blockigPalette: typeof humanPalette;
      let kolumnePalette: typeof humanPalette;
      let sonnePalette: typeof humanPalette;
      let studioPalette: typeof humanPalette;
      let neonPalette: typeof humanPalette;
      let auroraPalette: typeof humanPalette;
      let verlaufPalette: typeof humanPalette;
      let citrusPalette: typeof humanPalette;
      let edgePalette: typeof humanPalette;
      let glowPalette: typeof humanPalette;
      let horizonPalette: typeof humanPalette;
      let sunrisePalette: typeof humanPalette;
      let violetPulsePalette: typeof humanPalette;
      let studio2Palette: typeof humanPalette;
      let galleryLetterPaint: typeof humanPalette;
      const galleryLetterProbes = [[4, 1], [100, 2], [205, 6], [194, 8], [206, 85], [195, 130],
        [3, 47], [30, 43.5], [20, 39], [20, 47], [205, 47], [100, 295], [206, 295]];
      let diagonalLetterPaint: typeof humanPalette;
      // At y7 the diagonal crosses x11.7. Probe the flat fill and the
      // paper separately rather than comparing renderer anti-aliasing on the edge.
      const diagonalLetterProbes = [[4, 1], [105, 1], [207, 2], [4, 7], [8, 7], [23, 8],
        [206, 13], [21, 35], [195, 130], [187, 288], [207, 290], [100, 295]];
      let ribbonLetterPaint: typeof humanPalette;
      const ribbonLetterProbes = [[10, 2], [190, 2], [140, 5], [150, 7], [140, 9], [40, 16],
        [42, 19.6], [72, 20], [95, 19.6], [40, 23], [195, 130], [100, 294], [180, 294]];
      let coveLetterPaint: typeof humanPalette;
      const coveLetterProbes = [[10, 2], [205, 2], [140, 5], [195, 5], [140, 9], [195, 11],
        [175, 22], [151, 23], [20, 50], [200, 130], [100, 294], [180, 294]];
      let orbitLetterPaint: typeof humanPalette;
      const orbitLetterProbes = [[4, 1], [205, 1], [193, 1], [191, 13], [196, 13],
        [189.55, 32], [199, 32], [25, 50], [15, 130], [195, 130], [95, 282], [105, 296]];
      let prismLetterPaint: typeof humanPalette;
      const prismLetterProbes = [[4, 1], [202, 1], [25, 5], [151, 6], [173, 6],
        [204, 18], [25, 10], [187, 24], [15, 130], [195, 130], [95, 282], [105, 296]];
      let ledgerLetterPaint: typeof humanPalette;
      const ledgerLetterProbes = [[4, 1], [202, 1], [25, 5], [51, 6], [58, 6],
        [188, 7], [25, 10], [187, 12], [15, 130], [195, 130], [95, 282], [105, 296]];
      let ownVerlaufLetterPaint: typeof humanPalette;
      const verlaufLetterProbes = [[5, 2], [202, 2], [22, 5], [110, 6], [170, 7], [170, 11],
        [197, 11], [195, 19], [200, 120], [100, 290], [110, 295]];
      let warm3Palette: typeof humanPalette;
      const warm3Probes = [[5, 2], [200, 2], [80, 5], [170, 5], [110, 8.9],
        [180, 9], [180, 13], [180, 17], [200, 120], [100, 290], [110, 295]];
      let warm2Palette: typeof humanPalette;
      const warm2Probes = [[5, 2], [200, 2], [100, 5], [171, 5], [147, 8],
        [185, 8], [187, 12], [200, 120], [100, 290], [110, 295]];

      const studio2Probes = [[5, 2], [200, 2], [5, 14], [160, 14], [145, 20], [185, 20],
        [185, 35], [207, 43], [200, 120], [110, 295]];

      const violetPulseLetterProbes = [[5, 2], [200, 2], [100, 5], [160, 5], [186, 5], [206, 5],
        [190, 9], [200, 120], [105, 290], [110, 295]];

      const sunriseProbes = [[5, 2], [200, 2], [12, 7], [166, 7], [194, 13],
        [176, 13], [27, 17], [200, 120], [105, 290], [110, 295]];

      const horizonProbes = [[5, 2], [100, 2], [205, 2], [12, 7], [100, 7], [200, 7],
        [110, 20], [200, 120], [110, 295]];
      const glowProbes = [[5, 2.5], [110, 2.5], [150, 2.5], [176, 2.5], [206, 2.5],
        [110, 6], [200, 120], [110, 295]];
      const glowTraceProbes = [174, 176, 178, 180].flatMap(x => [1.05, 1.3, 1.55].map(y => [x, y]));
      const expectGlowLetterTrace = async (path: string) => {
        const rows = await sampleHumanInteriorPaint(path, length === "long" ? 2 : 1,
          [[176, 2.5], ...glowTraceProbes]);
        for (const row of rows) {
          const peak = Math.max(...row.slice(1).map(rgb => rgb[1]));
          if (length === "long") expect(peak).toBeLessThan(row[0][1] + 8);
          else expect(peak).toBeGreaterThan(row[0][1] + 30);
        }
      };
      const edgeProbes = [[3, 2], [7.6, 12], [25, 28.4], [40, 28.4], [45, 28.4], [110, 2],
        [200, 120], [110, 295], [3, 295], [7.6, 29.5]];
      const citrusProbes = [[5, 2], [150, 2], [177.5, 2], [181, 2], [195, 2], [5, 9], [195, 9], [5, 20], [20, 20],
        [199, 160], [105, 286], [105, 274], [105, 292], [15, 295], [198, 295]];
      const verlaufProbes = [[5, 1], [193, 2], [5, 9], [195, 9], [5, 20], [20, 20], [199, 160], [105, 286], [105, 274], [105, 292], [15, 295]];
      const neonProbes = [[20, 2], [100, 2], [175, 2], [205, 2], [5, 52], [5, 90], [5, 165], [208, 234], [17, 16], [150, 239], [100, 295]];
      const studioProbes = [[30, 2], [10, 8], [10, 39], [10, 46], [10, 245], [115, 292], [115, 295], [170, 216]];
      const sonneProbes = [[30, 2], [100, 12], [100, 23], [100, 25], [188, 26], [188, 31], [115, 292], [115, 295]];
      const kolumneProbes = [[32, 2], [8, 40], [8, 245], [120, 295], [120, 292], [24, 216]];
      const blockigProbes = [[32, 2], [10, 40], [10, 245], [120, 295], [120, 292], [25, 216]];
      const colorfulProbes = [[32, 2], [175, 10], [175, 14], [120, 295], [120, 292], [10, 216]];
      const studio3Probes = [[40, 2], [175, 10], [175, 20], [175, 23], [120, 295], [10, 216]];
      const forestProbes = [
        [4, 2],
        [11.5, 8],
        [20, 23],
        [31, 32.5], // The line crosses the sender; its x31 segment is clear on both pages.
        [110, 2],
        [120, 295],
        [4, 295],
        [110, 273],
      ];
      const rahmenProbes = [
        [50, 1.5],
        [105, 25.5],
        [110, 27],
        [70, 20],
        [80, 290],
        [50, 295],
        [12, 150],
      ];
      const welleProbes = [
        [30, 1.5],
        [85, 2],
        [193, 1.5],
        [95, 0.4],
        [90, 18],
        [85, 273],
        [105, 295],
      ];
      const edelProbes = [
        [50, 1.5],
        [50, 7],
        [50, 160],
        [50, 290],
        [50, 295],
      ];
      const monoProbes = [
        [90, 1.5],
        [12, 7],
        [100, 13.3],
        [100, 8.8],
        [12, 13.3],
        [29, 15],
        [100, 24.8],
        [12, 24.8],
        [80, 205],
        [45, 289.2],
        [50, 295],
      ];
      const warmProbes = [
        [112, 2],
        [112, 10],
        [112, 24],
        [112, 51],
        [112, 54],
        [195, 24],
        [50, 295],
        [50, 291],
      ];
      if (template !== "brief") {
        const button = page.getByRole("button", { name: "Download", exact: true });
        await button.click();
        const pdfRequest = page.waitForEvent("download", { timeout: 35000 });
        await page
          .locator("[data-editor-download-menu]")
          .getByRole("menuitem", { name: "PDF", exact: true })
          .click();
        const webPdf = info.outputPath("letter-web.pdf");
        await (await pdfRequest).saveAs(webPdf);
        if (template === "gallery") {
          galleryLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, galleryLetterProbes);
          for (const paint of galleryLetterPaint) {
            expect(paint[3][0] - paint[2][0]).toBeGreaterThan(125);
            expect(paint[8][2] - paint[9][2]).toBeGreaterThan(25);
            if (length === "short") expect(paint[9][0] - paint[10][0]).toBeGreaterThan(22);
          }
        }
        if (template === "diagonal") {
          diagonalLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, diagonalLetterProbes);
          for (const paint of diagonalLetterPaint) {
            expect(paint[5][0] - paint[3][0]).toBeGreaterThan(130);
            if (length === "short") {
              expect(paint[1][0] - paint[2][0]).toBeGreaterThan(150);
              expect(paint[11][0] - paint[10][0]).toBeGreaterThan(130);
            }
          }
        }
        if (template === "ribbon") {
          ribbonLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, ribbonLetterProbes);
          for (const paint of ribbonLetterPaint) {
            expect(paint[4][0] - paint[3][0]).toBeGreaterThan(130);
            expect(paint[8][1] - paint[6][1]).toBeGreaterThan(30);
            expect(paint[9][1] - paint[7][1]).toBeGreaterThan(30);
          }
        }
        if (template === "cove") {
          coveLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, coveLetterProbes);
          for (const paint of coveLetterPaint) {
            expect(paint[4][0] - paint[2][0]).toBeGreaterThan(110);
            expect(paint[7][1] - paint[6][1]).toBeGreaterThan(35);
            if (length === "short") expect(paint[11][0] - paint[10][0]).toBeGreaterThan(110);
          }
        }
        if (template === "orbit") {
          orbitLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, orbitLetterProbes);
          for (const paint of orbitLetterPaint) {
            expect(paint[4][0] - paint[3][0]).toBeGreaterThan(10);
            expect(paint[10][0] - paint[11][0]).toBeGreaterThan(90);
            if (length === "short") expect(paint[1][2] - paint[0][2]).toBeGreaterThan(18);
          }
        }
        if (template === "prism") {
          prismLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, prismLetterProbes);
          for (const paint of prismLetterPaint) {
            expect(paint[6][0] - paint[2][0]).toBeGreaterThan(120);
            expect(paint[7][0] - paint[5][0]).toBeGreaterThan(30);
            if (length === "short") expect(paint[1][2] - paint[0][2]).toBeGreaterThan(110);
          }
        }
        if (template === "ledger") {
          ledgerLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, ledgerLetterProbes);
          for (const paint of ledgerLetterPaint) {
            expect(paint[2][0] - paint[4][0]).toBeGreaterThan(140);
            expect(paint[6][0] - paint[2][0]).toBeGreaterThan(20);
            expect(paint[10][0] - paint[11][0]).toBeGreaterThan(55);
          }
        }
        if (template === "verlauf2" || template === "verlauf3") {
          ownVerlaufLetterPaint = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, verlaufLetterProbes);
          for (const color of ownVerlaufLetterPaint) {
            expect(Math.abs(color[0][1] - color[1][1])).toBeLessThan(7);
            expect(color[4][1] - color[2][1]).toBeGreaterThan(template === "verlauf2" ? 50 : 36);
            expect(Math.max(...color[5].map((v, i) => Math.abs(v - color[6][i])))).toBeGreaterThan(12);
            expect(Math.max(...color[5].map((v, i) => Math.abs(v - color[10][i])))).toBeGreaterThan(30);
          }
        }
        if (template === "warm3") {
          warm3Palette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, warm3Probes);
          for (const paint of warm3Palette) {
            expect(Math.abs(paint[0][1] - paint[1][1])).toBeLessThan(7);
            expect(paint[2][0]).toBeLessThan(70);
            expect(paint[3][0]).toBeLessThan(70);
            expect(paint[4][0]).toBeGreaterThan(239);
            expect(paint[5][2]).toBeLessThan(130);
            expect(paint[6][2]).toBeLessThan(130);
            expect(paint[7][0]).toBeGreaterThan(239);
            expect(paint[10][2]).toBeLessThan(90);
          }
        }
        if (template === "warm2") {
          warm2Palette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, warm2Probes);
          for (const paint of warm2Palette) {
            expect(Math.abs(paint[0][1] - paint[1][1])).toBeLessThan(7);
            expect(paint[2][0]).toBeLessThan(105);
            expect(paint[3][0]).toBeGreaterThan(180);
            expect(paint[4][0]).toBeGreaterThan(238);
            expect(paint[5][2]).toBeLessThan(132);
            expect(paint[6][0]).toBeGreaterThan(238);
            expect(paint[9][2]).toBeLessThan(length === "long" ? 70 : 100);
          }
        }
        if (template === "studio2") {
          studio2Palette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, studio2Probes);
          for (const paint of studio2Palette) {
            expect(paint[0][0]).toBeLessThan(60);
            expect(paint[1][0]).toBeLessThan(60);
            expect(paint[4][0]).toBeLessThan(60);
            expect(paint[5][0]).toBeGreaterThan(170);
            expect(paint[6][2]).toBeLessThan(130);
            expect(paint[7][0]).toBeGreaterThan(235);
            expect(paint[9][0]).toBeGreaterThan(235);
          }
        }
        if (template === "violetPulse") {
          violetPulsePalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, violetPulseLetterProbes);
          for (const paint of violetPulsePalette) {
            expect(Math.abs(paint[0][1] - paint[1][1])).toBeLessThan(8);
            expect(paint[2][0]).toBeGreaterThan(235);
            expect(paint[3][0]).toBeLessThan(140);
            expect(paint[5][0]).toBeGreaterThan(paint[3][0] + 7);
            expect(paint[6][0]).toBeGreaterThan(235);
            expect(length === "long" ? paint[9][2] < 75 : paint[9][2] > 225).toBe(true);
          }
        }
        if (template === "sunrise") {
          sunrisePalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, sunriseProbes);
          for (const paint of sunrisePalette) {
            expect(Math.abs(paint[0][1] - paint[1][1])).toBeLessThan(8);
            expect(paint[3][1]).toBeGreaterThan(paint[2][1] + 30);
            expect(paint[4][2]).toBeLessThan(paint[5][2] - 18);
            expect(paint[8][0]).toBeGreaterThan(240);
            expect(paint[9][2]).toBeLessThan(length === "long" ? 72 : 120);
          }
        }
        if (template === "horizon") {
          horizonPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, horizonProbes);
          for (const paint of horizonPalette) {
            expect(Math.abs(paint[0][2] - paint[2][2])).toBeLessThan(8);
            expect(paint[5][2]).toBeGreaterThan(paint[3][2] + 130);
            expect(paint[8][0]).toBeGreaterThan(239);
          }
        }
        if (template === "glow") {
          glowPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, glowProbes);
          await expectGlowLetterTrace(webPdf);
          for (const paint of glowPalette) {
            if (length === "short") expect(paint[4][1]).toBeGreaterThan(paint[0][1] + 24);
            expect(paint[7][0]).toBeGreaterThan(239);
          }
        }
        if (template === "edge") {
          edgePalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, edgeProbes);
          for (const paint of edgePalette) {
            expect(paint[0][2]).toBeLessThan(70);
            expect(paint[1][2]).toBeGreaterThan(230);
            expect(paint[3][0]).toBeLessThan(120);
            expect(paint[4][0]).toBeGreaterThan(240);
            expect(paint[5][0]).toBeGreaterThan(240);
            expect(paint[7][0]).toBeGreaterThan(240);
            expect(paint[8][2]).toBeLessThan(70);
          }
        }
        if (template === "citrus") {
          citrusPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, citrusProbes);
          for (const paint of citrusPalette) {
            expect(paint[2][1]).toBeGreaterThan(paint[3][1] + 33);
            expect(paint[8][1]).toBeGreaterThan(230);
            expect(paint[11][1]).toBeGreaterThan(230);
            if (length === "short") expect(paint[13][1]).toBeGreaterThan(paint[14][1] + 55);
          }
        }
        if (template === "verlauf") {
          verlaufPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, verlaufProbes);
          for (const paint of verlaufPalette) {
            expect(paint[2][2]).toBeGreaterThan(paint[6][2] + 35);
            expect(paint[5][0]).toBeGreaterThan(240);
            expect(paint[8][0]).toBeGreaterThan(240);
          }
        }
        if (template === "aurora") {
          auroraPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, AURORA_LETTER_PAINT_PROBES);
          for (const paint of auroraPalette) {
            expect(paint[2][1]).toBeGreaterThan(paint[4][1] + 55);
            expect(paint[7][0]).toBeGreaterThan(240);
            expect(paint[11][0]).toBeLessThan(130);
          }
          expect(auroraPalette[0][6][1]).toBeLessThan(100);
          if (length === "long") expect(auroraPalette[1][6][1]).toBeGreaterThan(230);
        }
        if (template === "serioes") await expectSerioesInteriorPaint(webPdf, length === "long");
        else if (template === "welle") {
          wellePalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            welleProbes,
          );
        } else if (template === "neon") {
          neonPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, neonProbes);
          for (const paint of neonPalette) {
            expect(paint[4][0]).toBeGreaterThan(paint[4][1] + 70);
            expect(paint[7][2]).toBeGreaterThan(paint[7][0] + 40);
            expect(paint[8][1]).toBeGreaterThan(225);
            expect(paint[9][0]).toBeGreaterThan(225);
            if (length === "short") {
              expect(paint[2][2]).toBeGreaterThan(paint[2][0] + 40);
              expect(paint[2][2]).toBeGreaterThan(paint[0][2] + 80);
            }
          }
        } else if (template === "studio") {
          studioPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, studioProbes);
          for (const paint of studioPalette) {
            expect(paint[1][0]).toBeLessThan(55);
            expect(paint[2][0]).toBeGreaterThan(length === "short" ? 225 : 170);
            expect(paint[3][1]).toBeLessThan(65);
            expect(paint[5][1]).toBeGreaterThan(230);
            expect(paint[7][1]).toBeGreaterThan(230);
          }
        } else if (template === "sonne") {
          sonnePalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1, sonneProbes);
          for (const paint of sonnePalette) {
            expect(paint[1][0]).toBeGreaterThan(230);
            expect(paint[1][1]).toBeLessThan(210);
            expect(paint[2][1]).toBeLessThan(210);
            expect(paint[3][1]).toBeGreaterThan(235);
            expect(paint[4][2]).toBeLessThan(paint[5][2] - 15);
            expect(paint[7][1]).toBeLessThan(115);
          }
        } else if (template === "terracotta") {
          kolumnePalette = await sampleHumanInteriorPaint(
            webPdf, length === "long" ? 2 : 1, kolumneProbes,
          );
          for (const paint of kolumnePalette) {
            expect(paint[1][0]).toBeGreaterThan(125);
            expect(paint[1][1]).toBeLessThan(80);
            expect(paint[2][1]).toBeLessThan(80);
            expect(paint[0][1]).toBeGreaterThan(225);
            expect(paint[3][1]).toBeGreaterThan(225);
            expect(paint[5][1]).toBeGreaterThan(225);
          }
        } else if (template === "blockig") {
          blockigPalette = await sampleHumanInteriorPaint(
            webPdf, length === "long" ? 2 : 1, blockigProbes,
          );
          for (const paint of blockigPalette) {
            expect(paint[1][0]).toBeLessThan(47);
            expect(paint[2][2]).toBeLessThan(70);
            expect(paint[4][1]).toBeGreaterThan(225);
            expect(paint[5][1]).toBeGreaterThan(225);
            expect(paint[3][0]).toBeGreaterThan(length === "short" ? 225 : 95);
          }
        } else if (template === "colorful") {
          colorfulPalette = await sampleHumanInteriorPaint(
            webPdf, length === "long" ? 2 : 1, colorfulProbes,
          );
          for (const paint of colorfulPalette) {
            expect(paint[1][0]).toBeGreaterThan(225);
            expect(paint[1][1]).toBeLessThan(90);
            expect(paint[2][1]).toBeGreaterThan(230);
            expect(paint[4][1]).toBeGreaterThan(230);
            expect(paint[3][2]).toBeGreaterThan(length === "short" ? 225 : 35);
          }
        } else if (template === "studio3") {
          studio3Palette = await sampleHumanInteriorPaint(
            webPdf, length === "long" ? 2 : 1, studio3Probes,
          );
          for (const paint of studio3Palette) {
            expect(paint[0][1]).toBeLessThan(80);
            expect(paint[1][1]).toBeGreaterThan(130);
            expect(paint[2][1]).toBeGreaterThan(130);
            expect(paint[3][1]).toBeGreaterThan(230);
            expect(paint[4][1]).toBeGreaterThan(230);
          }
        } else if (template === "forestFlow") {
          forestPalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            forestProbes,
          );
          for (const paint of forestPalette) {
            expect(paint[0][1]).toBeLessThan(85);
            expect(paint[6][1]).toBeLessThan(85);
            expect(paint[4][1]).toBeGreaterThan(230);
            expect(paint[5][1]).toBeGreaterThan(230);
            expect(paint[2][1]).toBeLessThan(paint[4][1] - 6);
            expect(paint[3][1]).toBeLessThan(paint[4][1] - 28);
          }
        } else if (template === "pastell") {
          rahmenPalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            rahmenProbes,
          );
          for (const samples of rahmenPalette) {
            expect(samples[1][1]).toBeLessThan(samples[3][1] - 5);
            expect(samples[2][1]).toBeLessThan(samples[3][1] - 5);
          }
        } else if (template === "edelDark") {
          edelDarkPalette = await sampleHumanInteriorPaint(
            webPdf, length === "long" ? 2 : 1, EDEL_DARK_PAINT_PROBES,
          );
          await expectEdelDarkInteriorFrame(webPdf, length === "long");
        } else if (template === "edel") {
          edelPalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            edelProbes,
          );
          await expectEdelLetterMarks(webPdf, length === "long");
        } else if (template === "monoLuxe") {
          monoPalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            monoProbes,
          );
        } else if (template === "freundlich") {
          warmPalette = await sampleHumanInteriorPaint(
            webPdf,
            length === "long" ? 2 : 1,
            warmProbes,
          );
          expect(warmPalette[0][3][0]).toBeLessThan(40);
          expect(warmPalette[0][4][0]).toBeGreaterThan(230);
          expect(warmPalette[0][5][0]).toBeGreaterThan(100);
          if (length === "long") expect(warmPalette[1][2][0]).toBeGreaterThan(230);
        } else if (template === "klassisch")
          await expectEditorialInteriorPaint(webPdf, length === "long");
        else if (template === "human") {
          humanPalette = await sampleHumanInteriorPaint(webPdf, length === "long" ? 2 : 1);
          for (const samples of humanPalette) {
            expect(samples[0][0]).toBeGreaterThan(length === "short" ? 140 : 40);
            expect(samples[3][1]).toBeGreaterThan(220);
            expect(samples[5][1]).toBeLessThan(samples[3][1] - 5);
            expect(samples[6][1]).toBeLessThan(samples[3][1] - 5);
          }
        }
      }
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const menu = page.locator("[data-editor-download-menu]");
      const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
      await expect(docx).toBeEnabled();
      await expect(
        menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true }),
      ).toBeDisabled();
      const requested = page.waitForEvent("download", { timeout: 20_000 });
      await docx.click();
      const result = await requested.catch(async (error: unknown) => {
        const cause = await page.evaluate(async () => {
          const path = "/src/lib/dossier-docx-next-export.ts";
          const { createSavedDossierDocxNext } = await import(path);
          return createSavedDossierDocxNext("letter").then(
            () => "no direct error",
            (e: unknown) => String(e),
          );
        });
        throw Error(
          `${label} letter export: ${await menu.textContent()} (${String(error)}; ${cause})`,
        );
      });
      expect(result.suggestedFilename()).toMatch(/^Motivationsschreiben-.*\.docx$/);
      const source = info.outputPath(`${template}-letter.docx`);
      await result.saveAs(source);
      const xml = await readDocxDocument(source);
      if (
        template === "klassisch" ||
        template === "monoLuxe" ||
        template === "edel" ||
        template === "welle" ||
        template === "pastell" ||
        template === "edelDark"
      )
        expect(xml).toContain('w:ascii="Times New Roman"');
      if (template === "forestFlow" || template === "studio3" || template === "colorful" || template === "blockig" || template === "terracotta" || template === "sonne" || template === "studio" || template === "neon" || template === "aurora" || template === "verlauf" || template === "citrus" || template === "edge" || template === "glow" || template === "horizon" || template === "sunrise" || template === "violetPulse" || template === "studio2" || template === "warm2" || template === "warm3" || template === "verlauf2" || template === "verlauf3") expect(xml).toContain('w:ascii="Arial"');
      if (template === "edelDark" && length === "short") expect(xml).toContain('w:color w:val="F3EEE5"');
      const tags = fieldTags(xml);
      const readWarmSenderFields = (path: string) => {
        const files = execFileSync("unzip", ["-Z1", path], { encoding: "utf8" })
          .split("\n")
          .filter((name) => /^word\/[^/]*header[^/]*\.xml$/.test(name));
        return files
          .flatMap((name) => {
            const content = execFileSync("unzip", ["-p", path, name], {
              encoding: "utf8",
              maxBuffer: 2 * 1024 * 1024,
            });
            // Writer saves both the native drawing and a fallback for the
            // same text frame. Test only the active OOXML choice.
            const active = content.replace(
              /<mc:AlternateContent\b[^>]*>([\s\S]*?)<\/mc:AlternateContent>/g,
              (all, body: string) =>
                body.match(/<mc:Choice\b[^>]*>([\s\S]*?)<\/mc:Choice>/)?.[1] ?? all,
            );
            return fieldTags(active);
          })
          .filter((id) => id.startsWith("letter.sender."))
          .sort();
      };
      const warmSender = template === "freundlich" ? readWarmSenderFields(source) : undefined;
      const expectWarmSenderGeometry = async (path: string, previous?: number[]) => {
        const visible = await readTextPages(path);
        const distance = (y: number) => 297 - (y * 25.4) / 72;
        const list = [
          input.letter.data.absenderName,
          input.letter.data.absenderAdresse,
          input.letter.data.absenderPlzOrt,
          input.letter.data.absenderTelefon,
          input.letter.data.absenderEmail,
        ];
        const inCap = visible[0].filter((item) => distance(item.transform[5]) < 52);
        const positions = list.map((text) => {
          const item = inCap.find((item) => item.str.includes(text));
          expect(item, `sender line in first cap: ${text}`).toBeDefined();
          return distance(item!.transform[5]);
        });
        expect(positions[0]).toBeGreaterThan(12);
        expect(positions[0]).toBeLessThan(27);
        for (let i = 1; i < positions.length; i++)
          expect(positions[i] - positions[i - 1]).toBeGreaterThan(1);
        if (previous)
          positions.forEach((value, index) =>
            expect(Math.abs(value - previous[index])).toBeLessThanOrEqual(0.6),
          );
        expect(
          visible
            .slice(1)
            .flat()
            .some((item) => item.str.includes(list[4])),
        ).toBe(false);
        return positions;
      };
      if (warmSender) {
        expect(warmSender).toContain("letter.sender.name");
        expect(warmSender).toHaveLength(5);
        expect(tags.some((id) => id.startsWith("letter.sender."))).toBe(false);
      }
      expect(tags).toContain("letter.subject");
      expect(xml).toContain(input.letter.data.betreff);
      for (const marker of markers) expect(xml).toContain(marker);
      const first = length === "short" ? "letter.recipient.company" : "letter.recipient.name";
      expect(tags.filter((id) => id === first)).toHaveLength(1);
      expect(tags.every((tag) => tag.startsWith("letter."))).toBe(true);
      expect(await currentParts()).toEqual(before);
      if (template === "human" && length === "short") {
        expect(xml).toContain(input.letter.data.anrede);
        expect(xml).toContain(input.letter.data.gruss);
        expect(xml).toContain(input.letter.data.unterschrift);
      }
      if (testWriter) {
        const initial = info.outputPath("source.pdf");
        await writer(source, initial, "pdf");
        const words = await visibleWords(initial);
        if (template === "serioes") await expectSerioesInteriorPaint(initial, length === "long");
        expect(words).toHaveLength(length === "short" ? 1 : 2);
        let senderGeometry: number[] | undefined;
        if (warmPalette) {
          await expectHumanInteriorPaint(initial, warmPalette, warmProbes);
          senderGeometry = await expectWarmSenderGeometry(initial);
        }
        if (edelPalette) {
          await expectHumanInteriorPaint(initial, edelPalette, edelProbes);
          await expectEdelLetterMarks(initial, length === "long");
        }
        if (wellePalette) await expectHumanInteriorPaint(initial, wellePalette, welleProbes);
        if (edelDarkPalette) {
          await expectHumanInteriorPaint(initial, edelDarkPalette, EDEL_DARK_PAINT_PROBES);
          await expectEdelDarkInteriorFrame(initial, length === "long");
        }
        if (rahmenPalette) await expectHumanInteriorPaint(initial, rahmenPalette, rahmenProbes);
        if (forestPalette) await expectHumanInteriorPaint(initial, forestPalette, forestProbes);
        if (studio3Palette) await expectHumanInteriorPaint(initial, studio3Palette, studio3Probes);
        if (colorfulPalette) await expectHumanInteriorPaint(initial, colorfulPalette, colorfulProbes);
        if (blockigPalette) await expectHumanInteriorPaint(initial, blockigPalette, blockigProbes);
        if (kolumnePalette) await expectHumanInteriorPaint(initial, kolumnePalette, kolumneProbes);
        if (sonnePalette) await expectHumanInteriorPaint(initial, sonnePalette, sonneProbes);
        if (studioPalette) await expectHumanInteriorPaint(initial, studioPalette, studioProbes);
        if (neonPalette) await expectNeonInteriorPaint(initial, neonPalette, neonProbes, length === "short");
        if (auroraPalette) await expectHumanInteriorPaint(initial, auroraPalette, AURORA_LETTER_PAINT_PROBES);
        if (citrusPalette) await expectHumanInteriorPaint(initial, citrusPalette, citrusProbes);
        if (edgePalette) await expectHumanInteriorPaint(initial, edgePalette, edgeProbes);
        if (horizonPalette) await expectHumanInteriorPaint(initial, horizonPalette, horizonProbes);
        if (sunrisePalette) await expectHumanInteriorPaint(initial, sunrisePalette, sunriseProbes);
        if (violetPulsePalette) await expectHumanInteriorPaint(initial, violetPulsePalette, violetPulseLetterProbes);
        if (studio2Palette) await expectHumanInteriorPaint(initial, studio2Palette, studio2Probes);
        if (warm2Palette) await expectHumanInteriorPaint(initial, warm2Palette, warm2Probes);        if (warm3Palette) await expectHumanInteriorPaint(initial, warm3Palette, warm3Probes);
        if (orbitLetterPaint) await expectHumanInteriorPaint(initial, orbitLetterPaint, orbitLetterProbes);
        if (coveLetterPaint) await expectHumanInteriorPaint(initial, coveLetterPaint, coveLetterProbes);
        if (ribbonLetterPaint) await expectHumanInteriorPaint(initial, ribbonLetterPaint, ribbonLetterProbes);
        if (diagonalLetterPaint) await expectHumanInteriorPaint(initial, diagonalLetterPaint, diagonalLetterProbes);
        if (galleryLetterPaint) await expectHumanInteriorPaint(initial, galleryLetterPaint, galleryLetterProbes);
        if (prismLetterPaint) await expectHumanInteriorPaint(initial, prismLetterPaint, prismLetterProbes);
        if (ledgerLetterPaint) await expectHumanInteriorPaint(initial, ledgerLetterPaint, ledgerLetterProbes);
        if (ownVerlaufLetterPaint) await expectHumanInteriorPaint(initial, ownVerlaufLetterPaint, verlaufLetterProbes);
        if (glowPalette) {
          await expectHumanInteriorPaint(initial, glowPalette, glowProbes);
          await expectGlowLetterTrace(initial);
        }
        if (verlaufPalette) await expectHumanInteriorPaint(initial, verlaufPalette, verlaufProbes);
        if (monoPalette) await expectHumanInteriorPaint(initial, monoPalette, monoProbes);
        if (humanPalette) await expectHumanInteriorPaint(initial, humanPalette);
        if (template === "klassisch")
          await expectEditorialInteriorPaint(initial, length === "long");
        let prior = source;
        for (let index = 1; index <= 2; index++) {
          const saved = info.outputPath(`save-${index}.docx`);
          const pdf = info.outputPath(`save-${index}.pdf`);
          await writer(prior, saved, "docx");
          await writer(saved, pdf, "pdf");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          expect(await visibleWords(pdf)).toEqual(words);
          if (template === "serioes") await expectSerioesInteriorPaint(pdf, length === "long");
          if (warmPalette) {
            await expectHumanInteriorPaint(pdf, warmPalette, warmProbes);
            expect(readWarmSenderFields(saved)).toEqual(warmSender!);
            await expectWarmSenderGeometry(pdf, senderGeometry);
          }
          if (edelPalette) {
            await expectHumanInteriorPaint(pdf, edelPalette, edelProbes);
            await expectEdelLetterMarks(pdf, length === "long");
          }
          if (wellePalette) await expectHumanInteriorPaint(pdf, wellePalette, welleProbes);
          if (edelDarkPalette) {
            await expectHumanInteriorPaint(pdf, edelDarkPalette, EDEL_DARK_PAINT_PROBES);
            await expectEdelDarkInteriorFrame(pdf, length === "long");
          }
          if (rahmenPalette) await expectHumanInteriorPaint(pdf, rahmenPalette, rahmenProbes);
          if (forestPalette) await expectHumanInteriorPaint(pdf, forestPalette, forestProbes);
          if (studio3Palette) await expectHumanInteriorPaint(pdf, studio3Palette, studio3Probes);
          if (colorfulPalette) await expectHumanInteriorPaint(pdf, colorfulPalette, colorfulProbes);
          if (blockigPalette) await expectHumanInteriorPaint(pdf, blockigPalette, blockigProbes);
          if (kolumnePalette) await expectHumanInteriorPaint(pdf, kolumnePalette, kolumneProbes);
          if (sonnePalette) await expectHumanInteriorPaint(pdf, sonnePalette, sonneProbes);
          if (studioPalette) await expectHumanInteriorPaint(pdf, studioPalette, studioProbes);
          if (neonPalette) await expectNeonInteriorPaint(pdf, neonPalette, neonProbes, length === "short");
          if (auroraPalette) await expectHumanInteriorPaint(pdf, auroraPalette, AURORA_LETTER_PAINT_PROBES);
          if (citrusPalette) await expectHumanInteriorPaint(pdf, citrusPalette, citrusProbes);
          if (edgePalette) await expectHumanInteriorPaint(pdf, edgePalette, edgeProbes);
          if (horizonPalette) await expectHumanInteriorPaint(pdf, horizonPalette, horizonProbes);
          if (sunrisePalette) await expectHumanInteriorPaint(pdf, sunrisePalette, sunriseProbes);
          if (violetPulsePalette) await expectHumanInteriorPaint(pdf, violetPulsePalette, violetPulseLetterProbes);
          if (studio2Palette) await expectHumanInteriorPaint(pdf, studio2Palette, studio2Probes);
          if (warm2Palette) await expectHumanInteriorPaint(pdf, warm2Palette, warm2Probes);          if (warm3Palette) await expectHumanInteriorPaint(pdf, warm3Palette, warm3Probes);
          if (orbitLetterPaint) await expectHumanInteriorPaint(pdf, orbitLetterPaint, orbitLetterProbes);
          if (coveLetterPaint) await expectHumanInteriorPaint(pdf, coveLetterPaint, coveLetterProbes);
          if (ribbonLetterPaint) await expectHumanInteriorPaint(pdf, ribbonLetterPaint, ribbonLetterProbes);
          if (diagonalLetterPaint) await expectHumanInteriorPaint(pdf, diagonalLetterPaint, diagonalLetterProbes);
          if (galleryLetterPaint) await expectHumanInteriorPaint(pdf, galleryLetterPaint, galleryLetterProbes);
          if (prismLetterPaint) await expectHumanInteriorPaint(pdf, prismLetterPaint, prismLetterProbes);
          if (ledgerLetterPaint) await expectHumanInteriorPaint(pdf, ledgerLetterPaint, ledgerLetterProbes);
          if (ownVerlaufLetterPaint) await expectHumanInteriorPaint(pdf, ownVerlaufLetterPaint, verlaufLetterProbes);
          if (glowPalette) {
            await expectHumanInteriorPaint(pdf, glowPalette, glowProbes);
            await expectGlowLetterTrace(pdf);
          }
          if (verlaufPalette) await expectHumanInteriorPaint(pdf, verlaufPalette, verlaufProbes);
          if (monoPalette) await expectHumanInteriorPaint(pdf, monoPalette, monoProbes);
          if (humanPalette) await expectHumanInteriorPaint(pdf, humanPalette);
          if (template === "klassisch") await expectEditorialInteriorPaint(pdf, length === "long");
          prior = saved;
        }
      }
      if (
        (template === "human" ||
          template === "klassisch" ||
          template === "freundlich" ||
          template === "monoLuxe" ||
          template === "edel" ||
          template === "welle" ||
          template === "pastell" ||
          template === "forestFlow" ||
          template === "edelDark" ||
          template === "studio3" || template === "colorful" || template === "blockig" || template === "terracotta" || template === "sonne" || template === "studio" || template === "neon" || template === "aurora" || template === "verlauf" || template === "citrus" || template === "edge" || template === "glow" || template === "horizon" || template === "sunrise" || template === "violetPulse" || template === "studio2" || template === "warm2" || template === "warm3" || template === "verlauf2" || template === "verlauf3") &&
        length === "long"
      ) {
        await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
        const open = page.getByRole("button", { name: /Gesamtdossier herunterladen/ });
        await open.click();
        const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
        await expect(dialog.getByRole("radio", { name: /^Bearbeitbares Dossier/ })).toBeDisabled();
        await dialog.getByRole("radio", { name: /^Projektdatei/ }).click();
        const pendingBackup = page.waitForEvent("download");
        await dialog.getByRole("button", { name: "Projekt speichern", exact: true }).click();
        const json = info.outputPath(`${template}-letter-backup.json`);
        await (await pendingBackup).saveAs(json);
        const backup = JSON.parse(await readFile(json, "utf-8"));
        expect(backup.letter.data.text).toEqual(input.letter.data.text);
        if (template !== "freundlich")
          expect(backup.letter.design.paperColor).toBe(input.letter.design.paperColor);
        const chromePart = template === "human" ? "shared" : "letter";
        expect(backup.chrome[chromePart].headerBackgroundColor).toBe(
          input.chrome[chromePart].headerBackgroundColor,
        );
        page.once("dialog", (e) => void e.accept());
        const ready = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
        await page.locator('input[type="file"][accept*="json"]').setInputFiles(json);
        await ready;
        await expect(open).toBeEnabled();
        await page.goto("http://127.0.0.1:4173/anschreiben", { waitUntil: "networkidle" });
        await waitForNativeEditorSaved(page);
        await page.getByRole("button", { name: "Download", exact: true }).click();
        const pendingRestored = page.waitForEvent("download", { timeout: 20_000 });
        await docx.click();
        const restored = info.outputPath(`${template}-letter-restored.docx`);
        await (await pendingRestored).saveAs(restored);
        expect(await readDocxDocument(restored)).toEqual(xml);
        if (warmSender) expect(readWarmSenderFields(restored)).toEqual(warmSender);
      }
    });
  }

async function expectBriefVisibleCrop(
  path: string,
  mode: boolean | "cover" | "left" | "inset-right" | "column-left" | "studio2-inset-left",
  pageNumber = 1,
  colorTolerance = 8,
  photoRegionMm?: readonly number[],
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const document = await task.promise;
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 96 / 72 });
    expect((viewport.width * 25.4) / 96).toBeCloseTo(210, 0);
    expect((viewport.height * 25.4) / 96).toBeCloseTo(297, 0);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    const ctx = canvas.getContext("2d");
    if (mode === "cover") {
      for (const [xMm, yMm, color] of [
        [142, 55, [201, 72, 56]],
        [169, 55, [36, 107, 175]],
        [154, 91, [229, 197, 81]],
        [146, 61, [128, 50, 131]],
      ] as const) {
        const pixel = ctx.getImageData(
          Math.round((xMm * 96) / 25.4),
          Math.round((yMm * 96) / 25.4),
          1,
          1,
        ).data;
        color.forEach((channel, index) =>
          expect(
            Math.abs(pixel[index] - channel),
            `cover portrait at ${xMm},${yMm} in ${path}`,
          ).toBeLessThanOrEqual(12),
        );
      }
      return;
    }
    if (mode) {
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      // The Colorful PDF can reproduce individual lettering pixels in the
      // photo's red swatch range. Classify the neighbourhood of the measured
      // Web portrait while leaving the swatch count and bounds checks strict.
      const [x, y, w, h] = photoRegionMm ?? [0, 0, 210, 297];
      const px = 96 / 25.4;
      const minX = Math.max(0, Math.floor((x - 2) * px));
      const minY = Math.max(0, Math.floor((y - 2) * px));
      const maxX = Math.min(canvas.width, Math.ceil((x + w + 2) * px));
      const maxY = Math.min(canvas.height, Math.ceil((y + h + 2) * px));
      const bounds = [
        [201, 72, 56],
        [36, 107, 175],
        [229, 197, 81],
      ].map((color) => {
        let x0 = canvas.width,
          y0 = canvas.height,
          x1 = 0,
          y1 = 0,
          count = 0;
        for (let y = minY; y < maxY; y++) {
          for (let x = minX; x < maxX; x++) {
            const i = 4 * (y * canvas.width + x);
            if (
              !color.every(
                (channel, offset) => Math.abs(data[i + offset] - channel) <= colorTolerance,
              )
            )
              continue;
            count++;
            x0 = Math.min(x0, x);
            y0 = Math.min(y0, y);
            x1 = Math.max(x1, x);
            y1 = Math.max(y1, y);
          }
        }
        expect(count, `expected visible crop swatch in ${path}`).toBeGreaterThan(1_000);
        if (mode === "left") expect(x1).toBeLessThan(viewport.width * 0.36);
        else if (mode === "studio2-inset-left") {
          expect(x0).toBeGreaterThan(viewport.width * (67 / 210));
          expect(x1).toBeLessThan(viewport.width * (101 / 210));
        } else if (mode === "column-left") {
          expect(x0).toBeGreaterThan(viewport.width * (70 / 210));
          expect(x1).toBeLessThan(viewport.width * (115 / 210));
        } else if (mode === "inset-right") {
          expect(x0).toBeGreaterThan(viewport.width * 0.53);
          expect(x1).toBeLessThan(viewport.width * 0.72);
        } else expect(x0).toBeGreaterThan(viewport.width * 0.6);
        expect(y1).toBeLessThan(viewport.height * 0.35);
        return [x0, y0, x1, y1];
      });
      return bounds.flat();
    }
    for (const [u, v, color] of [
      [0.25, 0.35, [201, 72, 56]],
      [0.75, 0.35, [36, 107, 175]],
      [0.5, 0.88, [229, 197, 81]],
    ] as const) {
      const x = Math.round(((150 + 34 * u) / 210) * viewport.width);
      const y = Math.round(((20 + 34 * v) / 297) * viewport.height);
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      color.forEach((channel, index) =>
        expect(
          Math.abs(pixel[index] - channel),
          `photo at ${u},${v} in ${path}`,
        ).toBeLessThanOrEqual(12),
      );
    }
  } finally {
    await task.destroy();
  }
}

async function expectLeftPortraitContact(path: string, photo: number[], pageIndex = 1) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  try {
    const page = await (await task.promise).getPage(pageIndex);
    const text = await page.getTextContent();
    const right = photo[0] + photo[2];
    const words = text.items.flatMap((item) => ("str" in item && item.str.trim() ? [item] : []));
    const contact = words.filter(({ str, transform }) => {
      const y = 297 - (transform[5] * 25.4) / 72;
      return (
        y >= photo[1] &&
        y <= photo[1] + photo[3] &&
        /\bLea\b|@|strasse|Hubersdorf|079 123/i.test(str)
      );
    });
    expect(contact.length, "the fixture contains visible contact data").toBeGreaterThan(1);
    for (const item of contact)
      expect((item.transform[4] * 25.4) / 72, item.str).toBeGreaterThan(right + 4);
  } finally {
    await task.destroy();
  }
}

async function expectWarmCvPaint(
  path: string,
  long: boolean,
  range?: { first: number; total: number; custom: boolean },
) {
  const probes = [
    [42, 2],
    [197, 2],
    [42, 8],
    [192, 18],
    [70, 295],
    [4, 292],
  ];
  const samples = await sampleHumanInteriorPaint(path, long ? 2 : 1, probes, range);
  const custom = range?.custom ?? long;
  const paper = custom ? [255, 247, 236] : [255, 249, 239];
  const head = custom ? [49, 89, 107] : [15, 118, 110];
  const foot = custom ? [118, 67, 56] : [245, 158, 11];
  for (const line of samples)
    [head, head, paper, paper, foot, paper].forEach((rgb, i) =>
      rgb.forEach((v, k) =>
        expect(Math.abs(v - line[i][k]), `Warm CV paint ${i} in ${path}`).toBeLessThanOrEqual(6),
      ),
    );
}

async function expectMonoLuxeCvPaint(
  path: string,
  long: boolean,
  range?: { first: number; total: number; custom: boolean },
) {
  const probes = [
    [42, 2],
    [197, 2],
    [100, 8],
    [192, 18],
    [70, 295],
    [4, 292],
  ];
  const paper = (range?.custom ?? long) ? [255, 247, 236] : [248, 246, 241];
  for (const line of await sampleHumanInteriorPaint(path, long ? 2 : 1, probes, range))
    for (const [i, actual] of line.entries())
      paper.forEach((v, k) =>
        expect(
          Math.abs(v - actual[k]),
          `Mono Luxe CV paper ${i} in ${path}: ${actual}`,
        ).toBeLessThanOrEqual(5),
      );
}

async function expectEdelCvPaint(
  path: string,
  long: boolean,
  range?: { first: number; total: number; custom: boolean },
) {
  const probes = [
    [5, 51],
    [100, 18],
    [186, 180],
    [50, 2],
    [50, 295],
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((d) => [50, 12 + d]),
    ...[2.05, 2.3, 2.55, 2.8, 3.05, 3.3].map((y) => [105, y]),
    ...[291.75, 292, 292.25, 292.5, 292.75, 293].map((y) => [105, y]),
  ];
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, probes, range);
  const custom = range?.custom ?? long;
  const outer = custom ? [255, 247, 236] : [255, 253, 250];
  const interior = custom ? [255, 247, 236] : [252, 251, 248];
  const top = custom ? [49, 89, 107] : [252, 251, 248];
  const foot = custom ? [118, 67, 56] : [252, 251, 248];
  for (const line of rows) {
    [outer, interior, interior, top, foot].forEach((rgb, i) =>
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - line[i][k]),
          `Edel CV paint ${i} in ${path}: ${line[i]}`,
        ).toBeLessThanOrEqual(6),
      ),
    );
    const min = (start: number, end: number) =>
      Math.min(...line.slice(start, end).map((rgb) => rgb[2]));
    expect(min(5, 10), `Edel CV outer frame in ${path}`).toBeLessThan(233);
    expect(min(10, 16), `Edel CV upper seal in ${path}`).toBeLessThan(120);
    expect(min(16, 22), `Edel CV lower seal in ${path}`).toBeLessThan(120);
  }
}

async function expectHorizontCvPaint(
  path: string,
  long: boolean,
  range?: { first: number; total: number; custom: boolean },
) {
  const probes = [
    [105, 2],
    [200, 2],
    [50, 8],
    [190, 200],
    [45, 280],
    [75, 295],
  ];
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, probes, range);
  const custom = range?.custom ?? long;
  const paper = custom ? [255, 247, 236] : [251, 248, 244];
  const top = custom ? [49, 89, 107] : [150, 111, 82];
  const right = custom ? [49, 89, 107] : [104, 87, 77];
  const foot = custom ? [118, 67, 56] : [192, 132, 87];
  for (const line of rows)
    [top, right, paper, paper, paper, foot].forEach((rgb, i) =>
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - line[i][k]),
          `Horizont CV paint ${i} in ${path}: ${line[i]}`,
        ).toBeLessThanOrEqual(7),
      ),
    );
}

const RAHMEN_CV_PROBES = [
  [65, 2],
  [105, 13],
  [105, 15.5],
  [105, 19],
  [8, 150],
  [190, 180],
  [75, 295],
];

function rahmenCvDesign(custom: boolean) {
  return {
    font: "times" as const,
    colors: { bg: "#fbfaf8", primary: "#4a4e69", secondary: "#e8e4de", ink: "#22212b" },
    bgOpacity: custom ? 0.75 : 1,
    paperColor: custom ? "#fff7ec" : null,
  };
}

function rahmenCvChrome(custom: boolean) {
  return {
    headerHeightMm: null,
    footerHeightMm: null,
    headerBackgroundColor: custom ? "#31596b" : null,
    footerBackgroundColor: custom ? "#764338" : null,
  };
}

async function readRahmenCvPaint(
  path: string,
  long: boolean,
  range?: { first: number; total: number },
) {
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, RAHMEN_CV_PROBES, range);
  for (const row of rows) {
    expect(row[1][1], `Rahmen outer band in ${path}`).toBeLessThan(row[3][1] - 5);
    expect(row[2][1], `Rahmen paper overlay in ${path}`).toBeGreaterThan(row[1][1] + 3);
  }
  return rows;
}

function forestCvDesign(custom: boolean) {
  return {
    font: "sans" as const,
    colors: {
      bg: "#f5f8f4",
      primary: "#1f4d43",
      secondary: "#2e8b7f",
      accent: "#9abf9c",
      ink: "#1d2b27",
    },
    bgOpacity: custom ? 0.75 : 1,
    paperColor: custom ? "#fff7ec" : null,
  };
}

async function expectForestCvPaint(
  path: string,
  long: boolean,
  native = false,
  range?: { first: number; total: number },
) {
  const points = [
    [4, 150],
    [4, 294],
    [15, 23],
    [120, 170],
    [50, 1.6],
    [120, 294],
    [45, 9],
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((d) => [200 + d, 150]),
  ];
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, points, range);
  for (const paint of rows) {
    expect(paint[0][1]).toBeLessThan(150);
    expect(paint[1][1]).toBeLessThan(150);
    expect(paint[2][1]).toBeLessThan(paint[3][1] - 5);
    expect(paint[3][1]).toBeGreaterThan(231);
    expect(paint[5][1]).toBeGreaterThan(231);
    if (!long) expect(paint[4][1]).toBeLessThan(paint[6][1] - 7);
    else expect(Math.abs(paint[4][1] - paint[6][1])).toBeLessThanOrEqual(5);
    expect(Math.min(...paint.slice(7).map((sample) => sample[1]))).toBeLessThan(paint[3][1] - 3);
  }
  if (native && !range) {
    const [first] = await readTextPages(path);
    const heading = first.find((item) => item.str.toLowerCase().trim() === "familie");
    expect(heading, `Forest Flow's first editable CV rubric in ${path}`).toBeDefined();
    const x = (heading!.transform[4] * 25.4) / 72;
    const y = 297 - (heading!.transform[5] * 25.4) / 72;
    const stripe = [-4.4, -4, -3.6, -3.2, -2.8].flatMap((dx) =>
      [-1.5, -0.8, -0.1].map((dy) => [x + dx, y + dy]),
    );
    const [line] = await sampleHumanInteriorPaint(path, 1, stripe, { first: 1, total: rows.length });
    expect(
      line.some(([r, g, b]) => Math.abs(r - 46) <= 8 && Math.abs(g - 139) <= 8 && Math.abs(b - 127) <= 8),
      `Forest Flow's native vertical rubric rule in ${path}`,
    ).toBe(true);
  }
}

function darkCvDesign(custom: boolean) {
  return {
    font: "times" as const,
    colors: edelDarkColors(custom),
    bgOpacity: custom ? 0.75 : 1,
    paperColor: custom ? "#273341" : null,
  };
}

function darkCvChrome(custom: boolean) {
  return {
    headerHeightMm: null,
    footerHeightMm: null,
    headerBackgroundColor: custom ? "#715c32" : null,
    footerBackgroundColor: custom ? "#5a574f" : null,
  };
}

async function expectEdelDarkCvPaint(
  path: string, long: boolean, range?: { first: number; total: number; custom?: boolean },
) {
  await expectEdelDarkInteriorFrame(path, long, range);
  const custom = range?.custom ?? long;
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, EDEL_DARK_PAINT_PROBES, range);
  for (const paint of rows) {
    const paper = custom ? [39, 51, 65] : [23, 23, 22];
    const head = custom ? [113, 92, 50] : [199, 163, 90];
    const foot = custom ? [90, 87, 79] : [199, 163, 90];
    [head, paper, paper, paper, foot].forEach((rgb, i) =>
      rgb.forEach((v, k) =>
        expect(
          Math.abs(v - paint[i][k]),
          `Edel Dark CV paint ${i} in ${path}: ${paint[i]}`,
        ).toBeLessThanOrEqual(8),
      ),
    );
  }
}

function studio3CvDesign(custom: boolean) {
  return {
    font: "sans" as const,
    colors: { bg: "#f7fbfa", primary: "#173d3a", secondary: "#5ec6b6", accent: "#e2a94b", ink: "#18302d" },
    bgOpacity: custom ? 0.75 : 1,
    paperColor: custom ? "#fff7ec" : null,
  };
}

function sonneCvColors() {
  return { bg: "#333333", primary: "#fbbf24", light: "#f7f5f0", ink: "#141414" };
}

async function expectSonneCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const points = [[50, 2], [100, 8], [195, 18], [12, 210], [115, 292], [115, 295]];
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, points, range);
  for (const paint of pages) {
    const paper = long ? [255, 247, 236] : [255, 255, 255];
    [[251, 191, 36], paper, paper, paper, paper, [117, 89, 17]].forEach((rgb, i) =>
      rgb.forEach((channel, k) =>
        expect(Math.abs(channel - paint[i][k]), `Sonne paint ${i}/${k} in ${path}: ${paint[i]}`).toBeLessThanOrEqual(10),
      ),
    );
  }
}

const CITRUS_CV_PAINT_PROBES = [
  [5, 2], [150, 2], [177.5, 2], [190, 2], [5, 7], [166, 7], [5, 19], [202, 40],
  [3, 48], [120, 48], [196, 65], [195, 100], [3, 60], [207, 100], [18, 289], [109, 289], [111, 295], [198, 295],
];
function citrusCvColors() {
  return { bg: "#fffdf9", primary: "#fb7185", secondary: "#fbbf24", ink: "#3f1d2b" };
}
async function readCitrusCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const p = await sampleHumanInteriorPaint(path, long ? 2 : 1, CITRUS_CV_PAINT_PROBES, range);
  expect(p[0][2][1]).toBeGreaterThan(p[0][3][1] + 22);
  expect(p[0][8][1]).toBeLessThan(p[0][9][1] - 75);
  expect(p[0][10][1]).toBeLessThan(p[0][11][1] - 10);
  expect(p[0][14][2]).toBeLessThan(p[0][15][2] - 11);
  if (long) expect(p[1][14][1]).toBeLessThan(p[1][13][1] - 35);
  return p;
}
async function expectCitrusCvPaintParity(path: string, expected: number[][][], range?: { first: number; total: number }) {
  const actual = await sampleHumanInteriorPaint(path, expected.length, CITRUS_CV_PAINT_PROBES, range);
  for (const [page, row] of actual.entries())
    for (const [point, sample] of row.entries()) {
      const tolerance = [1, 2, 3, 4, 5, 6, 7, 8, 10, 14, 15, 16, 17].includes(point) ? 9 : 5;
      sample.forEach((v, channel) => expect(
        Math.abs(v - expected[page][point][channel]),
        `Citrus page ${page + 1}, swatch ${point} in ${path}: ${sample} / ${expected[page][point]}`,
      ).toBeLessThanOrEqual(tolerance));
    }
}
async function expectCitrusCvRubricTint(pdf: string, pages: number, first = 1) {
  const heading = (await readTextPages(pdf))[first - 1].find((item) => item.str.trim().toLowerCase() === "familie");
  expect(heading, `editable first Citrus rubric in ${pdf}`).toBeDefined();
  const x = (heading!.transform[4] * 25.4) / 72;
  const y = 297 - (heading!.transform[5] * 25.4) / 72;
  const points = [-2.5, -1.75, -1, -0.25].flatMap((dy) => [[x - 1.25, y + dy], [x + 35, y + dy]]);
  const [paint] = await sampleHumanInteriorPaint(pdf, 1, points, { first, total: pages });
  const deltas = [-2.5, -1.75, -1, -0.25].map((_, i) => paint[2 * i + 1][1] - paint[2 * i][1]);
  expect(Math.max(...deltas), `native Citrus rubric tint in ${pdf}`).toBeGreaterThan(5);
}

const VERLAUF_CV_PAINT_PROBES = [
  [6, 2], [205, 2], [5, 7], [170, 7], [3, 20], [205, 39], [3, 48], [13, 48],
  [3, 60], [207, 100], [125, 288], [111, 295],
];
function verlaufCvColors() {
  return { bg: "#ffffff", primary: "#7f5af0", secondary: "#2cb67d", ink: "#ffffff" };
}
async function readVerlaufCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const p = await sampleHumanInteriorPaint(path, long ? 2 : 1, VERLAUF_CV_PAINT_PROBES, range);
  expect(p[0][2][2]).toBeGreaterThan(p[0][5][2] + 24);
  expect(p[0][6][0]).toBeLessThan(p[0][7][0] - 55);
  expect(p[0][9][1]).toBeGreaterThan(230);
  if (long) {
    expect(p[1][4][0]).toBeGreaterThan(240);
    expect(p[1][10][0]).toBeLessThan(p[1][9][0] - 90);
  }
  return p;
}

async function expectVerlaufCvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const actual = await sampleHumanInteriorPaint(path, expected.length, VERLAUF_CV_PAINT_PROBES, range);
  for (const [page, row] of actual.entries())
    for (const [point, sample] of row.entries()) {
      // Browser PDF flattens the gradient using an RGB image. Keep its measured
      // conversion drift of up to six RGB levels out of the stricter paper/bar gate.
      const tolerance = [2, 3, 4, 5, 6, 10].includes(point) ? 8 : 5;
      sample.forEach((v, channel) => expect(
        Math.abs(v - expected[page][point][channel]),
        `Verlauf page ${page + 1}, swatch ${point} in ${path}: ${sample} / ${expected[page][point]}`,
      ).toBeLessThanOrEqual(tolerance));
    }
}

async function expectVerlaufCvRubricWash(pdf: string, pages: number, first = 1) {
  const heading = (await readTextPages(pdf))[first - 1].find((item) => item.str.trim().toLowerCase() === "familie");
  expect(heading, `editable first rubric in ${pdf}`).toBeDefined();
  const x = (heading!.transform[4] * 25.4) / 72;
  const y = 297 - (heading!.transform[5] * 25.4) / 72;
  const points = [-2.5, -1.75, -1, -0.25].flatMap((dy) =>
    [[x + 21, y + dy], [Math.min(202, x + 112), y + dy]],
  );
  const [paint] = await sampleHumanInteriorPaint(pdf, 1, points, { first, total: pages });
  const inkDeltas = [-2.5, -1.75, -1, -0.25].map((_, i) => paint[2 * i + 1][1] - paint[2 * i][1]);
  expect(Math.max(...inkDeltas), `native leading gradient wash in ${pdf}`).toBeGreaterThan(7);
}

const AURORA_CV_PAINT_PROBES = [
  [12, 2], [76, 2], [121, 2], [198, 2], [7, 7], [7, 51], [202, 150], [12, 290], [100, 295],
];

async function readAuroraCvPaint(
  path: string, long: boolean, customBars = false, range?: { first: number; total: number },
) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, AURORA_CV_PAINT_PROBES, range);
  for (const row of paint) {
    if (customBars) {
      expect(Math.abs(row[0][1] - row[3][1])).toBeLessThanOrEqual(5);
      expect(row[8][0]).toBeGreaterThan(100);
    } else {
      expect(row[0][1]).toBeGreaterThan(row[2][1] + 85);
      expect(row[1][1]).toBeGreaterThan(row[2][1] + 20);
      expect(row[3][2]).toBeGreaterThan(row[3][0] + 80);
      expect(row[8][2]).toBeGreaterThan(row[8][0] + 80);
    }
    for (const paper of row.slice(4, 8)) expect(paper[0]).toBeGreaterThan(237);
  }
  return paint;
}

const neonCvPaintProbes = [[20, 2], [100, 2], [175, 2], [205, 2], [5, 52], [5, 59], [5, 200], [208, 234], [190, 283], [200, 290], [100, 295]];

async function readNeonCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, neonCvPaintProbes, range);
  expect(paint[0][4][0]).toBeGreaterThan(paint[0][4][1] + 70);
  for (const sheet of paint) {
    expect(sheet[2][2]).toBeGreaterThan(sheet[2][0] + 50);
    expect(sheet[2][2]).toBeGreaterThan(sheet[0][2] + 95);
    expect(sheet[6][0]).toBeGreaterThan(235);
    expect(sheet[7][1]).toBeGreaterThan(235);
    expect(sheet[10][2]).toBeGreaterThan(sheet[10][0] + 80);
  }
  if (long) {
    expect(paint[1][4][0]).toBeGreaterThan(235);
    expect(paint[1][9][2]).toBeGreaterThan(paint[1][9][0] + 30);
  }
  return paint;
}

function studioCvColors() {
  return { bg: "#ffffff", primary: "#232b3a", accent: "#f5d547", ink: "#1f2937" };
}

async function expectStudioCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const points = [[110, 2], [12, 210], [67, 145], [75, 145], [195, 18], [12, 295], [195, 295]];
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, points, range);
  for (const paint of pages) {
    const paper = long ? [246, 249, 255] : [255, 255, 255];
    const rail = [35, 43, 58];
    const yellow = [245, 213, 71];
    [rail, rail, rail, paper, paper, yellow, yellow].forEach((rgb, i) =>
      rgb.forEach((channel, k) =>
        expect(Math.abs(channel - paint[i][k]), `Studio CV paint ${i}/${k} in ${path}: ${paint[i]}`).toBeLessThanOrEqual(11),
      ),
    );
  }
}

function kolumneCvColors() {
  return { bg: "#fdfaf6", primary: "#8c3f28", secondary: "#e0bfa3", ink: "#2b211c" };
}

async function expectKolumneCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const points = [[12, 2], [12, 210], [67, 145], [73, 145], [195, 2], [12, 295], [195, 295]];
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, points, range);
  for (const paint of pages) {
    const paper = long ? [246, 249, 255] : [253, 250, 246];
    const rail = [140, 63, 40];
    [rail, rail, rail, paper, paper, rail, paper].forEach((rgb, i) =>
      rgb.forEach((channel, k) =>
        expect(Math.abs(channel - paint[i][k]), `Kolumne paint ${i}/${k} in ${path}: ${paint[i]}`).toBeLessThanOrEqual(10),
      ),
    );
  }
}

function blockigCvColors() {
  return { bg: "#f4f4f2", primary: "#1f2937", accent: "#f97316", ink: "#111111" };
}

async function expectBlockigCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const samples = [[50, 2], [10, 31], [10, 216], [22, 32], [25, 291], [50, 295]];
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, samples, range);
  for (const paint of pages) {
    const paper = long ? [246, 249, 255] : [244, 244, 242];
    const blue = [31, 41, 55];
    [blue, blue, blue, paper, paper, [249, 115, 22]].forEach((rgb, i) =>
      rgb.forEach((channel, k) =>
        expect(Math.abs(channel - paint[i][k]), `Blockig paint ${i}/${k} in ${path}`).toBeLessThanOrEqual(9),
      ),
    );
  }
}

function colorfulCvColors() {
  return { bg: "#fffdf7", primary: "#ef4444", secondary: "#3b82f6", tertiary: "#facc15", ink: "#161616" };
}

async function expectColorfulCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const first = await sampleHumanInteriorPaint(
    path, 1, [[50, 2], [50, 6], [21.05, 33], [24, 33], [50, 291], [50, 295]],
    range ?? { first: 1, total: long ? 2 : 1 },
  );
  for (const paint of first) {
    expect(paint[0][0]).toBeGreaterThan(225);
    expect(paint[0][1]).toBeLessThan(90);
    expect(paint[1][1]).toBeGreaterThan(230);
    expect(paint[2][2]).toBeGreaterThan(225);
    expect(paint[2][0]).toBeLessThan(75);
    expect(paint[3][1]).toBeGreaterThan(215);
    expect(paint[4][1]).toBeGreaterThan(230);
    expect(paint[5][2]).toBeGreaterThan(225);
  }
}

async function expectStudio3CvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const points = [
    [16, 15],
    [168, 10],
    [190, 22],
    [190, 58],
    [190, 62],
    [17, 150],
    [115, 294],
  ];
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, points, range);
  for (const paint of rows) {
    expect(paint[0][1]).toBeGreaterThan(230);
    expect(paint[1][1]).toBeLessThan(150);
    expect(paint[2][1]).toBeLessThan(150);
    expect(paint[3][1]).toBeLessThan(155);
    expect(paint[4][1]).toBeGreaterThan(230);
    expect(paint[5][1]).toBeGreaterThan(230);
    expect(paint[6][1]).toBeGreaterThan(230);
  }
}

const EDGE_CV_PAINT_PROBES = [
  [3, 2], [3, 8], [7.5, 12], [12, 28.4], [204, 150], [110, 2], [110, 295], [3, 295],
  ...[9.55, 9.8, 10.05, 10.3].map((x) => [x, 100]),
  ...[199.75, 200, 200.25, 200.5].map((x) => [x, 100]),
];
function expectEdgeCvInsetFrame(paint: number[][], path: string) {
  for (const line of [paint.slice(8, 12), paint.slice(12, 16)]) {
    const minimumGreen = Math.min(...line.map((rgb) => rgb[1]));
    expect(minimumGreen, `Edge fine accent frame in ${path}`).toBeLessThan(paint[4][1] - 12);
  }
}
function edgeCvColors() {
  return { bg: "#f7f7f4", primary: "#182433", secondary: "#4da3ff", accent: "#2f7de1", ink: "#18202a" };
}
async function readEdgeCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, EDGE_CV_PAINT_PROBES, range);
  for (const p of pages) {
    expect(p[0][2]).toBeLessThan(65);
    expect(p[1][2]).toBeLessThan(long ? 120 : 70);
    expect(p[2][2]).toBeGreaterThan(205);
    expect(p[3][2]).toBeGreaterThan(240);
    expect(p[3][0]).toBeLessThan(148);
    expect(p[4][0]).toBeGreaterThan(240);
    expect(p[5][0]).toBeGreaterThan(240);
    expect(p[6][0]).toBeGreaterThan(240);
    expect(p[7][2]).toBeLessThan(long ? 120 : 70);
    expectEdgeCvInsetFrame(p, path);
  }
  return pages;
}

async function expectEdgeCvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const pages = await sampleHumanInteriorPaint(path, expected.length, EDGE_CV_PAINT_PROBES, range);
  pages.forEach((p, page) => {
    expectEdgeCvInsetFrame(p, path);
    p.slice(0, 8).forEach((rgb, point) => rgb.forEach((v, channel) => {
      expect(Math.abs(v - expected[page][point][channel]), `Edge paint ${point} in ${path}`)
        .toBeLessThanOrEqual(point === 1 || point === 2 ? 9 : 5);
    }));
  });
}

const GLOW_CV_PAINT_PROBES = [
  [5, 2.5], [150, 2.5], [188, 2.5], [208, 2.5], [110, 6], [194, 14],
  [208, 40], [110, 295], [12, 272], [205, 272], [204, 150],
  ...[9.55, 9.8, 10.05, 10.3].map(x => [x, 150]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 150]),
  ...[174, 176, 178, 180].flatMap(x => [1.05, 1.3, 1.55].map(y => [x, y])),
];
function glowCvColors() {
  return { bg: "#f7f9ff", primary: "#6d5dfb", secondary: "#7dd3fc", accent: "#4f46e5", ink: "#172033" };
}
async function readGlowCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const pages = await sampleHumanInteriorPaint(path, long ? 2 : 1, GLOW_CV_PAINT_PROBES, range);
  for (const p of pages) {
    expect(p[4][0]).toBeGreaterThan(240);
    expect(p[6][0]).toBeLessThan(p[4][0] - 12);
    expect(p[8][0]).toBeLessThan(p[9][0] - 12);
    expect(p[7][0]).toBeGreaterThan(240);
    for (const frame of [p.slice(11, 15), p.slice(15, 19)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Glow fine frame in ${path}`).toBeLessThan(p[10][1] - 12);
    const peak = Math.max(...p.slice(19).map(rgb => rgb[1]));
    if (long) expect(peak).toBeLessThan(p[2][1] + 8);
    else {
      expect(peak).toBeGreaterThan(p[2][1] + 30);
      expect(p[3][1]).toBeGreaterThan(p[0][1] + 24);
    }
  }
  return pages;
}
async function expectGlowCvPaintParity(
  path: string, expected: number[][][], long: boolean, range?: { first: number; total: number },
) {
  const pages = await readGlowCvPaint(path, long, range);
  pages.forEach((p, page) => p.slice(0, 11).forEach((rgb, point) => rgb.forEach((v, channel) =>
    expect(Math.abs(v - expected[page][point][channel]), `Glow paint ${point} in ${path}`)
      .toBeLessThanOrEqual(point === 1 || point === 2 ? 9 : 5),
  )));
}


const HORIZON_CV_PAINT_PROBES = [
  [5, 2], [208, 2], [30, 7], [125, 7], [185, 7], [207, 35], [185, 18],
  [204, 160], [28, 290], [113, 293], [124, 282],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 140]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 140]),
];
function horizonCvColors() {
  return { bg: "#f6f9ff", primary: "#11233f", secondary: "#2f6dff", accent: "#6fc3ff", ink: "#152033" };
}
async function readHorizonCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, HORIZON_CV_PAINT_PROBES, range);
  paint.forEach(p => {
    expect(p[2][0]).toBeGreaterThan(230);
    expect(p[4][2]).toBeGreaterThan(p[3][2] + 25);
    expect(p[6][0]).toBeGreaterThan(p[5][0] + 65);
    expect(p[9][0]).toBeLessThan(p[8][0] - 24);
    expect(p[10][0]).toBeGreaterThan(p[9][0] + 15);
    for (const frame of [p.slice(11, 15), p.slice(15, 19)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Horizon inset frame in ${path}`)
        .toBeLessThan(p[7][1] - 5);
  });
  return paint;
}
async function expectHorizonCvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const paint = await readHorizonCvPaint(path, expected.length === 2, range);
  paint.forEach((p, i) => p.slice(0, 11).forEach((rgb, j) => rgb.forEach((v, k) =>
    expect(Math.abs(v - expected[i][j][k]), `Horizon paint ${j} in ${path}`)
      .toBeLessThanOrEqual([3, 4, 5, 6].includes(j) ? 9 : 5),
  )));
}


const SUNRISE_CV_PAINT_PROBES = [
  [5, 2], [208, 2], [30, 7], [110, 7], [185, 7], [207, 35], [185, 18],
  [204, 160], [130, 290], [25, 290], [27, 279], [113, 294], [3, 282],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 140]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 140]),
];
function sunriseCvColors() {
  return { bg: "#fff8f2", primary: "#ff7a59", secondary: "#ffb27a", accent: "#f4c76a", ink: "#3a2a24" };
}
async function readSunriseCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, SUNRISE_CV_PAINT_PROBES, range);
  paint.forEach(p => {
    expect(p[2][1]).toBeGreaterThan(230);
    expect(p[4][1]).toBeGreaterThan(p[3][1] + 10);
    expect(p[6][2]).toBeGreaterThan(p[5][2] + 35);
    expect(p[9][2]).toBeLessThan(p[8][2] - 25);
    expect(p[10][2]).toBeGreaterThan(p[9][2] + 22);
    expect(p[11][2]).toBeLessThan(long ? 75 : 120);
    expect(p[12][2]).toBeLessThan(p[8][2] - 25);
    for (const frame of [p.slice(13, 17), p.slice(17, 21)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Sunrise inset frame in ${path}`)
        .toBeLessThan(p[7][1] - 5);
  });
  return paint;
}
async function expectSunriseCvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const paint = await readSunriseCvPaint(path, expected.length === 2, range);
  paint.forEach((p, i) => p.slice(0, 13).forEach((rgb, j) => rgb.forEach((v, k) =>
    expect(Math.abs(v - expected[i][j][k]), `Sunrise paint ${j} in ${path}`)
      .toBeLessThanOrEqual([3, 4, 5, 6].includes(j) ? 9 : 5),
  )));
}


const VIOLET_PULSE_CV_PAINT_PROBES = [
  [5, 2], [206, 2], [5, 7], [172, 7], [205, 21], [204, 160], [20, 290], [110, 295],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 145]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 145]),
];
function violetPulseCvColors() {
  return { bg: "#faf7ff", primary: "#4338ca", secondary: "#7c3aed", accent: "#d946ef", ink: "#1f1733" };
}
async function readVioletPulseCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, VIOLET_PULSE_CV_PAINT_PROBES, range);
  paint.forEach(p => {
    expect(Math.abs(p[0][1] - p[1][1])).toBeLessThan(7);
    expect(p[2][0]).toBeGreaterThan(235);
    expect(p[3][0]).toBeGreaterThan(235);
    expect(p[4][0]).toBeGreaterThan(235);
    expect(long ? p[7][2] < 75 : p[7][2] > 225).toBe(true);
    for (const frame of [p.slice(8, 12), p.slice(12, 16)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Violet Pulse inset frame in ${path}`)
        .toBeLessThan(p[5][1] - 9);
  });
  return paint;
}
async function expectVioletPulseCvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const paint = await readVioletPulseCvPaint(path, expected.length === 2, range);
  for (let i = 0; i < paint.length; i++)
    paint[i].slice(0, 8).forEach((rgb, j) => rgb.forEach((v, k) =>
      expect(Math.abs(v - expected[i][j][k]), `Violet Pulse paint ${j} in ${path}`)
        .toBeLessThanOrEqual(5),
    ));
}


const STUDIO2_CV_PAINT_PROBES = [
  [5, 2], [50, 12], [63, 6], [91, 7], [165, 7], [205, 30], [23, 34.35],
  [204, 45], [204, 160], [20, 292], [110, 295],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 145]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 145]),
];
function studio2CvColors() {
  return { bg: "#fbfbf8", primary: "#202a3b", secondary: "#f2c84b", accent: "#e78a2f", ink: "#1b2430" };
}
async function readStudio2CvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, STUDIO2_CV_PAINT_PROBES, range);
  paint.forEach(p => {
    expect(p[0][0]).toBeGreaterThan(238);
    expect(p[1][0]).toBeGreaterThan(235);
    expect(p[2][0]).toBeGreaterThan(p[4][0] + 12);
    expect(p[5][0]).toBeLessThan(long ? 118 : 65);
    expect(p[6][2]).toBeLessThan(150);
    expect(p[7][0]).toBeGreaterThan(235);
    expect(p[10][0]).toBeGreaterThan(235);
    for (const frame of [p.slice(11, 15), p.slice(15, 19)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Studio 2 inset frame in ${path}`)
        .toBeLessThan(p[8][1] - 13);
  });
  return paint;
}
async function expectStudio2CvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const paint = await readStudio2CvPaint(path, expected.length === 2, range);
  for (let i = 0; i < paint.length; i++)
    paint[i].slice(0, 11).forEach((rgb, j) => rgb.forEach((v, k) =>
      expect(Math.abs(v - expected[i][j][k]), `Studio 2 paint ${j} in ${path}`)
        .toBeLessThanOrEqual(j === 6 || j === 2 || j === 3 ? 9 : 5),
    ));
}


const WARM2_CV_PAINT_PROBES = [
  [5, 2], [206, 2], [30, 7], [142, 7], [177, 6], [204, 8], [204, 14],
  [29, 18.2], [23, 18.2], [204, 160], [135, 290], [110, 295],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 145]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 145]),
];
function warm2CvColors() {
  return { bg: "#fffaf2", primary: "#0f766e", secondary: "#f3b24d", accent: "#d96c50", ink: "#16312d" };
}
async function readWarm2CvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const paint = await sampleHumanInteriorPaint(path, long ? 2 : 1, WARM2_CV_PAINT_PROBES, range);
  paint.forEach(p => {
    expect(Math.abs(p[0][1] - p[1][1])).toBeLessThan(7);
    expect(p[2][1]).toBeGreaterThan(230);
    expect(p[3][2]).toBeGreaterThan(p[4][2] + 75);
    expect(p[5][2]).toBeLessThan(150);
    expect(p[6][2]).toBeGreaterThan(229);
    expect(p[7][2]).toBeLessThan(140);
    expect(p[8][2]).toBeGreaterThan(229);
    expect(p[11][2]).toBeLessThan(long ? 75 : 105);
    for (const frame of [p.slice(12, 16), p.slice(16, 20)])
      expect(Math.min(...frame.map(rgb => rgb[1])), `Warm 2 inset frame in ${path}`)
        .toBeLessThan(p[9][1] - 10);
  });
  return paint;
}
async function expectWarm2CvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const paint = await readWarm2CvPaint(path, expected.length === 2, range);
  for (let i = 0; i < paint.length; i++)
    paint[i].slice(0, 12).forEach((rgb, j) => rgb.forEach((v, k) =>
      expect(Math.abs(v - expected[i][j][k]), `Warm 2 paint ${j} in ${path}`)
        .toBeLessThanOrEqual(j === 7 ? 9 : 5),
    ));
}

const WARM3_CV_PAINT_PROBES = [
  [5, 2], [175, 2], [142, 7], [175, 7], [175, 9], [175, 10.6],
  [204, 145], [12, 24], [30, 20.9], [135, 290], [110, 295],
  [100, 9.5], [100, 9.65], [100, 9.8], [100, 9.95], [100, 10.1],
];
function warm3CvColors() {
  return { bg: "#fbf7ef", primary: "#1e6f68", secondary: "#e5a84f", accent: "#c86648", ink: "#24312e" };
}
async function readWarm3CvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const colors = await sampleHumanInteriorPaint(path, long ? 2 : 1, WARM3_CV_PAINT_PROBES, range);
  for (const c of colors) {
    expect(Math.abs(c[0][1] - c[1][1])).toBeLessThan(7);
    expect(c[2][2] - c[3][2]).toBeGreaterThan(70);
    expect(c[2][2] - c[4][2]).toBeGreaterThan(65);
    expect(Math.min(...c.slice(5, 10).map(rgb => rgb[2])), `paper occludes the side frame and coral dash in ${path}`)
      .toBeGreaterThan(225);
    expect(c[10][2]).toBeLessThan(long ? 75 : 84);
    expect(Math.min(...c.slice(11).map(rgb => rgb[1])), `the exposed top frame remains visible in ${path}`)
      .toBeLessThan(c[9][1] - 15);
  }
  return colors;
}
async function expectWarm3CvPaintParity(
  path: string, expected: number[][][], range?: { first: number; total: number },
) {
  const colors = await readWarm3CvPaint(path, expected.length === 2, range);
  colors.forEach((p, i) => p.slice(0, 11).forEach((rgb, j) => rgb.forEach((v, k) =>
    expect(Math.abs(v - expected[i][j][k]), `Warm 3 CV paint ${j} in ${path}`).toBeLessThanOrEqual(6),
  )));
}

const VERLAUF_OWN_CV_PROBES = [[7, 2], [200, 2], [30, 6], [177, 7], [195, 13], [205, 77],
  [196, 180], [130, 290], [110, 295],
  ...[9.5, 9.75, 10, 10.25].map(x => [x, 140]),
  ...[199.75, 200, 200.25, 200.5].map(x => [x, 140])];
function verlaufOwnFrameContrast(row: number[][]) {
  return [row.slice(9, 13), row.slice(13, 17)].map(edge =>
    Math.max(...edge.flatMap(rgb => rgb.map((v, i) => row[5][i] - v))));
}
async function readVerlaufOwnCvPaint(path: string, long: boolean, range?: { first: number; total: number }) {
  const rows = await sampleHumanInteriorPaint(path, long ? 2 : 1, VERLAUF_OWN_CV_PROBES, range);
  for (const row of rows) {
    expect(Math.abs(row[0][1] - row[1][1])).toBeLessThan(7);
    for (const p of row.slice(2, 8)) expect(p[0]).toBeGreaterThan(225);
    expect(Math.max(...row[8].map((v, i) => Math.abs(v - row[7][i])))).toBeGreaterThan(35);
    for (const edge of verlaufOwnFrameContrast(row)) expect(edge, `Verlauf fine frame in ${path}`).toBeGreaterThan(12);
  }
  return rows;
}
async function expectVerlaufOwnCvPaintParity(path: string, expected: number[][][], range?: { first: number; total: number }) {
  const rows = await readVerlaufOwnCvPaint(path, expected.length === 2, range);
  for (const [page, row] of rows.entries()) {
    row.slice(0, 9).forEach((rgb, j) => rgb.forEach((v, k) =>
      expect(Math.abs(v - expected[page][j][k]), `Verlauf CV paint ${j} in ${path}`).toBeLessThanOrEqual(5)));
    const contrast = verlaufOwnFrameContrast(expected[page]);
    verlaufOwnFrameContrast(row).forEach((v, i) =>
      expect(Math.abs(v - contrast[i]), `Verlauf CV frame colour in ${path}`).toBeLessThanOrEqual(9));
  }
}

async function expectVerlaufNativePill(pdf: string, pages: number, first = 1) {
  // PDF.js represents native tracking as spaces between visible glyphs.
  const heading = (await readTextPages(pdf))[first - 1].find((item) => item.str.replace(/\s+/g, "").toLowerCase() === "familie");
  expect(heading, `editable first rounded rubric in ${pdf}`).toBeDefined();
  const x = (heading!.transform[4] * 25.4) / 72;
  const y = 297 - (heading!.transform[5] * 25.4) / 72;
  const probes = [-2.5, -1.75, -1, -0.5].flatMap((dy) => [[x - 0.7, y + dy], [x + 65, y + dy]]);
  const [rows] = await sampleHumanInteriorPaint(pdf, 1, probes, { first, total: pages });
  const deltas = [-2.5, -1.75, -1, -0.5].map((_, i) =>
    Math.max(...rows[2*i].map((v,k)=>rows[2*i+1][k]-v)));
  expect(deltas.some(d => d > 6 && d < 34), `native rounded rubric fill in ${pdf}: ${deltas.join(",")}`).toBe(true);
}

for (const template of [
  "brief",
  "serioes",
  "human",
  "klassisch",
  "freundlich",
  "monoLuxe",
  "edel",
  "welle",
  "pastell",
  "forestFlow",
  "edelDark",
  "studio3",
  "colorful",
  "blockig",
  "terracotta",
  "sonne",
  "studio",
  "neon",
  "aurora",
  "verlauf",
  "citrus",
  "edge",
  "glow",
  "horizon",
  "sunrise",
  "violetPulse",
  "studio2",
  "warm2",
  "warm3",
  "verlauf2",
  "verlauf3",
  "ledger",
  "prism",
  "orbit",
  "cove",
  "ribbon",
  "diagonal",
  "gallery",
] as const) {
  const label =
    template === "serioes"
      ? "Seriös"
      : template === "human"
        ? "Human"
        : template === "klassisch"
          ? "Editorial"
          : template === "freundlich"
            ? "Warm"
            : template === "monoLuxe"
              ? "Mono Luxe"
              : template === "edel"
                ? "Edel"
                : template === "welle"
                  ? "Horizont"
                  : template === "pastell"
                    ? "Rahmen"
                    : template === "forestFlow"
                      ? "Forest Flow"
                      : template === "edelDark"
                        ? "Edel Dark"
                        : template === "studio3"
                          ? "Studio 3"
                          : template === "colorful"
                            ? "Colorful"
                            : template === "blockig"
                              ? "Blockig"
                              : template === "terracotta"
                                ? "Kolumne"
                                : template === "sonne"
                                  ? "Sonne"
                                  : template === "studio"
                                    ? "Studio"
                                    : template === "neon"
                                      ? "Neon"
                                      : template === "aurora" ? "Aurora" : template === "verlauf" ? "Verlauf" : template === "citrus" ? "Citrus" : template === "edge" ? "Edge" : template === "glow" ? "Glow" : template === "horizon" ? "Horizon" : template === "sunrise" ? "Sunrise" : template === "violetPulse" ? "Violet Pulse" : template === "studio2" ? "Studio 2" : template === "warm2" ? "Warm 2" : template === "warm3" ? "Warm 3" : template === "verlauf2" ? "Verlauf 2" : template === "verlauf3" ? "Verlauf 3" : template === "ledger" ? "Ledger" : template === "prism" ? "Prism" : template === "orbit" ? "Orbit" : template === "cove" ? "Cove" : template === "ribbon" ? "Ribbon" : template === "diagonal" ? "Diagonal" : template === "gallery" ? "Gallery" : "Brief";
  for (const variant of [
    "short",
    "long",
    "without-photo",
    "automatic-photo",
    "automatic-right",
    "long-automatic",
  ] as const) {
    if (template === "brief" && (variant === "automatic-right" || variant === "long-automatic"))
      continue;
    test(`${label} CV regular DOCX preserves the classic reading flow: ${variant}`, async ({
      page,
    }, info) => {
      const photo = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 200;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#c94838";
        ctx.fillRect(0, 0, 80, 200);
        ctx.fillStyle = "#246baf";
        ctx.fillRect(80, 0, 80, 200);
        ctx.fillStyle = "#e5c551";
        ctx.fillRect(0, 140, 160, 60);
        return canvas.toDataURL("image/png");
      });
      const automatic =
        variant === "automatic-photo" ||
        variant === "automatic-right" ||
        variant === "long-automatic";
      const long = variant === "long" || variant === "long-automatic";
      const cropMode =
        template === "studio2" && automatic && variant !== "automatic-right"
          ? "studio2-inset-left"
          : (template === "terracotta" || template === "studio") && automatic && variant !== "automatic-right"
          ? "column-left"
          : (template === "studio3" || template === "neon") && variant === "automatic-right"
            ? "inset-right"
          : automatic && template !== "brief" && variant !== "automatic-right"
            ? "left"
            : automatic;
      const hasPhoto = variant !== "without-photo";
      const markers = Array.from(
        { length: long ? 17 : 1 },
        (_, i) => `Praxisstation ${(i + 1).toString().padStart(2, "0")}`,
      );
      await importNativeDossier(page, (project) => {
        project.cv.design.template = template;
        if (template === "serioes") {
          Object.assign(project.cv.design, {
            colors: { bg: "#ffffff", primary: "#1e3a5f", accent: "#94a3b8", ink: "#1f2937" },
          });
          Object.assign(project.chrome.cv, { headerHeightMm: 4, footerHeightMm: 4 });
        }
        if (template === "human") {
          Object.assign(project.cv.design, {
            colors: { bg: "#fdf6f0", primary: "#9c5b3c", secondary: "#e7d3c4", ink: "#3b2a22" },
            bgOpacity: long ? 0.75 : 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "klassisch") {
          Object.assign(project.cv.design, {
            colors: { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" },
            bgOpacity: long ? 0.8 : 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "welle") {
          Object.assign(project.cv.design, {
            colors: { bg: "#fbf8f4", primary: "#243447", secondary: "#c08457", ink: "#1b232c" },
            bgOpacity: 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "sonne") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: sonneCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "horizon") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: horizonCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "sunrise") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: sunriseCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "violetPulse") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: violetPulseCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "studio2") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: studio2CvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "ledger" || template === "prism" || template === "orbit" || template === "cove" || template === "ribbon" || template === "diagonal" || template === "gallery") {
          Object.assign(project.cv.design, {
            colors: long
              ? { bg: "#fbf7ef", primary: "#284353", secondary: "#c49c79", accent: "#936237", ink: "#28323a" }
              : template === "prism"
                ? { bg: "#f5f7fc", primary: "#172554", secondary: "#2f66e6", accent: "#6f95f2", ink: "#18223a" }
                : template === "orbit"
                  ? { bg: "#f7f8fc", primary: "#24204f", secondary: "#625fe8", accent: "#8d8af0", ink: "#19182d" }
                  : template === "cove"
                    ? { bg: "#fff8f5", primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#111111" }
                    : template === "ribbon"
                      ? { bg: "#fafbf7", primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a" }
                      : template === "diagonal"
                        ? { bg: "#f8fafc", primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033" }
                        : template === "gallery"
                          ? { bg: "#fbf7f2", primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429" }
                          : { bg: "#f7f4ee", primary: "#1f2933", secondary: "#d8c9b2", accent: "#b56a43", ink: "#20262c" },
            bgOpacity: long ? 0.76 : 1, paperColor: long ? "#fbf7ef" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "verlauf2" || template === "verlauf3") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false,
            colors: template === "verlauf2"
              ? { bg: "#f5f9ff", primary: "#2447b8", secondary: "#35b7c8", accent: "#9be7e5", ink: "#203040" }
              : { bg: "#fff8f5", primary: "#7b315d", secondary: "#e77b52", accent: "#f4bb8a", ink: "#472237" },
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "warm3") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: warm3CvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "warm2") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: warm2CvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "glow") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: glowCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "edge") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: edgeCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "citrus") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: citrusCvColors(), sectionTitlePill: variant === "without-photo",
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "verlauf") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: verlaufCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(variant === "without-photo"));
        }
        if (template === "aurora") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: auroraColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(variant === "without-photo"));
        }
        if (template === "neon") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: neonLetterColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "studio") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: studioCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "terracotta") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: kolumneCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "blockig") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: blockigCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "colorful") {
          Object.assign(project.cv.design, {
            font: "sans", useElements: false, colors: colorfulCvColors(),
            bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, rahmenCvChrome(false));
        }
        if (template === "studio3") {
          Object.assign(project.cv.design, studio3CvDesign(long));
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "edelDark") {
          Object.assign(project.cv.design, darkCvDesign(long));
          Object.assign(project.chrome.cv, darkCvChrome(long));
        }
        if (template === "forestFlow") {
          Object.assign(project.cv.design, forestCvDesign(long));
          Object.assign(project.chrome.cv, rahmenCvChrome(long));
        }
        if (template === "pastell") Object.assign(project.cv.design, rahmenCvDesign(long));
        if (template === "pastell") Object.assign(project.chrome.cv, rahmenCvChrome(long));
        if (template === "edel") {
          Object.assign(project.cv.design, {
            colors: { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" },
            bgOpacity: long ? 0.75 : 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "monoLuxe") {
          Object.assign(project.cv.design, {
            colors: {
              bg: "#f8f6f1",
              primary: "#171717",
              secondary: "#b08d57",
              accent: "#8e6f42",
              ink: "#171717",
            },
            bgOpacity: long ? 0.75 : 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        if (template === "freundlich") {
          Object.assign(project.cv.design, {
            colors: { bg: "#fff9ef", primary: "#0f766e", secondary: "#f59e0b", ink: "#0b1f24" },
            bgOpacity: long ? 0.75 : 1,
            paperColor: long ? "#fff7ec" : null,
          });
          Object.assign(project.chrome.cv, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: long ? "#31596b" : null,
            footerBackgroundColor: long ? "#764338" : null,
          });
        }
        project.cv.design.font =
          template === "klassisch" ||
          template === "monoLuxe" ||
          template === "edel" ||
          template === "welle" ||
          template === "pastell" ||
          template === "edelDark"
            ? "times"
            : "sans";
        project.cv.design.useElements = false;
        Object.assign(project.cv.portableState, { layout: "classic", mirrored: false });
        if (variant === "automatic-right")
          Object.assign(project.cv.portableState.photoPlacement, { mode: "right" });
        if (!automatic) {
          Object.assign(project.cv.portableState.photoPlacement, {
            mode: "frei",
            xMm: 150,
            yMm: 20,
          });
          Object.assign(project.cv.portableState.photoStyle, { shape: "square", zoom: 1.15 });
        }
        project.chrome.sync = false;
        project.chrome.cv.headerMode = "compact";
        project.chrome.cv.headerDifferentFirstPage = false;
        project.chrome.cv.footerMode = "compact";
        if (template === "serioes" && long) {
          Object.assign(project.chrome.cv, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
        }
        project.cv.data.person.foto = hasPhoto ? photo : "";
        project.cv.data.erfahrung = markers.map((titel, index) => ({
          id: `qa-classic-cv-${index + 1}`,
          zeit: "2023 – heute",
          titel,
          ort: "Beispiel AG",
          beschreibung: "Support und kleine Automatisierungen für das Team.",
        }));
      });
      await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
      await waitForNativeEditorSaved(page);
      const currentParts = () =>
        page.evaluate(() =>
          ["titelblatt:v3", "lebenslauf:v1", "anschreiben:v1"].map((key) =>
            localStorage.getItem(key),
          ),
        );
      const before = await currentParts();
      const webPhoto = automatic
        ? await page
            .locator("main [data-cv-page] [data-cv-photo]")
            .first()
            .evaluate((node) => {
              const frame = node.closest("[data-cv-page]")!.getBoundingClientRect();
              const image = node.getBoundingClientRect();
              return [
                ((image.x - frame.x) * 210) / frame.width,
                ((image.y - frame.y) * 297) / frame.height,
                (image.width * 210) / frame.width,
                (image.height * 297) / frame.height,
              ];
            })
        : undefined;
      const webPages = long ? (template !== "brief" ? 2 : 3) : 1;
      let rahmenPalette: Awaited<ReturnType<typeof sampleHumanInteriorPaint>> | undefined;
      let humanPalette: number[][][] | undefined;
      let neonPaint: number[][][] | undefined;
      let auroraPaint: number[][][] | undefined;
      let verlaufPaint: number[][][] | undefined;
      let citrusPaint: number[][][] | undefined;
      let edgePaint: number[][][] | undefined;
      let glowPaint: number[][][] | undefined;
      let horizonPaint: number[][][] | undefined;
      let sunrisePaint: number[][][] | undefined;
      let violetPulsePaint: number[][][] | undefined;
      let studio2Paint: number[][][] | undefined;
      let warm2Paint: number[][][] | undefined;
      let galleryCvPaint: number[][][] | undefined;
      const galleryCvProbes = [[4, 1], [100, 2], [205, 6], [170, 8], [206, 85], [178, 134],
        [178, 147], [8, 278], [12, 275], [100, 285], [203, 285], [100, 295], [206, 295]];
      let diagonalCvPaint: number[][][] | undefined;
      const diagonalCvProbes = [[4, 1], [105, 1], [207, 2], [4, 7], [14, 7], [35, 8],
        [206, 13], [21, 35], [200, 130], [178, 288], [207, 290], [100, 295]];
      let ribbonCvPaint: number[][][] | undefined;
      const ribbonCvProbes = [[10, 2], [205, 2], [140, 6], [195, 6], [40, 8], [195, 12],
        [15, 34], [190, 138], [40, 287], [160, 287], [100, 294], [180, 294]];
      let coveCvPaint: number[][][] | undefined;
      const coveCvProbes = [[10, 2], [205, 2], [140, 6], [195, 6], [140, 12], [195, 12],
        [15, 34], [190, 138], [40, 287], [160, 287], [100, 294], [180, 294]];
      let orbitCvPaint: number[][][] | undefined;
      const orbitCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      let prismCvPaint: number[][][] | undefined;
      const prismCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      let ledgerCvPaint: number[][][] | undefined;
      const ledgerCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      let ownVerlaufCvPaint: number[][][] | undefined;
      let warm3Paint: number[][][] | undefined;
      if (
        (automatic && template === "serioes") ||
        template === "human" ||
        template === "klassisch" ||
        template === "freundlich" ||
        template === "monoLuxe" ||
        template === "edel" ||
        template === "welle" ||
        template === "pastell" ||
        template === "forestFlow" ||
        template === "edelDark" ||
        template === "studio3" ||
        template === "colorful" ||
        template === "blockig" ||
        template === "terracotta" ||
        template === "sonne" ||
        template === "studio" ||
        template === "neon" ||
        template === "aurora" ||
        template === "verlauf" ||
        template === "citrus" ||
        template === "edge" ||
        template === "ledger" || template === "prism" || template === "orbit" || template === "cove" || template === "ribbon" || template === "diagonal" || template === "gallery" ||
        template === "glow" || template === "horizon" || template === "sunrise" || template === "violetPulse" || template === "studio2" || template === "warm2" || template === "warm3" || template === "verlauf2" || template === "verlauf3"
      ) {
        await page.getByRole("button", { name: "Download", exact: true }).click();
        const requestedPdf = page.waitForEvent("download");
        await page
          .locator("[data-editor-download-menu]")
          .getByRole("menuitem", { name: "PDF", exact: true })
          .click();
        const web = info.outputPath("web-cv.pdf");
        await (await requestedPdf).saveAs(web);
        if (template === "klassisch") await expectEditorialInteriorPaint(web, long, true);
        if (template === "freundlich") await expectWarmCvPaint(web, long);
        if (template === "monoLuxe") await expectMonoLuxeCvPaint(web, long);
        if (template === "edel") await expectEdelCvPaint(web, long);
        if (template === "welle") await expectHorizontCvPaint(web, long);
        if (template === "pastell") rahmenPalette = await readRahmenCvPaint(web, long);
        if (template === "forestFlow") await expectForestCvPaint(web, long);
        if (template === "edelDark") await expectEdelDarkCvPaint(web, long);
        if (template === "studio3") await expectStudio3CvPaint(web, long);
        if (template === "colorful") await expectColorfulCvPaint(web, long);
        if (template === "blockig") await expectBlockigCvPaint(web, long);
        if (template === "terracotta") await expectKolumneCvPaint(web, long);
        if (template === "sonne") await expectSonneCvPaint(web, long);
        if (template === "studio") await expectStudioCvPaint(web, long);
        if (template === "neon") neonPaint = await readNeonCvPaint(web, long);
        if (template === "glow") glowPaint = await readGlowCvPaint(web, long);
        if (template === "horizon") horizonPaint = await readHorizonCvPaint(web, long);
        if (template === "sunrise") sunrisePaint = await readSunriseCvPaint(web, long);
        if (template === "violetPulse") violetPulsePaint = await readVioletPulseCvPaint(web, long);
        if (template === "studio2") studio2Paint = await readStudio2CvPaint(web, long);
        if (template === "warm2") warm2Paint = await readWarm2CvPaint(web, long);
        if (template === "warm3") warm3Paint = await readWarm3CvPaint(web, long);
        if (template === "gallery") {
          galleryCvPaint = await sampleHumanInteriorPaint(web, webPages, galleryCvProbes);
          for (const paint of galleryCvPaint) {
            expect(paint[3][0] - paint[2][0]).toBeGreaterThan(105);
            expect(paint[8][2] - paint[9][2]).toBeGreaterThan(20);
            if (!long) expect(paint[9][0] - paint[10][0]).toBeGreaterThan(37);
          }
        }
        if (template === "diagonal") {
          diagonalCvPaint = await sampleHumanInteriorPaint(web, webPages, diagonalCvProbes);
          for (const paint of diagonalCvPaint) {
            expect(paint[5][0] - paint[3][0]).toBeGreaterThan(130);
            if (!long) {
              expect(paint[1][0] - paint[2][0]).toBeGreaterThan(150);
              expect(paint[11][0] - paint[10][0]).toBeGreaterThan(130);
            }
          }
        }
        if (template === "ribbon") {
          ribbonCvPaint = await sampleHumanInteriorPaint(web, webPages, ribbonCvProbes);
          for (const paint of ribbonCvPaint) {
            expect(paint[2][0] - paint[0][0]).toBeGreaterThan(160);
            expect(paint[3][0] - paint[10][0]).toBeGreaterThan(60);
          }
        }
        if (template === "cove") {
          coveCvPaint = await sampleHumanInteriorPaint(web, webPages, coveCvProbes);
          for (const paint of coveCvPaint) {
            expect(paint[2][0] - paint[0][0]).toBeGreaterThan(140);
            if (!long) expect(paint[11][0] - paint[10][0]).toBeGreaterThan(110);
          }
        }
        if (template === "orbit") {
          orbitCvPaint = await sampleHumanInteriorPaint(web, webPages, orbitCvProbes);
          for (const paint of orbitCvPaint) {
            expect(paint[2][0] - paint[0][0]).toBeGreaterThan(175);
            if (!long) expect(paint[1][2] - paint[0][2]).toBeGreaterThan(18);
          }
        }
        if (template === "prism") {
          prismCvPaint = await sampleHumanInteriorPaint(web, webPages, prismCvProbes);
          for (const paint of prismCvPaint) {
            expect(paint[2][0] - paint[0][0]).toBeGreaterThan(175);
            if (!long) expect(paint[1][2] - paint[0][2]).toBeGreaterThan(120);
          }
        }
        if (template === "ledger") {
          ledgerCvPaint = await sampleHumanInteriorPaint(web, webPages, ledgerCvProbes);
          for (const paint of ledgerCvPaint) {
            expect(paint[3][0] - paint[2][0]).toBeGreaterThan(19);
            expect(paint[5][0] - paint[4][0]).toBeGreaterThan(10);
            expect(paint[7][0] - paint[8][0]).toBeGreaterThan(55);
          }
        }
        if (template === "verlauf2" || template === "verlauf3") ownVerlaufCvPaint = await readVerlaufOwnCvPaint(web, long);
        if (template === "edge") edgePaint = await readEdgeCvPaint(web, long);
        if (template === "citrus") {
          citrusPaint = await readCitrusCvPaint(web, long);
          if (variant === "without-photo") await expectCitrusCvRubricTint(web, webPages);
        }
        if (template === "verlauf") {
          verlaufPaint = await readVerlaufCvPaint(web, long);
          await expectVerlaufCvRubricWash(web, webPages);
        }
        if (template === "aurora") auroraPaint = await readAuroraCvPaint(web, long, variant === "without-photo");
        if (template === "human") {
          humanPalette = await sampleHumanInteriorPaint(web, webPages, HUMAN_CV_PAINT_PROBES);
          for (const samples of humanPalette) {
            // Both ellipses are visible outside the side insets; the quieter
            // central writing surface tones down the same motif inside.
            expect(samples[4][1]).toBeLessThan(samples[3][1] - 5);
            expect(samples[5][1]).toBeGreaterThan(samples[4][1] + 4);
            expect(samples[6][1]).toBeLessThan(samples[8][1] - 5);
          }
        }
      }
      await expect(page.locator("main [data-cv-page]")).toHaveCount(webPages);
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const menu = page.locator("[data-editor-download-menu]");
      const docx = menu.getByRole("menuitem", { name: "DOCX", exact: true });
      await expect(docx).toBeEnabled();
      await expect(
        menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true }),
      ).toBeDisabled();
      const requested = page.waitForEvent("download", { timeout: 20_000 });
      await docx.click();
      const download = await requested.catch(async (error: unknown) => {
        const reason = await page.evaluate(async () => {
          const path = "/src/lib/dossier-docx-next-export.ts";
          const { createSavedDossierDocxNext } = await import(path);
          return createSavedDossierDocxNext("cv").then(
            () => "",
            (e: unknown) => String(e),
          );
        });
        throw Error(
          `${label} CV export: ${await menu.textContent()} (${String(error)}; ${reason})`,
        );
      });
      expect(download.suggestedFilename()).toMatch(/^Lebenslauf-.*\.docx$/);
      const source = info.outputPath("classic-cv.docx");
      await download.saveAs(source);
      const xml = await readDocxDocument(source);
      const tags = fieldTags(xml);
      expect(tags).toContain("cv.person.name");
      if (
        template === "klassisch" ||
        template === "monoLuxe" ||
        template === "edel" ||
        template === "welle" ||
        template === "pastell"
      )
        expect(xml).toContain('w:ascii="Times New Roman"');
      if (template === "forestFlow") {
        expect(xml).toContain('w:ascii="Arial"');
        expect(xml).toMatch(/<w:left w:val="single" w:sz="18" w:space="7" w:color="2E8B7F"/);
      }
      if (template === "edelDark") {
        expect(xml).toContain('w:ascii="Times New Roman"');
        if (!long) expect(xml).toContain('w:color w:val="F3EEE5"');
      }
      if (template === "aurora" || template === "verlauf" || template === "citrus" || template === "edge" || template === "glow") {
        expect(xml).toContain('w:ascii="Arial"');
        expect(tags).toContain("cv.section.custom:familie.heading");
      }
      if (template === "neon") {
        expect(xml).toContain('w:ascii="Arial"');
        expect(xml).toContain('w:color w:val="FFFFFF"');
        expect(tags).toContain("cv.section.custom:familie.heading");
      }
      if (template === "studio") {
        expect(xml).toContain('w:ascii="Arial"');
        expect(xml).toMatch(/<w:pgMar[^>]* w:footer="0"/);
      }
      if (template === "studio3") {
        expect(xml).toContain('w:ascii="Arial"');
        expect(xml).toMatch(/<w:left w:val="single" w:sz="25" w:space="7" w:color="5EC6B6"/);
      }
      for (const marker of markers) expect(xml).toContain(marker);
      expect(tags.every((tag) => tag.startsWith("cv."))).toBe(true);
      if (hasPhoto) expect(xml).toContain('name="cv.person.photo"');
      expect(await currentParts()).toEqual(before);
      const fingerprint = await photoPixels(Buffer.from(photo.split(",")[1], "base64"));
      if (!fingerprint) throw Error("Missing test photo");
      if (hasPhoto) expect(await originalPhotoPresent(source, fingerprint)).toBe(true);
      if (testWriter) {
        const first = info.outputPath("source.pdf");
        await writer(source, first, "pdf");
        const words = await visibleWords(first);
        if (template === "serioes") await expectSerioesInteriorPaint(first, long, true);
        if (template === "klassisch") await expectEditorialInteriorPaint(first, long, true);
        if (template === "freundlich") await expectWarmCvPaint(first, long);
        if (template === "monoLuxe") await expectMonoLuxeCvPaint(first, long);
        if (template === "edel") await expectEdelCvPaint(first, long);
        if (template === "welle") await expectHorizontCvPaint(first, long);
        if (rahmenPalette) await expectHumanInteriorPaint(first, rahmenPalette, RAHMEN_CV_PROBES);
        if (template === "forestFlow") await expectForestCvPaint(first, long, true);
        if (template === "edelDark") await expectEdelDarkCvPaint(first, long);
        if (template === "studio3") await expectStudio3CvPaint(first, long);
        if (template === "colorful") await expectColorfulCvPaint(first, long);
        if (template === "blockig") await expectBlockigCvPaint(first, long);
        if (template === "terracotta") await expectKolumneCvPaint(first, long);
        if (template === "sonne") await expectSonneCvPaint(first, long);
        if (template === "studio") await expectStudioCvPaint(first, long);
        if (neonPaint) await expectNeonInteriorPaint(first, neonPaint, neonCvPaintProbes, true);
        if (edgePaint) await expectEdgeCvPaintParity(first, edgePaint);
        if (glowPaint) await expectGlowCvPaintParity(first, glowPaint, long);
        if (horizonPaint) await expectHorizonCvPaintParity(first, horizonPaint);
        if (sunrisePaint) await expectSunriseCvPaintParity(first, sunrisePaint);
        if (violetPulsePaint) await expectVioletPulseCvPaintParity(first, violetPulsePaint);
        if (studio2Paint) await expectStudio2CvPaintParity(first, studio2Paint);
        if (warm2Paint) await expectWarm2CvPaintParity(first, warm2Paint);
        if (warm3Paint) await expectWarm3CvPaintParity(first, warm3Paint);
        if (orbitCvPaint) await expectHumanInteriorPaint(first, orbitCvPaint, orbitCvProbes);
        if (coveCvPaint) await expectHumanInteriorPaint(first, coveCvPaint, coveCvProbes);
        if (ribbonCvPaint) await expectHumanInteriorPaint(first, ribbonCvPaint, ribbonCvProbes);
        if (diagonalCvPaint) await expectHumanInteriorPaint(first, diagonalCvPaint, diagonalCvProbes);
        if (galleryCvPaint) await expectHumanInteriorPaint(first, galleryCvPaint, galleryCvProbes);
        if (prismCvPaint) await expectHumanInteriorPaint(first, prismCvPaint, prismCvProbes);
        if (ledgerCvPaint) await expectHumanInteriorPaint(first, ledgerCvPaint, ledgerCvProbes);
        if (ownVerlaufCvPaint) {
          await expectVerlaufOwnCvPaintParity(first, ownVerlaufCvPaint);
          if (variant === "without-photo") await expectVerlaufNativePill(first, webPages);
        }
        if (citrusPaint) {
          await expectCitrusCvPaintParity(first, citrusPaint);
          if (variant === "without-photo") await expectCitrusCvRubricTint(first, webPages);
        }
        if (verlaufPaint) {
          await expectVerlaufCvPaintParity(first, verlaufPaint);
          await expectVerlaufCvRubricWash(first, webPages);
        }
        if (auroraPaint) await expectHumanInteriorPaint(first, auroraPaint, AURORA_CV_PAINT_PROBES);
        if (humanPalette)
          await expectHumanInteriorPaint(first, humanPalette, HUMAN_CV_PAINT_PROBES);
        const studio2PortraitRegion = template === "studio2" ? webPhoto : undefined;
        const originalCrop = hasPhoto
          ? await expectBriefVisibleCrop(first, cropMode, 1, 8, studio2PortraitRegion)
          : undefined;
        if (webPhoto && originalCrop) {
          const [x0, y0, , , , , x1, , , , , y1] = originalCrop;
          const mmPerPixel = 25.4 / 96;
          const actual = [x0, y0, x1 - x0 + 1, y1 - y0 + 1].map((v) => v * mmPerPixel);
          actual.forEach((value, index) =>
            expect(
              Math.abs(value - webPhoto[index]),
              "position: " + JSON.stringify({ actual, webPhoto, index }),
            ).toBeLessThan(1),
          );
        }
        if (automatic && template !== "brief" && originalCrop) {
          const webPdf = info.outputPath("web-cv.pdf");
          if (template === "serioes") await expectSerioesInteriorPaint(webPdf, long, true);
          // Browser PDF uses JPEG swatches on Editorial. Keep the strict
          // crop-bounds tolerance; only the source colour classifier widens.
          const webCrop = await expectBriefVisibleCrop(
            webPdf,
            cropMode,
            1,
            template === "forestFlow" || template === "edelDark" || template === "studio3"
              ? 15
              : template === "klassisch" ||
                  template === "freundlich" ||
                  template === "monoLuxe" ||
                  template === "edel" ||
                  template === "welle" ||
                  template === "pastell"
                ? 14
                : 8,
            template === "colorful" || template === "blockig" || template === "terracotta" || template === "sonne" || template === "studio" || template === "neon" || template === "citrus" || template === "edge" || template === "glow" || template === "horizon" || template === "sunrise" || template === "violetPulse" || template === "studio2" || template === "warm2" || template === "warm3" || template === "verlauf2" || template === "verlauf3" ? webPhoto : undefined,
          );
          if (!webCrop) throw Error("Missing browser PDF portrait bounds");
          originalCrop.forEach((value, index) =>
            expect(
              Math.abs(value - webCrop[index]),
              "DOCX and PDF portrait bounds",
            ).toBeLessThanOrEqual(3),
          );
        }
        if ((cropMode === "left" || cropMode === "column-left" || cropMode === "studio2-inset-left") && webPhoto) await expectLeftPortraitContact(first, webPhoto);
        expect(words, "Writer A4 page count matches the Web preview").toHaveLength(webPages);
        let prior = source;
        for (let i = 1; i <= 2; i++) {
          const saved = info.outputPath(`save-${i}.docx`);
          const pdf = info.outputPath(`save-${i}.pdf`);
          await writer(prior, saved, "docx");
          await writer(saved, pdf, "pdf");
          expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
          expect(await visibleWords(pdf)).toEqual(words);
          if (template === "serioes") await expectSerioesInteriorPaint(pdf, long, true);
          if (template === "klassisch") await expectEditorialInteriorPaint(pdf, long, true);
          if (template === "freundlich") await expectWarmCvPaint(pdf, long);
          if (template === "monoLuxe") await expectMonoLuxeCvPaint(pdf, long);
          if (template === "edel") await expectEdelCvPaint(pdf, long);
          if (template === "welle") await expectHorizontCvPaint(pdf, long);
          if (rahmenPalette) await expectHumanInteriorPaint(pdf, rahmenPalette, RAHMEN_CV_PROBES);
          if (template === "forestFlow") await expectForestCvPaint(pdf, long, true);
          if (template === "edelDark") await expectEdelDarkCvPaint(pdf, long);
          if (template === "studio3") await expectStudio3CvPaint(pdf, long);
          if (template === "colorful") await expectColorfulCvPaint(pdf, long);
          if (template === "blockig") await expectBlockigCvPaint(pdf, long);
        if (template === "terracotta") await expectKolumneCvPaint(pdf, long);
        if (template === "sonne") await expectSonneCvPaint(pdf, long);
        if (template === "studio") await expectStudioCvPaint(pdf, long);
        if (neonPaint) await expectNeonInteriorPaint(pdf, neonPaint, neonCvPaintProbes, true);
          if (edgePaint) await expectEdgeCvPaintParity(pdf, edgePaint);
          if (glowPaint) await expectGlowCvPaintParity(pdf, glowPaint, long);
          if (horizonPaint) await expectHorizonCvPaintParity(pdf, horizonPaint);
          if (sunrisePaint) await expectSunriseCvPaintParity(pdf, sunrisePaint);
          if (violetPulsePaint) await expectVioletPulseCvPaintParity(pdf, violetPulsePaint);
          if (studio2Paint) await expectStudio2CvPaintParity(pdf, studio2Paint);
          if (warm2Paint) await expectWarm2CvPaintParity(pdf, warm2Paint);
          if (warm3Paint) await expectWarm3CvPaintParity(pdf, warm3Paint);
          if (orbitCvPaint) await expectHumanInteriorPaint(pdf, orbitCvPaint, orbitCvProbes);
          if (coveCvPaint) await expectHumanInteriorPaint(pdf, coveCvPaint, coveCvProbes);
          if (ribbonCvPaint) await expectHumanInteriorPaint(pdf, ribbonCvPaint, ribbonCvProbes);
          if (diagonalCvPaint) await expectHumanInteriorPaint(pdf, diagonalCvPaint, diagonalCvProbes);
          if (galleryCvPaint) await expectHumanInteriorPaint(pdf, galleryCvPaint, galleryCvProbes);
          if (prismCvPaint) await expectHumanInteriorPaint(pdf, prismCvPaint, prismCvProbes);
          if (ledgerCvPaint) await expectHumanInteriorPaint(pdf, ledgerCvPaint, ledgerCvProbes);
          if (ownVerlaufCvPaint) {
            await expectVerlaufOwnCvPaintParity(pdf, ownVerlaufCvPaint);
            if (variant === "without-photo") await expectVerlaufNativePill(pdf, webPages);
          }
          if (citrusPaint) {
            await expectCitrusCvPaintParity(pdf, citrusPaint);
            if (variant === "without-photo") await expectCitrusCvRubricTint(pdf, webPages);
          }
          if (verlaufPaint) {
            await expectVerlaufCvPaintParity(pdf, verlaufPaint);
            await expectVerlaufCvRubricWash(pdf, webPages);
          }
        if (auroraPaint) await expectHumanInteriorPaint(pdf, auroraPaint, AURORA_CV_PAINT_PROBES);
          if (humanPalette)
            await expectHumanInteriorPaint(pdf, humanPalette, HUMAN_CV_PAINT_PROBES);
          if ((cropMode === "left" || cropMode === "column-left" || cropMode === "studio2-inset-left") && webPhoto) await expectLeftPortraitContact(pdf, webPhoto);
          if (hasPhoto) {
            expect(await originalPhotoPresent(saved, fingerprint)).toBe(true);
            const savedCrop = await expectBriefVisibleCrop(pdf, cropMode, 1, 8, studio2PortraitRegion);
            if (originalCrop && savedCrop)
              savedCrop.forEach((value, index) =>
                expect(Math.abs(value - originalCrop[index])).toBeLessThanOrEqual(2),
              );
          }
          prior = saved;
        }
      }
    });
  }
}

for (const template of [
  "brief",
  "serioes",
  "human",
  "klassisch",
  "freundlich",
  "monoLuxe",
  "edel",
  "welle",
  "pastell",
  "forestFlow",
  "edelDark",
  "studio3",
  "colorful",
  "blockig",
  "terracotta",
  "sonne",
  "studio",
  "neon",
  "aurora",
  "verlauf",
  "citrus",
  "edge",
  "glow",
  "horizon",
  "sunrise",
  "violetPulse",
  "studio2",
  "warm2",
  "warm3",
  "verlauf2",
  "verlauf3",
  "ledger",
  "prism",
  "orbit",
  "cove",
  "ribbon",
  "diagonal",
  "gallery",
] as const) {
  const label =
    template === "serioes"
      ? "Seriös"
      : template === "human"
        ? "Human"
        : template === "klassisch"
          ? "Editorial"
          : template === "freundlich"
            ? "Warm"
            : template === "monoLuxe"
              ? "Mono Luxe"
              : template === "edel"
                ? "Edel"
                : template === "welle"
                  ? "Horizont"
                  : template === "pastell"
                    ? "Rahmen"
                    : template === "forestFlow"
                      ? "Forest Flow"
                      : template === "edelDark"
                        ? "Edel Dark"
                        : template === "studio3"
                          ? "Studio 3"
                          : template === "colorful"
                            ? "Colorful"
                            : template === "blockig"
                              ? "Blockig"
                              : template === "terracotta"
                                ? "Kolumne"
                                : template === "sonne"
                                  ? "Sonne"
                                  : template === "studio"
                                    ? "Studio"
                                    : template === "neon"
                                      ? "Neon"
                                      : template === "aurora" ? "Aurora" : template === "verlauf" ? "Verlauf" : template === "citrus" ? "Citrus" : template === "edge" ? "Edge" : template === "glow" ? "Glow" : template === "horizon" ? "Horizon" : template === "sunrise" ? "Sunrise" : template === "violetPulse" ? "Violet Pulse" : template === "studio2" ? "Studio 2" : template === "warm2" ? "Warm 2" : template === "warm3" ? "Warm 3" : template === "verlauf2" ? "Verlauf 2" : template === "verlauf3" ? "Verlauf 3" : template === "ledger" ? "Ledger" : template === "prism" ? "Prism" : template === "orbit" ? "Orbit" : template === "cove" ? "Cove" : template === "ribbon" ? "Ribbon" : template === "diagonal" ? "Diagonal" : template === "gallery" ? "Gallery" : "Brief";
  test(`${label} CV regular DOCX coexists with PDF and JSON save/reimport`, async ({
    page,
  }, info) => {
    await importNativeDossier(page, (project) => {
      project.cv.design.template = template;
      if (template === "ledger" || template === "prism" || template === "orbit" || template === "cove" || template === "ribbon" || template === "diagonal" || template === "gallery") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, bgOpacity: 1, paperColor: null,
          colors: template === "prism"
                ? { bg: "#f5f7fc", primary: "#172554", secondary: "#2f66e6", accent: "#6f95f2", ink: "#18223a" }
                : template === "orbit"
                  ? { bg: "#f7f8fc", primary: "#24204f", secondary: "#625fe8", accent: "#8d8af0", ink: "#19182d" }
                  : template === "cove"
                    ? { bg: "#fff8f5", primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#111111" }
                    : template === "ribbon"
                      ? { bg: "#fafbf7", primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a" }
                      : template === "diagonal"
                        ? { bg: "#f8fafc", primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033" }
                        : template === "gallery"
                          ? { bg: "#fbf7f2", primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429" }
                          : { bg: "#f7f4ee", primary: "#1f2933", secondary: "#d8c9b2", accent: "#b56a43", ink: "#20262c" },
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "serioes") {
        Object.assign(project.cv.design, {
          colors: { bg: "#ffffff", primary: "#1e3a5f", accent: "#94a3b8", ink: "#1f2937" },
        });
        Object.assign(project.chrome.cv, { headerHeightMm: 4, footerHeightMm: 4 });
      }
      if (template === "human") {
        Object.assign(project.cv.design, {
          colors: { bg: "#fdf6f0", primary: "#9c5b3c", secondary: "#e7d3c4", ink: "#3b2a22" },
          bgOpacity: 0.7,
        });
        Object.assign(project.chrome.cv, { headerHeightMm: null, footerHeightMm: null });
      }
      if (template === "welle") {
        Object.assign(project.cv.design, {
          font: "times",
          colors: { bg: "#fbf8f4", primary: "#243447", secondary: "#c08457", ink: "#1b232c" },
          bgOpacity: 1,
          paperColor: null,
        });
        Object.assign(project.chrome.cv, {
          headerHeightMm: null,
          footerHeightMm: null,
          headerBackgroundColor: null,
          footerBackgroundColor: null,
        });
      }
      if (template === "sonne") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: sonneCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "horizon") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: horizonCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "sunrise") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: sunriseCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "violetPulse") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: violetPulseCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "studio2") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: studio2CvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "warm2") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: warm2CvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "glow") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: glowCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "edge") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: edgeCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "citrus") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: citrusCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "verlauf") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: verlaufCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "aurora") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: auroraColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "neon") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: neonLetterColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "studio") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: studioCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "terracotta") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: kolumneCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "blockig") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: blockigCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "colorful") {
        Object.assign(project.cv.design, {
          font: "sans", useElements: false, colors: colorfulCvColors(), bgOpacity: 1, paperColor: null,
        });
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "studio3") {
        Object.assign(project.cv.design, studio3CvDesign(false));
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "edelDark") {
        Object.assign(project.cv.design, darkCvDesign(false));
        Object.assign(project.chrome.cv, darkCvChrome(false));
      }
      if (template === "forestFlow") {
        Object.assign(project.cv.design, forestCvDesign(false));
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "pastell") {
        Object.assign(project.cv.design, rahmenCvDesign(false));
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
      }
      if (template === "edel") {
        Object.assign(project.cv.design, {
          font: "times",
          colors: { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" },
          bgOpacity: 1,
          paperColor: null,
        });
        Object.assign(project.chrome.cv, {
          headerHeightMm: null,
          footerHeightMm: null,
          headerBackgroundColor: null,
          footerBackgroundColor: null,
        });
      }
      if (template === "monoLuxe") {
        Object.assign(project.cv.design, {
          font: "times",
          colors: {
            bg: "#f8f6f1",
            primary: "#171717",
            secondary: "#b08d57",
            accent: "#8e6f42",
            ink: "#171717",
          },
          bgOpacity: 1,
          paperColor: null,
        });
        Object.assign(project.chrome.cv, {
          headerHeightMm: null,
          footerHeightMm: null,
          headerBackgroundColor: null,
          footerBackgroundColor: null,
        });
      }
      if (template === "klassisch") {
        Object.assign(project.cv.design, {
          font: "times",
          colors: { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" },
          bgOpacity: 1,
        });
        Object.assign(project.chrome.cv, { headerHeightMm: null, footerHeightMm: null });
      }
      if (template === "freundlich") {
        Object.assign(project.cv.design, {
          font: "sans",
          colors: { bg: "#fff9ef", primary: "#0f766e", secondary: "#f59e0b", ink: "#0b1f24" },
        });
        Object.assign(project.chrome.cv, { headerHeightMm: null, footerHeightMm: null });
      }
      Object.assign(project.cv.portableState, { layout: "classic" });
      project.chrome.sync = false;
      project.chrome.cv.headerMode = "compact";
      project.chrome.cv.headerDifferentFirstPage = false;
      project.chrome.cv.footerMode = "compact";
    });
    await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const open = () => page.getByRole("button", { name: "Download", exact: true }).click();
    const item = (name: string) =>
      page.locator("[data-editor-download-menu]").getByRole("menuitem", { name, exact: true });
    await open();
    await expect(item("DOCX")).toBeEnabled();
    await expect(item("Dossier DOCX")).toBeDisabled();
    const pdfRequest = page.waitForEvent("download", { timeout: 30_000 });
    await item("PDF").click();
    const pdf = info.outputPath("cv.pdf");
    await (await pdfRequest).saveAs(pdf);
    const pages = await readPages(pdf);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("Lea Müller");
    if (template === "serioes") await expectSerioesInteriorPaint(pdf, false, true);
    if (template === "klassisch") await expectEditorialInteriorPaint(pdf, false, true);
    if (template === "freundlich") await expectWarmCvPaint(pdf, false);
    if (template === "monoLuxe") await expectMonoLuxeCvPaint(pdf, false);
    if (template === "edel") await expectEdelCvPaint(pdf, false);
    if (template === "welle") await expectHorizontCvPaint(pdf, false);
    if (template === "pastell") await readRahmenCvPaint(pdf, false);
    if (template === "forestFlow") await expectForestCvPaint(pdf, false);
    if (template === "edelDark") await expectEdelDarkCvPaint(pdf, false);
    if (template === "studio3") await expectStudio3CvPaint(pdf, false);
    if (template === "colorful") await expectColorfulCvPaint(pdf, false);
    if (template === "blockig") await expectBlockigCvPaint(pdf, false);
    if (template === "terracotta") await expectKolumneCvPaint(pdf, false);
    if (template === "sonne") await expectSonneCvPaint(pdf, false);
    if (template === "studio") await expectStudioCvPaint(pdf, false);
    if (template === "neon") await readNeonCvPaint(pdf, false);
    if (template === "aurora") await readAuroraCvPaint(pdf, false);
    if (template === "verlauf") await readVerlaufCvPaint(pdf, false);
    if (template === "citrus") await readCitrusCvPaint(pdf, false);
    if (template === "edge") await readEdgeCvPaint(pdf, false);
    if (template === "glow") await readGlowCvPaint(pdf, false);
    if (template === "horizon") await readHorizonCvPaint(pdf, false);
    if (template === "sunrise") await readSunriseCvPaint(pdf, false);
    if (template === "violetPulse") await readVioletPulseCvPaint(pdf, false);
    if (template === "studio2") await readStudio2CvPaint(pdf, false);
    if (template === "warm2") await readWarm2CvPaint(pdf, false);
    const readRegularDocx = async () => {
      const pending = page.waitForEvent("download", { timeout: 20_000 });
      await item("DOCX").click();
      return readDocxDocument((await (await pending).path())!);
    };
    let original: string | undefined;
    if (
      template === "human" ||
      template === "klassisch" ||
      template === "freundlich" ||
      template === "monoLuxe" ||
      template === "edel" ||
      template === "welle" ||
      template === "pastell" ||
      template === "forestFlow" ||
      template === "edelDark" ||
      template === "studio3" ||
      template === "colorful" ||
      template === "blockig" ||
      template === "terracotta" ||
      template === "sonne" ||
      template === "studio" ||
      template === "neon" ||
      template === "aurora" ||
      template === "verlauf" ||
      template === "citrus" ||
      template === "edge" ||
      template === "glow" || template === "horizon" || template === "sunrise" || template === "violetPulse" || template === "studio2" || template === "warm2" || template === "ledger" || template === "prism" || template === "orbit" || template === "cove" || template === "ribbon" || template === "diagonal" || template === "gallery"
    ) {
      await open();
      original = await readRegularDocx();
    }
    await open();
    const jsonRequest = page.waitForEvent("download", { timeout: 20_000 });
    await item("Dossier JSON").click();
    const json = info.outputPath("saved-dossier.json");
    await (await jsonRequest).saveAs(json);
    const raw = JSON.parse(await readFile(json, "utf8"));
    expect(raw.cv.design.template).toBe(template);
    expect(raw.cv.data.person.vorname).toBe("Lea");
    expect(raw.cv.portableState.layout).toBe("classic");
    await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Dossier laden", exact: true })).toBeVisible();
    page.once("dialog", (dialog) => void dialog.accept());
    const reloaded = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
    await page.locator('input[type="file"][accept*="json"]').setInputFiles(json);
    await reloaded;
    await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    await open();
    await expect(item("DOCX")).toBeEnabled();
    await expect(item("Dossier DOCX")).toBeDisabled();
    if (original) expect(await readRegularDocx()).toEqual(original);
  });
}

for (const [template, long] of [
  ["brief", false],
  ["brief", true],
  ["serioes", false],
  ["serioes", true],
  ["human", false],
  ["human", true],
  ["klassisch", false],
  ["klassisch", true],
  ["freundlich", false],
  ["freundlich", true],
  ["monoLuxe", false],
  ["monoLuxe", true],
  ["edel", false],
  ["edel", true],
  ["welle", false],
  ["welle", true],
  ["pastell", false],
  ["pastell", true],
  ["forestFlow", false],
  ["forestFlow", true],
  ["edelDark", false],
  ["edelDark", true],
  ["studio3", false],
  ["studio3", true],
  ["colorful", false],
  ["colorful", true],
  ["blockig", false],
  ["blockig", true],
  ["terracotta", false],
  ["terracotta", true],
  ["sonne", false],
  ["sonne", true],
  ["studio", false],
  ["studio", true],
  ["neon", false],
  ["neon", true],
  ["aurora", false],
  ["aurora", true],
  ["verlauf", false],
  ["verlauf", true],
  ["citrus", false],
  ["citrus", true],
  ["edge", false],
  ["edge", true],
  ["glow", false],
  ["glow", true],
  ["horizon", false],
  ["horizon", true],
  ["sunrise", false],
  ["sunrise", true],
  ["violetPulse", false],
  ["violetPulse", true],
  ["studio2", false],
  ["studio2", true],
  ["warm2", false],
  ["warm2", true],
  ["warm3", false],
  ["warm3", true],
  ["verlauf2", false],
  ["verlauf2", true],
  ["verlauf3", false],
  ["verlauf3", true],
  ["ledger", false],
  ["ledger", true],
  ["prism", false],
  ["prism", true],
  ["orbit", false],
  ["orbit", true],
  ["cove", false],
  ["cove", true],
  ["ribbon", false],
  ["ribbon", true],
  ["diagonal", false],
  ["diagonal", true],
  ["gallery", false],
  ["gallery", true],
] as const) {
  const serioes = template === "serioes";
  const human = template === "human";
  const editorial = template === "klassisch";
  const warm = template === "freundlich";
  const mono = template === "monoLuxe";
  const edel = template === "edel";
  const welle = template === "welle";
  const rahmen = template === "pastell";
  const forest = template === "forestFlow";
  const edelDark = template === "edelDark";
  const studio3 = template === "studio3";
  const colorful = template === "colorful";
  const blockig = template === "blockig";
  const kolumne = template === "terracotta";
  const sonne = template === "sonne";
  const studio = template === "studio";
  const neon = template === "neon";
  const aurora = template === "aurora";
  const verlauf = template === "verlauf";
  const citrus = template === "citrus";
  const edge = template === "edge";
  const glow = template === "glow";
  const horizon = template === "horizon";
  const sunrise = template === "sunrise";
  const violetPulse = template === "violetPulse";
  const studio2 = template === "studio2";
  const warm2 = template === "warm2";
  const warm3 = template === "warm3";
  const verlauf2 = template === "verlauf2";
  const verlauf3 = template === "verlauf3";
  const ledger = template === "ledger";
  const prism = template === "prism";
  const orbit = template === "orbit";
  const cove = template === "cove";
  const ribbon = template === "ribbon";
  const diagonal = template === "diagonal";
  const gallery = template === "gallery";
  const measuredLeftPhoto =
    serioes || human || editorial || warm || mono || edel || welle || rahmen || forest || edelDark || studio3 || colorful || blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery;
  const label = serioes
    ? "Seriös"
    : human
      ? "Human"
      : editorial
        ? "Editorial"
        : warm
          ? "Warm"
          : mono
            ? "Mono Luxe"
            : edel
              ? "Edel"
              : welle
                ? "Horizont"
                : rahmen
                  ? "Rahmen"
                  : forest
                    ? "Forest Flow"
                    : edelDark
                      ? "Edel Dark"
                      : studio3
                        ? "Studio 3"
                        : colorful
                          ? "Colorful"
                          : blockig
                            ? "Blockig"
                            : kolumne
                              ? "Kolumne"
                              : sonne
                                ? "Sonne"
                                : studio
                                  ? "Studio"
                                  : neon
                                    ? "Neon"
                                    : aurora ? "Aurora" : verlauf ? "Verlauf" : citrus ? "Citrus" : edge ? "Edge" : glow ? "Glow" : horizon ? "Horizon" : sunrise ? "Sunrise" : violetPulse ? "Violet Pulse" : studio2 ? "Studio 2" : warm2 ? "Warm 2" : warm3 ? "Warm 3" : verlauf2 ? "Verlauf 2" : verlauf3 ? "Verlauf 3" : ledger ? "Ledger" : prism ? "Prism" : orbit ? "Orbit" : cove ? "Cove" : ribbon ? "Ribbon" : diagonal ? "Diagonal" : gallery ? "Gallery" : "Brief";
  test(`${label} dossier regular DOCX combines all three native parts: ${long ? "long" : "short"}`, async ({
    page,
  }, info) => {
    if ((forest || edelDark || studio3 || colorful || blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery) && long) test.setTimeout(150_000);
    const makePhoto = (different: boolean) =>
      page.evaluate((mark) => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 200;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#c94838";
        ctx.fillRect(0, 0, 80, 200);
        ctx.fillStyle = "#246baf";
        ctx.fillRect(80, 0, 80, 200);
        ctx.fillStyle = "#e5c551";
        ctx.fillRect(0, 140, 160, 60);
        if (mark) {
          ctx.fillStyle = "#803283";
          ctx.fillRect(35, 54, 32, 22);
        }
        return canvas.toDataURL("image/png");
      }, different);
    const coverPhoto = await makePhoto(true);
    const cvPhoto = await makePhoto(false);
    const input = await importNativeDossier(page, (project) => {
      project.cover.template =
        project.cv.design.template =
        project.letter.design.template =
          template;
      if (serioes) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(
          project.cover.data,
          long ? { ort: "Solothurn", datum: "04.12.2026" } : { ort: "", datum: "" },
        );
        if (long)
          Object.assign(project.cover.colors, {
            serioes: { bg: "#ffffff", primary: "#31596b", accent: "#94a3b8", ink: "#1f2937" },
          });
        const palette = { bg: "#ffffff", primary: "#1e3a5f", accent: "#94a3b8", ink: "#1f2937" };
        Object.assign(project.cv.design, { colors: palette, useElements: false });
        Object.assign(project.letter.design, { colors: palette });
      }
      if (human) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const palette = { bg: "#fdf6f0", primary: "#9c5b3c", secondary: "#e7d3c4", ink: "#3b2a22" };
        Object.assign(project.cv.design, {
          colors: palette,
          useElements: false,
          bgOpacity: long ? 0.75 : 1,
        });
        Object.assign(project.letter.design, { colors: palette, bgOpacity: long ? 0.75 : 1 });
        for (const chrome of [project.chrome.shared, project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long) {
          Object.assign(project.letter.design, { paperColor: "#fff7ec" });
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
        }
      }
      if (editorial) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const palette = { bg: "#f5efe4", accent: "#8a6a3b", ink: "#111111" };
        Object.assign(project.cv.design, { colors: palette, useElements: false, bgOpacity: 1 });
        Object.assign(project.letter.design, { colors: palette, bgOpacity: 1 });
        for (const chrome of [project.chrome.shared, project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long) {
          Object.assign(project.letter.design, { paperColor: "#fff7ec" });
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
        }
      }
      if (warm) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const colors = { bg: "#fff9ef", primary: "#0f766e", secondary: "#f59e0b", ink: "#0b1f24" };
        Object.assign(project.cv.design, { colors, bgOpacity: 1, useElements: false });
        Object.assign(project.letter.design, { colors, bgOpacity: long ? 0.75 : 1 });
        for (const chrome of [project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
      }
      if (mono) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const colors = {
          bg: "#f8f6f1",
          primary: "#171717",
          secondary: "#b08d57",
          accent: "#8e6f42",
          ink: "#171717",
        };
        Object.assign(project.cv.design, { colors, bgOpacity: 1, useElements: false });
        Object.assign(project.letter.design, {
          colors,
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const chrome of [project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
      }
      if (edel) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const colors = { bg: "#fcfbf8", accent: "#8d6b2d", ink: "#181817" };
        Object.assign(project.cv.design, { colors, bgOpacity: 1, useElements: false });
        Object.assign(project.letter.design, {
          colors,
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const chrome of [project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
      }
      if (welle) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const colors = { bg: "#fbf8f4", primary: "#243447", secondary: "#c08457", ink: "#1b232c" };
        Object.assign(project.cv.design, { colors, bgOpacity: 1, useElements: false });
        Object.assign(project.letter.design, {
          colors,
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const chrome of [project.chrome.letter, project.chrome.cv]) {
          Object.assign(chrome, {
            headerHeightMm: null,
            footerHeightMm: null,
            headerBackgroundColor: null,
            footerBackgroundColor: null,
          });
        }
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
      }
      if (rahmen) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Solothurn" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        const cvDesign = rahmenCvDesign(long);
        Object.assign(project.cv.design, cvDesign, { useElements: false });
        Object.assign(project.letter.design, {
          colors: { ...cvDesign.colors, ...(long ? { accent: "#dedbd5" } : {}) },
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.chrome.letter, rahmenCvChrome(long));
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
        if (long)
          Object.assign(project.chrome.cv, {
            headerBackgroundColor: "#396051",
            footerBackgroundColor: "#574a73",
          });
      }
      if (forest) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, forestCvDesign(long), {
          useElements: false,
          paperColor: long ? "#eef7f4" : null,
        });
        Object.assign(project.letter.design, {
          colors: forestCvDesign(long).colors,
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.chrome.letter, rahmenCvChrome(long));
        Object.assign(project.chrome.cv, rahmenCvChrome(false));
        if (long)
          Object.assign(project.chrome.cv, {
            headerBackgroundColor: "#396051",
            footerBackgroundColor: "#574a73",
          });
      }
      if (edelDark) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, darkCvDesign(long), { useElements: false });
        Object.assign(project.letter.design, {
          colors: edelDarkColors(long),
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#242932" : null,
        });
        Object.assign(project.chrome.cv, darkCvChrome(long));
        Object.assign(project.chrome.letter, darkCvChrome(false));
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#5a4736",
            footerBackgroundColor: "#514659",
          });
      }
      if (studio3) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, studio3CvDesign(long), { useElements: false });
        Object.assign(project.letter.design, {
          colors: studio3Colors(),
          bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
      }
      if (colorful) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: colorfulCvColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors: colorfulColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#f6f9ff" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (blockig) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: blockigCvColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors: blockigColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (kolumne) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: kolumneCvColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors: kolumneColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (sonne) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: sonneCvColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors: sonneColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#f6f9ff" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (studio) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: studioCvColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors: studioColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (neon) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: neonLetterColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors: neonLetterColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (aurora) {
        Object.assign(project.cover, { layout: {} });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors: auroraColors(), useElements: false,
          bgOpacity: long ? 0.75 : 1, paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors: auroraColors(), bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (verlauf) {
        const colors = verlaufCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, verlauf: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#f6f9ff" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) Object.assign(project.chrome.letter, {
          headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
        });
      }
      if (citrus) {
        const colors = citrusCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, citrus: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "",
          datum: long ? "04.12.2026" : "",
          showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) Object.assign(project.chrome.letter, {
          headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
        });
      }
      if (edge) {
        const colors = edgeCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, edge: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1,
          paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) Object.assign(project.chrome.letter, {
          headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
        });
      }
      if (glow) {
        const colors = glowCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, glow: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (horizon) {
        const colors = horizonCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, horizon: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (sunrise) {
        const colors = sunriseCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, sunrise: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (violetPulse) {
        const colors = violetPulseCvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, violetPulse: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (studio2) {
        const colors = studio2CvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, studio2: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (warm2) {
        const colors = warm2CvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, warm2: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (warm3) {
        const colors = warm3CvColors();
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, warm3: colors },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (verlauf2) {
        const colors = { bg: "#f5f9ff", primary: "#2447b8", secondary: "#35b7c8", accent: "#9be7e5", ink: "#203040" };
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, verlauf2: { ...colors, ink: "#ffffff" } },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      if (ledger || prism || orbit || cove || ribbon || diagonal || gallery) {
        // The base JSON contains explicit Modern block positions. Importing those
        // coordinates under an Orbit label is not equivalent to selecting Orbit:
        // its CSS moves the photo and headline relative to Orbit's own defaults. Cove likewise uses its own geometry.
        const colors = long
          ? { bg: "#fbf7ef", primary: "#284353", secondary: "#c49c79", accent: "#936237", ink: "#28323a" }
          : prism
            ? { bg: "#f5f7fc", primary: "#172554", secondary: "#2f66e6", accent: "#6f95f2", ink: "#18223a" }
            : orbit
              ? { bg: "#f7f8fc", primary: "#24204f", secondary: "#625fe8", accent: "#8d8af0", ink: "#19182d" }
              : cove
                ? { bg: "#fff8f5", primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#111111" }
                : ribbon
                  ? { bg: "#fafbf7", primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a" }
                  : diagonal
                    ? { bg: "#f8fafc", primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033" }
                    : gallery
                      ? { bg: "#fbf7f2", primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429" }
                      : { bg: "#f7f4ee", primary: "#1f2933", secondary: "#d8c9b2", accent: "#b56a43", ink: "#20262c" };
        Object.assign(project.cover, {
          layout: {},
          colors: { ...project.cover.colors, [template]: prism
            ? { primary: "#182655", secondary: "#2a62dc", accent: "#6f95f2", ink: "#18223a", bg: "#f5f7fc" }
            : orbit
              ? { bg: "#f7f8fc", primary: "#24204f", secondary: "#625fe8", accent: "#8578e5", ink: "#19182d" }
              : cove
                ? { bg: "#fff8f5", primary: "#5a244f", secondary: "#e36d5a", accent: "#b84959", ink: "#2b1f2a" }
                : ribbon
                  ? { bg: "#fafbf7", primary: "#174d3f", secondary: "#d5a13d", accent: "#a57a2d", ink: "#1a302a" }
                  : diagonal
                    ? { bg: "#f8fafc", primary: "#156082", secondary: "#0f4c5c", accent: "#2b7a9b", ink: "#172033" }
                    : gallery
                      ? { bg: "#fbf7f2", primary: "#4b2f40", secondary: "#d6b7a4", accent: "#a97d6d", ink: "#2b2429" }
                      : { bg: "#f7f4ee", primary: "#253846", secondary: "#d8c9b2", accent: "#a05f38", ink: "#20262c" } },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.76 : 1, paperColor: long ? "#fbf7ef" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.76 : 1, paperColor: long ? "#fbf7ef" : null,
        });
        for (const id of ["letter", "cv"] as const) {
          Object.assign(project.chrome[id], rahmenCvChrome(long));
        }
      }
      if (verlauf3) {
        const colors = { bg: "#fff8f5", primary: "#7b315d", secondary: "#e77b52", accent: "#f4bb8a", ink: "#472237" };
        Object.assign(project.cover, {
          layout: {}, colors: { ...project.cover.colors, verlauf3: { ...colors, ink: "#ffffff" } },
        });
        Object.assign(project.cover.data, {
          ort: long ? "Biel" : "", datum: long ? "04.12.2026" : "", showBetriebOnCover: false,
        });
        Object.assign(project.cv.design, {
          colors, useElements: false, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        Object.assign(project.letter.design, {
          colors, bgOpacity: long ? 0.75 : 1, paperColor: long ? "#fff7ec" : null,
        });
        for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], { headerHeightMm: null, footerHeightMm: null });
        if (long) for (const id of ["letter", "cv"] as const)
          Object.assign(project.chrome[id], {
            headerBackgroundColor: "#31596b", footerBackgroundColor: "#764338",
          });
      }
      const font = editorial || mono || edel || welle || rahmen || edelDark ? "times" : "sans";
      project.cover.font = project.cv.design.font = project.letter.design.font = font;
      project.letter.design.fontOverride = font;
      Object.assign(project.cv.portableState, { layout: "classic", mirrored: false });
      Object.assign(
        project.cv.portableState.photoPlacement,
        long && !measuredLeftPhoto ? { mode: "frei", xMm: 150, yMm: 20 } : { mode: "auto" },
      );
      if (long && !measuredLeftPhoto)
        Object.assign(project.cv.portableState.photoStyle, { shape: "square", zoom: 1.15 });
      Object.assign(project.cover.data, { foto: coverPhoto });
      project.cv.data.person.foto = cvPhoto;
      project.chrome.sync = measuredLeftPhoto && !long;
      if (project.chrome.sync) {
        Object.assign(project.chrome.shared, {
          headerMode: "compact",
          headerDifferentFirstPage: false,
          headerHeightMm: 4,
          footerMode: "compact",
          footerHeightMm: 4,
        });
      }
      if (serioes) {
        for (const id of ["letter", "cv"] as const) {
          Object.assign(project.chrome[id], { headerHeightMm: 4, footerHeightMm: 4 });
        }
        if (long)
          Object.assign(project.chrome.letter, {
            headerBackgroundColor: "#31596b",
            footerBackgroundColor: "#764338",
          });
      }
      for (const id of ["letter", "cv"] as const) {
        project.chrome[id].headerMode = "compact";
        project.chrome[id].headerDifferentFirstPage = false;
        project.chrome[id].footerMode = "compact";
      }
      if (long) {
        project.letter.data.empfaengerFirma = "";
        Object.assign(project.letter.data, {
          bodyMode: "unified-v1",
          anrede: "",
          gruss: "",
          unterschrift: "",
        });
        project.letter.data.text = Array.from(
          { length: 8 },
          (_, i) =>
            `Abschnitt ${i + 1}: ${"Bei diesem synthetischen Prüftext geht es um Planung, Dokumentation und Zusammenarbeit. ".repeat(5)}`,
        ).join("\n\n");
        project.cv.data.erfahrung = Array.from({ length: 17 }, (_, i) => ({
          id: `qa-classic-dossier-${i + 1}`,
          titel: `Praxisstation ${(i + 1).toString().padStart(2, "0")}`,
          zeit: "2023 – heute",
          ort: "Beispiel AG",
          beschreibung: "Support und kleine Automatisierungen für das Team.",
        }));
      }
    });
    const savedParts = () =>
      page.evaluate(() =>
        ["titelblatt:v3", "anschreiben:v1", "lebenslauf:v1"].map((key) =>
          localStorage.getItem(key),
        ),
      );
    const before = await savedParts();
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    const docx = dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)", exact: true });
    await expect(
      docx,
      (await dialog.locator("[data-dossier-export-check]").textContent()) ?? "",
    ).toBeEnabled();
    if (measuredLeftPhoto) {
      const pdf = dialog.getByRole("radio", { name: "Fertiges Dossier (PDF)", exact: true });
      await pdf.click();
      const pendingPdf = page.waitForEvent("download", { timeout: 35_000 });
      await dialog.getByRole("button", { name: "PDF herunterladen", exact: true }).click();
      await (await pendingPdf).saveAs(info.outputPath("browser.pdf"));
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    }
    await docx.click();
    const button = dialog.getByRole("button", { name: "DOCX herunterladen", exact: true });
    const pending = page.waitForEvent("download", { timeout: 35000 });
    await button.click();
    const download = await pending.catch(async (error: unknown) => {
      const cause = await page.evaluate(async () => {
        const path = "/src/lib/dossier-docx-next-export.ts";
        const { createSavedDossierDocxNext } = await import(path);
        return createSavedDossierDocxNext().then(
          () => "",
          (e: unknown) => String(e),
        );
      });
      throw Error(
        `${label} dossier export: ${await dialog.textContent()} (${String(error)}; ${cause})`,
      );
    });
    expect(download.suggestedFilename()).toMatch(/^Bewerbungsdossier-.*\.docx$/);
    const source = info.outputPath("Classic-Dossier.docx");
    await download.saveAs(source);
    const xml = await readDocxDocument(source);
    const tags = fieldTags(xml);
    expect(tags).toContain("cover.fullName");
    expect(tags).toContain("cover.lehrbeginn");
    if (editorial || mono || edel || welle || rahmen || edelDark) expect(xml).toContain('w:ascii="Times New Roman"');
    if (colorful || blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery) expect(xml).toContain('w:ascii="Arial"');
    if (studio3) {
      expect(xml).toContain('w:ascii="Arial"');
      expect(xml).toMatch(/<w:left w:val="single" w:sz="25" w:space="7" w:color="5EC6B6"/);
    }
    if (forest) {
      expect(xml).toContain('w:ascii="Arial"');
      expect(xml).toMatch(/<w:left w:val="single" w:sz="18" w:space="7" w:color="2E8B7F"/);
    }
    if (measuredLeftPhoto && long) expect(tags).toContain("cover.ortDatum");
    if (measuredLeftPhoto && !long) expect(tags).not.toContain("cover.ortDatum");
    expect(xml.match(/<w:sectPr(?:\s|>)/g) ?? []).toHaveLength(3);
    expect(tags).toContain("letter.subject");
    expect(tags).toContain("cv.person.name");
    const firstRecipient = long ? "letter.recipient.name" : "letter.recipient.company";
    expect(tags.filter((id) => id === firstRecipient)).toHaveLength(1);
    expect(xml).toContain('name="cover.photo"');
    expect(xml).toContain('name="cv.person.photo"');
    expect(await savedParts()).toEqual(before);
    const fingerprints = await Promise.all(
      [coverPhoto, cvPhoto].map((photo) => photoPixels(Buffer.from(photo.split(",")[1], "base64"))),
    );
    async function requirePhotos(path: string) {
      for (const fingerprint of fingerprints) {
        if (!fingerprint) throw Error("Missing synthetic photo");
        expect(await originalPhotoPresent(path, fingerprint)).toBe(true);
      }
    }
    await requirePhotos(source);
    if (testWriter) {
      const sourcePdf = info.outputPath("source.pdf");
      await writer(source, sourcePdf, "pdf");
      const pages = await readPages(sourcePdf);
      expect(pages).toHaveLength(long ? (measuredLeftPhoto ? 5 : 6) : 3);
      if (blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery) {
        const normalize = (v: string) => v.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
        expect(normalize(pages[0])).toContain(normalize(input.cover.data.beruf));
      } else expect(pages[0]).toContain(input.cover.data.beruf);
      expect(pages[1]).toContain(input.letter.data.betreff);
      if (measuredLeftPhoto && long) {
        const placeAndDate =
          warm || mono || edel || welle || rahmen || forest || edelDark || studio3 || colorful || blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery
            ? pages[0].replace(/\s+/g, "").toUpperCase()
            : pages[0].replace(/\s+/g, " ");
        expect(placeAndDate).toContain(
          forest || edelDark || studio3 || colorful || blockig || kolumne || sonne || studio || neon || aurora || verlauf || citrus || edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery
            ? "BIEL,04.12.2026"
            : warm || mono || edel || welle || rahmen
              ? "SOLOTHURN,04.12.2026"
              : "Solothurn",
        );
        expect(placeAndDate).toContain("04.12.2026");
      }
      if (long) {
        expect(pages[2].replace(/\s+/g, " ")).toContain("Abschnitt 8");
        expect(pages.slice(3).join(" ").replace(/\s+/g, " ")).toContain("Praxisstation 17");
      }
      const cvPage = long ? 4 : 3;
      const cvMode = studio2
        ? "studio2-inset-left"
        : kolumne || studio ? "column-left" : measuredLeftPhoto ? "left" : !long;
      const browserPdf = info.outputPath("browser.pdf");
      const letterRange = { first: 2, total: pages.length };
      const cvRange = { first: cvPage, total: pages.length };
      const humanLetterPaint = human
        ? await sampleHumanInteriorPaint(
            browserPdf,
            cvPage - 2,
            HUMAN_LETTER_PAINT_PROBES,
            letterRange,
          )
        : undefined;
      const humanCvPaint = human
        ? await sampleHumanInteriorPaint(
            browserPdf,
            pages.length + 1 - cvPage,
            HUMAN_CV_PAINT_PROBES,
            cvRange,
          )
        : undefined;
      const warmProbes = [
        [112, 2],
        [112, 10],
        [112, 24],
        [112, 51],
        [112, 54],
        [195, 24],
        [50, 295],
        [50, 291],
      ];
      const warmLetterPaint = warm
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, warmProbes, letterRange)
        : undefined;
      const warmCover = warm
        ? await expectWarmCoverPaint(browserPdf, true, pages.length)
        : undefined;
      let warmSenderPositions: number[] | undefined;
      if (warm) {
        const compared = await readTextPages(browserPdf);
        expect(compared).toHaveLength(pages.length);
        const senderLines = [
          input.letter.data.absenderName,
          input.letter.data.absenderAdresse,
          input.letter.data.absenderPlzOrt,
          input.letter.data.absenderTelefon,
          input.letter.data.absenderEmail,
        ];
        const senderPosition = async (pdf: string) => {
          const rendered = await readTextPages(pdf);
          const distance = (y: number) => 297 - (y * 25.4) / 72;
          const inCap = rendered[1].filter((item) => distance(item.transform[5]) < 52);
          const positions = senderLines.map((str) => {
            const item = inCap.find((item) => item.str.includes(str));
            expect(item, `first-page sender line in ${pdf}: ${str}`).toBeDefined();
            return distance(item!.transform[5]);
          });
          expect(positions[0]).toBeGreaterThan(12);
          expect(positions[0]).toBeLessThan(27);
          for (let i = 1; i < positions.length; i++)
            expect(positions[i] - positions[i - 1]).toBeGreaterThan(1);
          if (long)
            expect(rendered[2].some((item) => item.str.includes(senderLines[4]))).toBe(false);
          return positions;
        };
        warmSenderPositions = await senderPosition(sourcePdf);
        const actual = await senderPosition(browserPdf);
        actual.forEach((v, i) =>
          expect(Math.abs(v - warmSenderPositions![i])).toBeLessThanOrEqual(2),
        );
      }
      if (human) await expectHumanCoverPaint(browserPdf, true, pages.length, true);
      const monoProbes = [
        [90, 1.5],
        [12, 7],
        [100, 13.3],
        [100, 8.8],
        [12, 13.3],
        [29, 15],
        [100, 24.8],
        [12, 24.8],
        [80, 205],
        [45, 289.2],
        [50, 295],
      ];
      const monoLetterPaint = mono
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, monoProbes, letterRange)
        : undefined;
      const edelProbes = [
        [50, 1.5],
        [50, 7],
        [50, 160],
        [50, 290],
        [50, 295],
      ];
      const edelLetterPaint = edel
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, edelProbes, letterRange)
        : undefined;
      const welleProbes = [
        [30, 1.5],
        [85, 2],
        [193, 1.5],
        [95, 0.4],
        [90, 18],
        [85, 273],
        [105, 295],
      ];
      const welleLetterPaint = welle
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, welleProbes, letterRange)
        : undefined;
      const rahmenLetterProbes = [
        [50, 1.5],
        [105, 25.5],
        [110, 27],
        [70, 20],
        [80, 290],
        [50, 295],
        [12, 150],
      ];
      if (rahmen) await expectRahmenCoverPaint(browserPdf, true, pages.length);
      const rahmenLetterPaint = rahmen
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, rahmenLetterProbes, letterRange)
        : undefined;
      const rahmenCvPaint = rahmen
        ? await readRahmenCvPaint(browserPdf, long, cvRange)
        : undefined;
      const forestLetterProbes = [
        [4, 2], [11.5, 8], [20, 23], [31, 32.5], [110, 2], [120, 295], [4, 295], [110, 273],
      ];
      const forestLetterPaint = forest
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, forestLetterProbes, letterRange)
        : undefined;
      if (forest) {
        await expectForestCoverPaint(browserPdf, true, pages.length, true);
        await expectForestCvPaint(browserPdf, long, false, cvRange);
      }
      const edelDarkLetterPaint = edelDark
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, EDEL_DARK_PAINT_PROBES, letterRange)
        : undefined;
      if (edelDark) {
        await expectEdelDarkCoverPaint(browserPdf, true, pages.length);
        await expectEdelDarkCvPaint(browserPdf, long, cvRange);
      }
      const studio3LetterProbes = [[40, 2], [175, 10], [175, 20], [175, 23], [120, 295], [10, 216]];
      const studio3LetterPaint = studio3
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, studio3LetterProbes, letterRange)
        : undefined;
      const colorfulLetterProbes = [[32, 2], [175, 10], [175, 14], [120, 295], [120, 292], [10, 216]];
      const colorfulLetterPaint = colorful
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, colorfulLetterProbes, letterRange)
        : undefined;
      const blockigLetterProbes = [[32, 2], [10, 40], [10, 245], [120, 295], [120, 292], [25, 216]];
      const blockigLetterPaint = blockig
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, blockigLetterProbes, letterRange)
        : undefined;
      const kolumneLetterProbes = [[32, 2], [8, 40], [8, 245], [120, 295], [120, 292], [24, 216]];
      const kolumneLetterPaint = kolumne
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, kolumneLetterProbes, letterRange)
        : undefined;
      const sonneLetterProbes = [[30, 2], [100, 12], [100, 23], [100, 25], [188, 26], [188, 31], [115, 292], [115, 295]];
      const sonneLetterPaint = sonne
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, sonneLetterProbes, letterRange)
        : undefined;
      const studioLetterProbes = [[30, 2], [10, 8], [10, 39], [10, 46], [10, 245], [115, 292], [115, 295], [170, 216]];
      const studioLetterPaint = studio
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, studioLetterProbes, letterRange)
        : undefined;
      const neonDossierLetterProbes = [[20, 2], [100, 2], [175, 2], [205, 2], [5, 52], [5, 90], [5, 165], [208, 234], [17, 16], [150, 239], [100, 295]];
      const neonDossierLetter = neon
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, neonDossierLetterProbes, letterRange)
        : undefined;
      const neonDossierCv = neon ? await readNeonCvPaint(browserPdf, long, cvRange) : undefined;
      const auroraLetter = aurora
        ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, AURORA_LETTER_PAINT_PROBES, letterRange)
        : undefined;
      const auroraCv = aurora ? await readAuroraCvPaint(browserPdf, long, false, cvRange) : undefined;
      const auroraCoverMarkerProbes = [146, 149, 152, 155].flatMap((x) =>
        [59, 62, 65, 68].map((y) => [x, y]),
      );
      const expectAuroraCoverMarker = async (pdf: string) => {
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, auroraCoverMarkerProbes, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 10 &&
          Math.abs(g - 50) <= 10 && Math.abs(b - 131) <= 10
        ), `Aurora original title-page photo mark in ${pdf}`).toBe(true);
      };
      if (aurora) {
        await expectAuroraCoverPaint(browserPdf, false, pages.length);
        await expectAuroraCoverMarker(browserPdf);
      }
      const verlaufLetterProbes = [[5, 1], [193, 2], [5, 9], [195, 9], [5, 20], [20, 20], [199, 160], [105, 286], [105, 274], [105, 292], [15, 295]];
      const verlaufCoverProbes = [[5, 5], [108, 4], [207, 6], [191, 28], [62, 190], [35, 221], [155, 224], [201, 286], [8, 289]];
      const verlaufCover = verlauf ? await sampleHumanInteriorPaint(browserPdf, 1, verlaufCoverProbes, {first: 1, total: pages.length}) : undefined;
      const verlaufLetter = verlauf ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, verlaufLetterProbes, letterRange) : undefined;
      const verlaufCv = verlauf ? await readVerlaufCvPaint(browserPdf, long, cvRange) : undefined;
      const markerProbes = [87, 90, 93, 96, 99, 102].flatMap((x) => [57, 60, 63, 66].map((y) => [x, y]));
      const assertVerlaufCoverPhotoMarker = async (pdf: string) => {
        const [paint] = await sampleHumanInteriorPaint(pdf, 1, markerProbes, {first: 1, total: pages.length});
        expect(paint.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Verlauf title-page photo mark in ${pdf}`).toBe(true);
      };
      if (verlauf) await assertVerlaufCoverPhotoMarker(browserPdf);
      const citrusLetterProbes = [[5, 2], [150, 2], [177.5, 2], [181, 2], [195, 2], [5, 9], [195, 9],
        [5, 20], [20, 20], [199, 160], [105, 286], [105, 274], [105, 292], [15, 295], [198, 295]];
      const citrusCoverProbes = [[4, 8], [190, 22], [9, 132], [16, 52], [30, 59], [41, 185],
        [192, 270], [206, 288], [104, 154], [95, 74], [116, 74], [105, 95]];
      const citrusCover = citrus ? await sampleHumanInteriorPaint(browserPdf, 1, citrusCoverProbes, { first: 1, total: pages.length }) : undefined;
      const citrusLetter = citrus ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, citrusLetterProbes, letterRange) : undefined;
      const citrusCv = citrus ? await readCitrusCvPaint(browserPdf, long, cvRange) : undefined;
      const citrusMarkerProbes = [89, 92, 95, 98, 101].flatMap((x) => [60, 63, 66, 69, 72].map((y) => [x, y]));
      const expectCitrusCoverMarker = async (pdf: string) => {
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, citrusMarkerProbes, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Citrus title-page photo mark in ${pdf}`).toBe(true);
      };
      if (citrusCover) {
        expect(citrusCover[0][0][2]).toBeGreaterThan(citrusCover[0][7][2] + 70);
        expect(citrusCover[0][3][1]).toBeLessThan(150);
        expect(citrusCover[0][4][1]).toBeGreaterThan(241);
        await expectCitrusCoverMarker(browserPdf);
      }
      const edgeLetterProbes = [[3, 2], [7.6, 12], [25, 28.4], [40, 28.4], [45, 28.4], [110, 2],
        [200, 120], [110, 295], [3, 295], [7.6, 29.5]];
      const edgeCoverProbes = [[2, 4], [8, 4], [197, 23], [122, 28], [145, 31], [204, 52],
        [202, 91], [198, 102], [7, 187], [95, 273], [164, 54], [175, 54], [169, 71]];
      const edgeCover = edge ? await sampleHumanInteriorPaint(browserPdf, 1, edgeCoverProbes, { first: 1, total: pages.length }) : undefined;
      const edgeLetter = edge ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, edgeLetterProbes, letterRange) : undefined;
      const edgeCv = edge ? await readEdgeCvPaint(browserPdf, long, cvRange) : undefined;
      const edgeCoverMarkerProbes = [158, 160, 162, 164, 166, 168].flatMap((x) => [49, 51, 53, 55, 57].map((y) => [x, y]));
      const expectEdgeCoverMarker = async (pdf: string) => {
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, edgeCoverMarkerProbes, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Edge title-page photo mark in ${pdf}`).toBe(true);
      };
      if (edgeCover) {
        expect(edgeCover[0][0][2]).toBeGreaterThan(edgeCover[0][1][2] + 140);
        expect(edgeCover[0][7][0]).toBeGreaterThan(230);
        await expectEdgeCoverMarker(browserPdf);
      }
      const glowLetterProbes = [[5, 2.5], [110, 2.5], [150, 2.5], [176, 2.5], [206, 2.5],
        [110, 6], [200, 120], [110, 295]];
      const glowCoverProbes = [[4, 5], [100, 7], [200, 6], [163, 8], [175, 19], [195, 23],
        [205, 28], [40, 32.2], [70, 32.2], [5, 182], [194, 270], [132, 86], [158, 86], [146, 108]];
      const glowCover = glow ? await sampleHumanInteriorPaint(browserPdf, 1, glowCoverProbes, { first: 1, total: pages.length }) : undefined;
      const glowLetter = glow ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, glowLetterProbes, letterRange) : undefined;
      const glowCv = glow ? await readGlowCvPaint(browserPdf, long, cvRange) : undefined;
      const glowMarkerProbes = [132, 134, 136, 138, 140, 142].flatMap((x) => [81, 83, 85, 87, 89, 91].map((y) => [x, y]));
      const expectGlowCoverMarker = async (pdf: string) => {
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, glowMarkerProbes, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Glow title-page photo mark in ${pdf}`).toBe(true);
      };
      if (glowCover) {
        expect(glowCover[0][2][1]).toBeGreaterThan(glowCover[0][0][1] + 50);
        expect(glowCover[0][6][1]).toBeGreaterThan(233);
        await expectGlowCoverMarker(browserPdf);
      }
      const horizonCoverProbes = [[5, 5], [60, 7], [118, 7], [145, 6], [176, 5], [202, 6],
        [14, 30], [184, 40], [206, 95], [21, 104], [12, 124], [6, 194], [194, 277],
        [131, 79], [157, 79], [147, 104]];
      const horizonLetterProbes = [[5, 2], [100, 2], [205, 2], [12, 7], [100, 7],
        [200, 7], [110, 20], [200, 120], [110, 295]];
      const horizonCover = horizon ? await sampleHumanInteriorPaint(browserPdf, 1, horizonCoverProbes, { first: 1, total: pages.length }) : undefined;
      const horizonLetter = horizon ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, horizonLetterProbes, letterRange) : undefined;
      const horizonCv = horizon ? await readHorizonCvPaint(browserPdf, long, cvRange) : undefined;
      const expectHorizonCoverMarker = async (pdf: string) => {
        const markerProbes = [132, 134, 136, 138, 140, 142].flatMap(x => [75, 77, 79, 81, 83, 85, 87, 89, 91].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, markerProbes, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Horizon title-page photo mark in ${pdf}`).toBe(true);
      };
      if (horizonCover) {
        expect(horizonCover[0][2][2]).toBeGreaterThan(horizonCover[0][0][2] + 110);
        expect(horizonCover[0][8][1]).toBeGreaterThan(233);
        await expectHorizonCoverMarker(browserPdf);
      }
      const sunriseCoverProbes = [[5, 5], [60, 7], [118, 7], [175, 7], [202, 6], [14, 30],
        [184, 40], [206, 63], [5, 77], [44, 81], [194, 88], [7, 194], [7, 239], [77, 245],
        [153, 244], [194, 277], [110, 212], [197, 227], [135, 78], [164, 78], [153, 104]];
      const sunriseLetterProbes = [[5, 2], [200, 2], [12, 7], [166, 7], [194, 13],
        [176, 13], [27, 17], [200, 120], [105, 290], [110, 295]];
      const sunriseCover = sunrise ? await sampleHumanInteriorPaint(browserPdf, 1, sunriseCoverProbes, { first: 1, total: pages.length }) : undefined;
      const sunriseLetter = sunrise ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, sunriseLetterProbes, letterRange) : undefined;
      const sunriseCv = sunrise ? await readSunriseCvPaint(browserPdf, long, cvRange) : undefined;
      const expectSunriseCoverMarker = async (pdf: string) => {
        const points = [136, 138, 140, 142, 144, 146, 148].flatMap(x => [71, 73, 75, 77, 79, 81, 83].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Sunrise title-page photo mark in ${pdf}`).toBe(true);
      };
      if (sunriseCover) {
        expect(sunriseCover[0][2][1]).toBeGreaterThan(sunriseCover[0][0][1] + 25);
        expect(sunriseCover[0][8][1]).toBeGreaterThan(235);
        expect(sunriseCover[0][12][2]).toBeLessThan(144);
        await expectSunriseCoverMarker(browserPdf);
      }
      const violetPulseCoverProbes = [[5, 7], [60, 7], [118, 7], [175, 7], [202, 6], [14, 30],
        [184, 40], [204, 70], [204, 93], [70, 95], [101, 104], [171, 110], [6, 194], [194, 277],
        [133, 78], [165, 78], [153, 104]];
      const violetPulseLetterProbes = [[5, 2], [200, 2], [100, 5], [160, 5], [186, 5], [206, 5],
        [190, 9], [200, 120], [105, 290], [110, 295]];
      const violetPulseCover = violetPulse ? await sampleHumanInteriorPaint(browserPdf, 1, violetPulseCoverProbes, { first: 1, total: pages.length }) : undefined;
      const violetPulseLetter = violetPulse ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, violetPulseLetterProbes, letterRange) : undefined;
      const violetPulseCv = violetPulse ? await readVioletPulseCvPaint(browserPdf, long, cvRange) : undefined;
      const expectVioletPulseCoverMarker = async (pdf: string) => {
        const points = [134, 136, 138, 140, 142, 144, 146].flatMap(x => [71, 73, 75, 77, 79, 81, 83].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Violet Pulse title-page photo mark in ${pdf}`).toBe(true);
      };
      if (violetPulseCover) {
        expect(violetPulseCover[0][2][0]).toBeGreaterThan(violetPulseCover[0][0][0] + 30);
        expect(violetPulseCover[0][8][1]).toBeGreaterThan(235);
        expect(violetPulseCover[0][9][0]).toBeGreaterThan(130);
        await expectVioletPulseCoverMarker(browserPdf);
      }
      const studio2CoverProbes = [[5, 5], [60, 7], [119, 7], [128, 6], [155, 30], [200, 10],
        [192, 70], [126, 88], [201, 94], [6, 109], [155, 113], [6, 194], [194, 277],
        [138, 71], [167, 74], [155, 93]];
      const studio2LetterProbes = [[5, 2], [200, 2], [5, 14], [160, 14], [145, 20], [185, 20],
        [185, 35], [207, 43], [200, 120], [110, 295]];
      const studio2Cover = studio2 ? await sampleHumanInteriorPaint(browserPdf, 1, studio2CoverProbes, { first: 1, total: pages.length }) : undefined;
      const studio2Letter = studio2 ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, studio2LetterProbes, letterRange) : undefined;
      const studio2Cv = studio2 ? await readStudio2CvPaint(browserPdf, long, cvRange) : undefined;
      const expectStudio2CoverMarker = async (pdf: string) => {
        const points = [138, 140, 142, 144, 146, 148, 150].flatMap(x => [64, 66, 68, 70, 72, 74].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Studio 2 title-page photo mark in ${pdf}`).toBe(true);
      };
      if (studio2Cover) {
        expect(studio2Cover[0][2][0]).toBeLessThan(70);
        expect(studio2Cover[0][3][0]).toBeGreaterThan(215);
        expect(studio2Cover[0][9][1]).toBeGreaterThan(235);
        await expectStudio2CoverMarker(browserPdf);
      }
      const warm2CoverProbes = [[5, 5], [60, 7], [119, 7], [145, 6], [177, 14], [200, 10],
        [192, 57], [150, 71], [195, 76], [8, 88], [8, 103], [6, 194], [194, 277],
        [89, 101], [118, 101], [106, 132]];
      const warm2LetterProbes = [[5, 2], [200, 2], [100, 5], [171, 5], [147, 8],
        [185, 8], [187, 12], [200, 120], [100, 290], [110, 295]];
      const warm2Cover = warm2 ? await sampleHumanInteriorPaint(browserPdf, 1, warm2CoverProbes, { first: 1, total: pages.length }) : undefined;
      const warm2Letter = warm2 ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, warm2LetterProbes, letterRange) : undefined;
      const warm2Cv = warm2 ? await readWarm2CvPaint(browserPdf, long, cvRange) : undefined;
      const expectWarm2CoverMarker = async (pdf: string) => {
        const points = [86, 88, 90, 92, 94, 96, 98, 100].flatMap(x => [93, 95, 97, 99, 101, 103, 105].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Warm 2 title-page photo mark in ${pdf}`).toBe(true);
      };
      if (warm2Cover) {
        expect(warm2Cover[0][2][0]).toBeLessThan(55);
        expect(warm2Cover[0][3][0]).toBeGreaterThan(190);
        expect(warm2Cover[0][8][1]).toBeGreaterThan(235);
        await expectWarm2CoverMarker(browserPdf);
      }
      const warm3CoverProbes = [[5, 5], [60, 7], [115, 7], [145, 6], [178, 14], [200, 10], [190, 52],
        [119, 59], [201, 71], [8, 65], [8, 79], [6, 194], [194, 277], [135, 83], [164, 83], [151, 106]];
      const warm3LetterProbes = [[5, 2], [200, 2], [80, 5], [170, 5], [110, 8.9],
        [180, 9], [180, 13], [180, 17], [200, 120], [100, 290], [110, 295]];
      const warm3Cover = warm3 ? await sampleHumanInteriorPaint(browserPdf, 1, warm3CoverProbes, { first: 1, total: pages.length }) : undefined;
      const warm3Letter = warm3 ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, warm3LetterProbes, letterRange) : undefined;
      const warm3Cv = warm3 ? await readWarm3CvPaint(browserPdf, long, cvRange) : undefined;
      const expectWarm3CoverMarker = async (pdf: string) => {
        const points = [130, 132, 134, 136, 138, 140, 142, 144, 146].flatMap(x =>
          [72, 74, 76, 78, 80, 82, 84, 86, 88, 90].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Warm 3 title-page photo mark in ${pdf}`).toBe(true);
      };
      if (warm3Cover) {
        expect(warm3Cover[0][2][0]).toBeLessThan(75);
        expect(warm3Cover[0][3][0]).toBeGreaterThan(185);
        expect(warm3Cover[0][8][1]).toBeGreaterThan(235);
        await expectWarm3CoverMarker(browserPdf);
      }
      const verlauf2CoverProbes = [[4, 6], [106, 6], [190, 6], [205, 30], [205, 115], [4, 180],
        [4, 208], [70, 208], [106, 208], [4, 293], [205, 293], [135, 75], [160, 75], [150, 97]];
      const verlauf2LetterProbes = [[5, 2], [202, 2], [22, 5], [110, 6], [170, 7], [170, 11],
        [197, 11], [195, 19], [200, 120], [100, 290], [110, 295]];
      const verlauf2Cover = verlauf2 ? await sampleHumanInteriorPaint(browserPdf, 1, verlauf2CoverProbes, { first: 1, total: pages.length }) : undefined;
      const verlauf2Letter = verlauf2 ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, verlauf2LetterProbes, letterRange) : undefined;
      const verlauf2Cv = verlauf2 ? await readVerlaufOwnCvPaint(browserPdf, long, cvRange) : undefined;
      const expectVerlaufCoverMarker = async (pdf: string) => {
        const points = [130, 132, 134, 136, 138, 140, 142, 144, 146].flatMap(x =>
          [69, 71, 73, 75, 77, 79, 81, 83, 85].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, { first: 1, total: pages.length });
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12
        ), `Verlauf title-page photo mark in ${pdf}`).toBe(true);
      };
      if (verlauf2Cover) {
        expect(verlauf2Cover[0][0][0]).toBeLessThan(48);
        expect(verlauf2Cover[0][2][0]).toBeGreaterThan(78);
        expect(verlauf2Cover[0][10][0]).toBeGreaterThan(138);
        await expectVerlaufCoverMarker(browserPdf);
      }
      const verlauf3CoverProbes = [[4, 6], [95, 10], [185, 10], [205, 45], [75, 115], [18, 178],
        [198, 223], [115, 225], [4, 262], [205, 288], [28, 290],
        // Sample the interior of the synthetic photo marker, not its JPEG transition.
        [139, 75], [160, 78], [150, 101], [136, 86]];
      const verlauf3Cover = verlauf3 ? await sampleHumanInteriorPaint(browserPdf, 1, verlauf3CoverProbes, { first: 1, total: pages.length }) : undefined;
      const verlauf3Letter = verlauf3 ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, verlauf2LetterProbes, letterRange) : undefined;
      const verlauf3Cv = verlauf3 ? await readVerlaufOwnCvPaint(browserPdf, long, cvRange) : undefined;
      if (verlauf3Cover) {
        expect(verlauf3Cover[0][1][0]).toBeLessThan(170);
        expect(verlauf3Cover[0][9][0]).toBeGreaterThan(224);
        expect(verlauf3Cover[0][9][1] - verlauf3Cover[0][1][1]).toBeGreaterThan(85);
        await expectVerlaufCoverMarker(browserPdf);
      }
      const ledgerCoverProbes = [[4, 6], [95, 4], [205, 20], [4, 24], [4, 29], [4, 150],
        [50, 145], [57, 145], [205, 30], [4, 284], [205, 284], [28, 75], [55, 75], [43, 91]];
      const ledgerLetterProbes = [[4, 1], [202, 1], [25, 5], [51, 6], [58, 6],
        [188, 7], [25, 10], [187, 12], [15, 130], [195, 130], [95, 282], [105, 296]];
      const ledgerCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      const ledgerCoverRange = { first: 1, total: pages.length };
      const ledgerCover = ledger ? await sampleHumanInteriorPaint(browserPdf, 1, ledgerCoverProbes, ledgerCoverRange) : undefined;
      const ledgerLetter = ledger ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, ledgerLetterProbes, letterRange) : undefined;
      const ledgerCv = ledger ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, ledgerCvProbes, cvRange) : undefined;
      const expectLedgerCoverMarker = async (pdf: string) => {
        const points = [29, 31, 33, 35, 37].flatMap(x => [62, 64, 66].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Ledger title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (ledgerCover) {
        expect(ledgerCover[0][0][0]).toBeLessThan(70);
        expect(ledgerCover[0][7][0] - ledgerCover[0][6][0]).toBeGreaterThan(15);
        await expectLedgerCoverMarker(browserPdf);
      }
      const prismCoverProbes = [[10, 20], [130, 10], [186, 5], [204, 75], [5, 91], [5, 98],
        [30, 145], [195, 140], [165, 106], [205, 281], [4, 284], [132, 73], [163, 72], [148, 91]];
      const prismLetterProbes = [[4, 1], [202, 1], [25, 5], [151, 6], [173, 6],
        [204, 18], [25, 10], [187, 24], [15, 130], [195, 130], [95, 282], [105, 296]];
      const prismCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      const prismCover = prism ? await sampleHumanInteriorPaint(browserPdf, 1, prismCoverProbes, ledgerCoverRange) : undefined;
      const prismLetter = prism ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, prismLetterProbes, letterRange) : undefined;
      const prismCv = prism ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, prismCvProbes, cvRange) : undefined;
      const expectPrismCoverMarker = async (pdf: string) => {
        const points = [135, 137, 139, 141, 143].flatMap(x => [60, 62, 64].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Prism title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (prismCover) {
        expect(prismCover[0][2][2] - prismCover[0][0][2]).toBeGreaterThan(100);
        expect(prismCover[0][5][0] - prismCover[0][4][0]).toBeGreaterThan(180);
        await expectPrismCoverMarker(browserPdf);
      }
      const galleryCoverProbes = [[8, 15], [180, 10], [205, 140], [128, 145], [200, 178], [5, 235],
        [40, 235], [10, 270], [205, 279], [15, 200], [80, 290], [150, 61], [174, 61], [160, 82]];
      const galleryLetterProbes = [[4, 1], [100, 2], [205, 6], [194, 8], [206, 85], [195, 130],
        [3, 47], [30, 43.5], [20, 39], [20, 47], [205, 47], [100, 295], [206, 295]];
      const galleryCvProbes = [[4, 1], [100, 2], [205, 6], [170, 8], [206, 85], [178, 134],
        [178, 147], [8, 278], [12, 275], [100, 285], [203, 285], [100, 295], [206, 295]];
      const galleryCover = gallery ? await sampleHumanInteriorPaint(browserPdf, 1, galleryCoverProbes, ledgerCoverRange) : undefined;
      const galleryLetter = gallery ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, galleryLetterProbes, letterRange) : undefined;
      const galleryCv = gallery ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, galleryCvProbes, cvRange) : undefined;
      const expectGalleryCoverMarker = async (pdf: string) => {
        const points = [147, 149, 151, 153, 155].flatMap(x => [52, 54, 56, 58, 60].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Gallery title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (galleryCover) {
        expect(galleryCover[0][0][0] - galleryCover[0][1][0]).toBeGreaterThan(150);
        expect(galleryCover[0][5][1] - galleryCover[0][6][1]).toBeGreaterThan(35);
        await expectGalleryCoverMarker(browserPdf);
      }
      const diagonalCoverProbes = [[5, 10], [205, 25], [35, 100], [12, 206], [199, 248], [75, 262],
        [25, 282], [205, 285], [80, 292], [183, 86], [10, 280], [160, 47], [176, 46], [169, 61]];
      const diagonalLetterProbes = [[4, 1], [105, 1], [207, 2], [4, 7], [8, 7], [23, 8],
        [206, 13], [21, 35], [195, 130], [187, 288], [207, 290], [100, 295]];
      const diagonalCvProbes = [[4, 1], [105, 1], [207, 2], [4, 7], [14, 7], [35, 8],
        [206, 13], [21, 35], [200, 130], [178, 288], [207, 290], [100, 295]];
      const diagonalCover = diagonal ? await sampleHumanInteriorPaint(browserPdf, 1, diagonalCoverProbes, ledgerCoverRange) : undefined;
      const diagonalLetter = diagonal ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, diagonalLetterProbes, letterRange) : undefined;
      const diagonalCv = diagonal ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, diagonalCvProbes, cvRange) : undefined;
      const expectDiagonalCoverMarker = async (pdf: string) => {
        const points = [158, 160, 162, 164, 166].flatMap(x => [38, 40, 42, 44, 46].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Diagonal title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (diagonalCover) {
        expect(diagonalCover[0][1][0] - diagonalCover[0][0][0]).toBeGreaterThan(160);
        expect(diagonalCover[0][6][0] - diagonalCover[0][7][0]).toBeGreaterThan(160);
        await expectDiagonalCoverMarker(browserPdf);
      }
      const ribbonCoverProbes = [[2, 10], [49, 18.6], [54, 18.6], [10, 100], [47, 210], [3, 280],
        [110, 55], [187, 33], [196, 54], [110, 89], [205, 280], [39, 54], [56, 54], [48, 68]];
      const ribbonLetterProbes = [[10, 2], [190, 2], [140, 5], [150, 7], [140, 9], [40, 16],
        [42, 19.6], [72, 20], [95, 19.6], [40, 23], [195, 130], [100, 294], [180, 294]];
      const ribbonCvProbes = [[10, 2], [205, 2], [140, 6], [195, 6], [40, 8], [195, 12],
        [15, 34], [190, 138], [40, 287], [160, 287], [100, 294], [180, 294]];
      const ribbonCover = ribbon ? await sampleHumanInteriorPaint(browserPdf, 1, ribbonCoverProbes, ledgerCoverRange) : undefined;
      const ribbonLetter = ribbon ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, ribbonLetterProbes, letterRange) : undefined;
      const ribbonCv = ribbon ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, ribbonCvProbes, cvRange) : undefined;
      const expectRibbonCoverMarker = async (pdf: string) => {
        const points = [34, 36, 38, 40, 42].flatMap(x => [41, 43, 45, 47, 49].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Ribbon title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (ribbonCover) {
        expect(ribbonCover[0][2][0] - ribbonCover[0][1][0]).toBeGreaterThan(180);
        expect(ribbonCover[0][6][0] - ribbonCover[0][0][0]).toBeGreaterThan(140);
        await expectRibbonCoverMarker(browserPdf);
      }
      const coveCoverProbes = [[10, 8], [120, 7], [205, 15], [120, 65], [40, 70], [40, 80],
        [205, 92], [201, 115], [5, 160], [205, 281], [4, 284], [141, 46], [171, 46], [156, 65]];
      const coveLetterProbes = [[10, 2], [205, 2], [140, 5], [195, 5], [140, 9], [195, 11],
        [175, 22], [151, 23], [20, 50], [200, 130], [100, 294], [180, 294]];
      const coveCvProbes = [[10, 2], [205, 2], [140, 6], [195, 6], [140, 12], [195, 12],
        [15, 34], [190, 138], [40, 287], [160, 287], [100, 294], [180, 294]];
      const coveCover = cove ? await sampleHumanInteriorPaint(browserPdf, 1, coveCoverProbes, ledgerCoverRange) : undefined;
      const coveLetter = cove ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, coveLetterProbes, letterRange) : undefined;
      const coveCv = cove ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, coveCvProbes, cvRange) : undefined;
      const expectCoveCoverMarker = async (pdf: string) => {
        const points = [142, 144, 146, 148, 150, 152].flatMap(x => [33, 35, 37, 39, 41].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Cove title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (coveCover) {
        expect(coveCover[0][2][0] - coveCover[0][0][0]).toBeGreaterThan(110);
        expect(coveCover[0][5][0] - coveCover[0][4][0]).toBeGreaterThan(140);
        await expectCoveCoverMarker(browserPdf);
      }
      const orbitCoverProbes = [[20, 15], [205, 8], [116, 23], [208, 88], [82, 94], [85, 111],
        [40, 135], [5, 150], [205, 150], [205, 281], [4, 284], [141, 63], [171, 63], [156, 82]];
      const orbitLetterProbes = [[4, 1], [205, 1], [193, 1], [191, 13], [196, 13],
        [189.55, 32], [199, 32], [25, 50], [15, 130], [195, 130], [95, 282], [105, 296]];
      const orbitCvProbes = [[4, 1], [205, 1], [4, 5], [56, 6], [4, 60], [13, 60],
        [4, 278], [190, 278], [160, 295]];
      const orbitCover = orbit ? await sampleHumanInteriorPaint(browserPdf, 1, orbitCoverProbes, ledgerCoverRange) : undefined;
      const orbitLetter = orbit ? await sampleHumanInteriorPaint(browserPdf, cvPage - 2, orbitLetterProbes, letterRange) : undefined;
      const orbitCv = orbit ? await sampleHumanInteriorPaint(browserPdf, long ? 2 : 1, orbitCvProbes, cvRange) : undefined;
      const expectOrbitCoverMarker = async (pdf: string) => {
        const points = [142, 144, 146, 148, 150].flatMap(x => [51, 53, 55, 57, 59].map(y => [x, y]));
        const [pixels] = await sampleHumanInteriorPaint(pdf, 1, points, ledgerCoverRange);
        expect(pixels.some(([r, g, b]) => Math.abs(r - 128) <= 12 &&
          Math.abs(g - 50) <= 12 && Math.abs(b - 131) <= 12),
          `Orbit title-page original photo mark in ${pdf}`).toBe(true);
      };
      if (orbitCover) {
        expect(orbitCover[0][0][0]).toBeGreaterThan(230);
        expect(orbitCover[0][1][0]).toBeLessThan(70);
        expect(orbitCover[0][4][2] - orbitCover[0][4][0]).toBeGreaterThan(85);
        await expectOrbitCoverMarker(browserPdf);
      }
      const checkPaint = async (pdf: string) => {
        if (galleryCover && galleryLetter && galleryCv) {
          await expectHumanInteriorPaint(pdf, galleryCover, galleryCoverProbes, ledgerCoverRange);
          await expectGalleryCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, galleryLetter, galleryLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, galleryCv, galleryCvProbes, cvRange);
          return;
        }
        if (diagonalCover && diagonalLetter && diagonalCv) {
          await expectHumanInteriorPaint(pdf, diagonalCover, diagonalCoverProbes, ledgerCoverRange);
          await expectDiagonalCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, diagonalLetter, diagonalLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, diagonalCv, diagonalCvProbes, cvRange);
          return;
        }
        if (ribbonCover && ribbonLetter && ribbonCv) {
          await expectHumanInteriorPaint(pdf, ribbonCover, ribbonCoverProbes, ledgerCoverRange);
          await expectRibbonCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, ribbonLetter, ribbonLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, ribbonCv, ribbonCvProbes, cvRange);
          return;
        }
        if (coveCover && coveLetter && coveCv) {
          await expectHumanInteriorPaint(pdf, coveCover, coveCoverProbes, ledgerCoverRange);
          await expectCoveCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, coveLetter, coveLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, coveCv, coveCvProbes, cvRange);
          return;
        }
        if (orbitCover && orbitLetter && orbitCv) {
          await expectHumanInteriorPaint(pdf, orbitCover, orbitCoverProbes, ledgerCoverRange);
          await expectOrbitCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, orbitLetter, orbitLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, orbitCv, orbitCvProbes, cvRange);
          return;
        }
        if (prismCover && prismLetter && prismCv) {
          await expectHumanInteriorPaint(pdf, prismCover, prismCoverProbes, ledgerCoverRange);
          await expectPrismCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, prismLetter, prismLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, prismCv, prismCvProbes, cvRange);
          return;
        }
        if (ledgerCover && ledgerLetter && ledgerCv) {
          await expectHumanInteriorPaint(pdf, ledgerCover, ledgerCoverProbes, ledgerCoverRange);
          await expectLedgerCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, ledgerLetter, ledgerLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, ledgerCv, ledgerCvProbes, cvRange);
          return;
        }
        if (verlauf3Cover && verlauf3Letter && verlauf3Cv) {
          await expectHumanInteriorPaint(pdf, verlauf3Cover, verlauf3CoverProbes, { first: 1, total: pages.length });
          await expectVerlaufCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, verlauf3Letter, verlauf2LetterProbes, letterRange);
          await expectVerlaufOwnCvPaintParity(pdf, verlauf3Cv, cvRange);
          return;
        }
        if (verlauf2Cover && verlauf2Letter && verlauf2Cv) {
          await expectHumanInteriorPaint(pdf, verlauf2Cover, verlauf2CoverProbes, { first: 1, total: pages.length });
          await expectVerlaufCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, verlauf2Letter, verlauf2LetterProbes, letterRange);
          await expectVerlaufOwnCvPaintParity(pdf, verlauf2Cv, cvRange);
          return;
        }
        if (warm3Cover && warm3Letter && warm3Cv) {
          await expectHumanInteriorPaint(pdf, warm3Cover, warm3CoverProbes, { first: 1, total: pages.length });
          await expectWarm3CoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, warm3Letter, warm3LetterProbes, letterRange);
          await expectWarm3CvPaintParity(pdf, warm3Cv, cvRange);
          return;
        }
        if (warm2Cover && warm2Letter && warm2Cv) {
          await expectHumanInteriorPaint(pdf, warm2Cover, warm2CoverProbes, { first: 1, total: pages.length });
          await expectWarm2CoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, warm2Letter, warm2LetterProbes, letterRange);
          await expectWarm2CvPaintParity(pdf, warm2Cv, cvRange);
          return;
        }
        if (studio2Cover && studio2Letter && studio2Cv) {
          await expectHumanInteriorPaint(pdf, studio2Cover, studio2CoverProbes, { first: 1, total: pages.length });
          await expectStudio2CoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, studio2Letter, studio2LetterProbes, letterRange);
          await expectStudio2CvPaintParity(pdf, studio2Cv, cvRange);
          return;
        }
        if (violetPulseCover && violetPulseLetter && violetPulseCv) {
          await expectHumanInteriorPaint(pdf, violetPulseCover, violetPulseCoverProbes, { first: 1, total: pages.length });
          await expectVioletPulseCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, violetPulseLetter, violetPulseLetterProbes, letterRange);
          await expectVioletPulseCvPaintParity(pdf, violetPulseCv, cvRange);
          return;
        }
        if (sunriseCover && sunriseLetter && sunriseCv) {
          await expectHumanInteriorPaint(pdf, sunriseCover, sunriseCoverProbes, { first: 1, total: pages.length });
          await expectSunriseCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, sunriseLetter, sunriseLetterProbes, letterRange);
          await expectSunriseCvPaintParity(pdf, sunriseCv, cvRange);
          return;
        }
        if (horizonCover && horizonLetter && horizonCv) {
          await expectHumanInteriorPaint(pdf, horizonCover, horizonCoverProbes, { first: 1, total: pages.length });
          await expectHorizonCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, horizonLetter, horizonLetterProbes, letterRange);
          await expectHorizonCvPaintParity(pdf, horizonCv, cvRange);
          return;
        }
        if (glowCover && glowLetter && glowCv) {
          await expectHumanInteriorPaint(pdf, glowCover, glowCoverProbes, { first: 1, total: pages.length });
          await expectGlowCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, glowLetter, glowLetterProbes, letterRange);
          await expectGlowCvPaintParity(pdf, glowCv, long, cvRange);
          return;
        }
        if (edgeCover && edgeLetter && edgeCv) {
          await expectHumanInteriorPaint(pdf, edgeCover, edgeCoverProbes, { first: 1, total: pages.length });
          await expectEdgeCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, edgeLetter, edgeLetterProbes, letterRange);
          await expectEdgeCvPaintParity(pdf, edgeCv, cvRange);
          return;
        }
        if (citrusCover && citrusLetter && citrusCv) {
          await expectHumanInteriorPaint(pdf, citrusCover, citrusCoverProbes, { first: 1, total: pages.length });
          await expectCitrusCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, citrusLetter, citrusLetterProbes, letterRange);
          await expectCitrusCvPaintParity(pdf, citrusCv, cvRange);
          return;
        }
        if (verlaufCover && verlaufLetter && verlaufCv) {
          await expectHumanInteriorPaint(pdf, verlaufCover, verlaufCoverProbes, {first: 1, total: pages.length});
          await assertVerlaufCoverPhotoMarker(pdf);
          await expectHumanInteriorPaint(pdf, verlaufLetter, verlaufLetterProbes, letterRange);
          await expectVerlaufCvPaintParity(pdf, verlaufCv, cvRange);
          await expectVerlaufCvRubricWash(pdf, pages.length, cvPage);
          return;
        }
        if (auroraLetter && auroraCv) {
          await expectAuroraCoverPaint(pdf, false, pages.length);
          await expectAuroraCoverMarker(pdf);
          await expectHumanInteriorPaint(pdf, auroraLetter, AURORA_LETTER_PAINT_PROBES, letterRange);
          await expectHumanInteriorPaint(pdf, auroraCv, AURORA_CV_PAINT_PROBES, cvRange);
          return;
        }
        if (neonDossierLetter && neonDossierCv) {
          await expectNeonCoverPaint(pdf, true, pages.length, true);
          await expectNeonInteriorPaint(pdf, neonDossierLetter, neonDossierLetterProbes, !long, letterRange);
          await expectNeonInteriorPaint(pdf, neonDossierCv, neonCvPaintProbes, true, cvRange);
          return;
        }
        if (studioLetterPaint) {
          await expectStudioCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, studioLetterPaint, studioLetterProbes, letterRange);
          await expectStudioCvPaint(pdf, long, cvRange);
          return;
        }
        if (sonneLetterPaint) {
          await expectSonneCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, sonneLetterPaint, sonneLetterProbes, letterRange);
          await expectSonneCvPaint(pdf, long, cvRange);
          return;
        }
        if (kolumneLetterPaint) {
          await expectKolumneCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, kolumneLetterPaint, kolumneLetterProbes, letterRange);
          await expectKolumneCvPaint(pdf, long, cvRange);
          return;
        }
        if (blockigLetterPaint) {
          await expectBlockigCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, blockigLetterPaint, blockigLetterProbes, letterRange);
          await expectBlockigCvPaint(pdf, long, cvRange);
          return;
        }
        if (colorfulLetterPaint) {
          await expectColorfulCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, colorfulLetterPaint, colorfulLetterProbes, letterRange);
          await expectColorfulCvPaint(pdf, long, cvRange);
          return;
        }
        if (studio3LetterPaint) {
          await expectStudio3CoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, studio3LetterPaint, studio3LetterProbes, letterRange);
          await expectStudio3CvPaint(pdf, long, cvRange);
          return;
        }
        if (edelDarkLetterPaint) {
          await expectEdelDarkCoverPaint(pdf, true, pages.length);
          await expectHumanInteriorPaint(pdf, edelDarkLetterPaint, EDEL_DARK_PAINT_PROBES, letterRange);
          await expectEdelDarkInteriorFrame(pdf, long, letterRange);
          await expectEdelDarkCvPaint(pdf, long, cvRange);
          return;
        }
        if (forestLetterPaint) {
          await expectForestCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(pdf, forestLetterPaint, forestLetterProbes, letterRange);
          await expectForestCvPaint(pdf, long, true, cvRange);
          return;
        }
        if (rahmenLetterPaint && rahmenCvPaint) {
          await expectRahmenCoverPaint(pdf, true, pages.length);
          await expectHumanInteriorPaint(pdf, rahmenLetterPaint, rahmenLetterProbes, letterRange);
          await expectHumanInteriorPaint(pdf, rahmenCvPaint, RAHMEN_CV_PROBES, cvRange);
          return;
        }
        if (welleLetterPaint) {
          await expectHorizontCoverPaint(pdf, true, pages.length);
          await expectHumanInteriorPaint(pdf, welleLetterPaint, welleProbes, letterRange);
          await expectHorizontCvPaint(pdf, long, { ...cvRange, custom: false });
          return;
        }
        if (edelLetterPaint) {
          await expectEdelCoverPaint(pdf, true, pages.length);
          await expectHumanInteriorPaint(pdf, edelLetterPaint, edelProbes, letterRange);
          await expectEdelLetterMarks(pdf, long, letterRange);
          await expectEdelCvPaint(pdf, long, { ...cvRange, custom: false });
          return;
        }
        if (monoLetterPaint) {
          await expectMonoLuxeCoverPaint(pdf, true, false, pages.length);
          await expectHumanInteriorPaint(pdf, monoLetterPaint, monoProbes, letterRange);
          await expectMonoLuxeCvPaint(pdf, long, { ...cvRange, custom: false });
          return;
        }
        if (warmLetterPaint && warmCover) {
          const badge = await expectWarmCoverPaint(pdf, true, pages.length);
          badge.forEach((v, i) =>
            expect(Math.abs(v - warmCover[i]), `Warm badge feature ${i}`).toBeLessThanOrEqual(
              i < 4 ? 6 : 14,
            ),
          );
          await expectHumanInteriorPaint(pdf, warmLetterPaint, warmProbes, letterRange);
          await expectWarmCvPaint(pdf, long, { ...cvRange, custom: false });
          return;
        }
        if (editorial) {
          await expectEditorialCoverPaint(pdf, true, pages.length, true);
          await expectEditorialInteriorPaint(pdf, long, false, letterRange);
          await expectEditorialInteriorPaint(pdf, long, true, { ...cvRange, custom: false });
          return;
        }
        if (humanLetterPaint && humanCvPaint) {
          await expectHumanCoverPaint(pdf, true, pages.length, true);
          await expectHumanInteriorPaint(
            pdf,
            humanLetterPaint,
            HUMAN_LETTER_PAINT_PROBES,
            letterRange,
          );
          await expectHumanInteriorPaint(pdf, humanCvPaint, HUMAN_CV_PAINT_PROBES, cvRange);
          return;
        }
        if (!serioes) return expectBriefVisibleCrop(pdf, "cover");
        await expectSerioesCoverPaint(pdf, true, { custom: long, photoMarker: true });
        await expectSerioesInteriorPaint(pdf, long, false, { start: 2, end: cvPage - 1 });
        await expectSerioesInteriorPaint(pdf, false, true, { start: cvPage, end: pages.length });
      };
      await checkPaint(sourcePdf);
      const checkContact = async (pdf: string, photo: number[] | undefined) => {
        if (!measuredLeftPhoto || !photo) return;
        const [x0, y0, , , , , x1, , , , , y1] = photo;
        const rail = [x0, y0, x1 - x0 + 1, y1 - y0 + 1].map((v) => (v * 25.4) / 96);
        await expectLeftPortraitContact(pdf, rail, cvPage);
      };
      const scopedPhotoRegion = colorful ? [29, 26, 30, 37.5] : blockig ? [27, 24, 30, 37.5] : kolumne ? [78, 24, 27, 34] : sonne ? [20, 24, 27, 34] : studio ? [80, 24, 27, 34] : neon ? [20, 24, 27, 34] :
        // Edge's thin blue frame can match the synthetic portrait's blue pixels.
        // The canonical short/long Web portrait is x17.1–46.6, y24–61 mm.
        prism || orbit || cove || ribbon || diagonal || gallery ? [14, 20, 42, 50] : ledger ? [14, 22, 42, 48] : verlauf2 || verlauf3 ? [14, 22, 42, 46] : warm3 ? [20, 23, 34, 40] : warm2 ? [20, 23, 31, 38] : studio2 ? [68, 23, 32, 41] : horizon || sunrise || violetPulse ? [15, 23, 34, 40] : edge || glow ? [17, 24, 30, 37.5] : undefined;
      const crop = await expectBriefVisibleCrop(sourcePdf, cvMode, cvPage, 8, scopedPhotoRegion);
      await checkContact(sourcePdf, crop);
      if (measuredLeftPhoto && crop) {
        const browserPages = await readPages(browserPdf);
        expect(browserPages).toHaveLength(pages.length);
        if (!human) await checkPaint(browserPdf);
        const browserCrop = await expectBriefVisibleCrop(
          browserPdf,
          cvMode,
          cvPage,
          forest || edelDark || studio3 ? 15 : edel || welle || rahmen ? 14 : editorial || warm || mono ? 13 : 8,
          scopedPhotoRegion,
        );
        if (!browserCrop) throw Error("Missing browser portrait");
        crop.forEach((v, i) =>
          expect(
            Math.abs(v - browserCrop[i]),
            "CV photo matches the browser PDF",
          ).toBeLessThanOrEqual(3),
        );
      }
      const words = await visibleWords(sourcePdf);
      let prior = source;
      for (let i = 1; i <= 2; i++) {
        const saved = info.outputPath(`save-${i}.docx`);
        const pdf = info.outputPath(`save-${i}.pdf`);
        await writer(prior, saved, "docx");
        await writer(saved, pdf, "pdf");
        expect(fieldTags(await readDocxDocument(saved))).toEqual(tags);
        expect(await visibleWords(pdf)).toEqual(words);
        if (warmSenderPositions) {
          const actual = (await readTextPages(pdf))[1];
          const lines = [
            input.letter.data.absenderName,
            input.letter.data.absenderAdresse,
            input.letter.data.absenderPlzOrt,
            input.letter.data.absenderTelefon,
            input.letter.data.absenderEmail,
          ];
          lines.forEach((value, j) => {
            const match = actual.find(
              (item) => item.str.includes(value) && 297 - (item.transform[5] * 25.4) / 72 < 52,
            );
            expect(match).toBeDefined();
            expect(
              Math.abs(297 - (match!.transform[5] * 25.4) / 72 - warmSenderPositions![j]),
            ).toBeLessThanOrEqual(0.6);
          });
        }
        await requirePhotos(saved);
        await checkPaint(pdf);
        const after = await expectBriefVisibleCrop(pdf, cvMode, cvPage, 8, edge || glow || horizon || sunrise || violetPulse || studio2 || warm2 || warm3 || verlauf2 || verlauf3 || ledger || prism || orbit || cove || ribbon || diagonal || gallery ? scopedPhotoRegion : undefined);
        await checkContact(pdf, after);
        if (crop && after)
          after.forEach((v, index) => expect(Math.abs(v - crop[index])).toBeLessThanOrEqual(2));
        prior = saved;
      }
    }
    if (measuredLeftPhoto && long) {
      const open = () => page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      await open();
      await dialog.getByRole("radio", { name: /Projektdatei \(JSON\)/ }).click();
      const pendingJson = page.waitForEvent("download");
      await dialog.getByRole("button", { name: /Projekt speichern/ }).click();
      const json = info.outputPath(`${template}-backup.json`);
      await (await pendingJson).saveAs(json);
      const data = JSON.parse(await readFile(json, "utf8"));
      expect([data.cover.template, data.letter.design.template, data.cv.design.template]).toEqual([
        template,
        template,
        template,
      ]);
      expect(data.cover.data.foto).toBe(coverPhoto);
      expect(data.cover.data.ort).toBe(input.cover.data.ort);
      expect(data.cover.data.datum).toBe(input.cover.data.datum);
      expect(data.cv.data.person.foto).toBe(cvPhoto);
      expect(data.letter.data.bodyMode).toBe("unified-v1");
      page.once("dialog", (event) => void event.accept());
      const reloaded = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
      await page.locator('input[type="file"][accept*="json"]').setInputFiles(json);
      await reloaded;
      await open();
      await expect(docx).toBeEnabled();
      await docx.click();
      const pendingRestored = page.waitForEvent("download", { timeout: 20_000 });
      await dialog.getByRole("button", { name: "DOCX herunterladen", exact: true }).click();
      const restored = info.outputPath("restored.docx");
      await (await pendingRestored).saveAs(restored);
      expect(await readDocxDocument(restored)).toEqual(xml);
      await requirePhotos(restored);
    }
  });
}
