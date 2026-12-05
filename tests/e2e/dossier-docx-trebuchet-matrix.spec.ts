import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { defaultCvLayoutForTemplate } from "../../src/components/cv/layout";
import { DEFAULT_DOSSIER_CHROME_OPTIONS } from "../../src/lib/dossier-chrome";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { GALLERY_CASES } from "./support/dossier-gallery-shared";
import { importNativeDossier } from "./support/native-docx-fixture";

const out = process.env.CVCC_TREBUCHET_OUT;
const currentFont = 'w:ascii="Trebuchet MS"';

async function verifyFile(file: Buffer, template: string, name: string, parts: number) {
  const decoder = new TextDecoder();
  const entries = readZipEntries(file);
  const main = entries.find((entry) => entry.name === "word/document.xml")!;
  expect((decoder.decode(main.bytes).match(/<w:sectPr>/g) ?? []).length).toBe(parts);
  expect(decoder.decode(main.bytes)).toContain(currentFont);
  for (const entry of entries.filter(({ name }) =>
    /^word\/(document|styles|header[^/]*|footer[^/]*)\.xml$/.test(name),
  )) {
    for (const tag of decoder.decode(entry.bytes).matchAll(/<w:rFonts\b[^>]*\/>/g))
      expect(tag[0], entry.name).toContain(currentFont);
  }
  const fontTable = decoder.decode(
    entries.find(({ name }) => name === "word/fontTable.xml")!.bytes,
  );
  expect(fontTable.match(/<w:font w:name="/g)?.length).toBe(1);
  expect(fontTable).toContain('w:name="Trebuchet MS"');
  if (out) {
    const dir = join(out, template);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${name}.docx`), file);
  }
}

for (const item of GALLERY_CASES) {
  test(`Trebuchet MS im regulären Word-Download: ${item.id}`, async ({ page }) => {
    test.setTimeout(150_000);
    await importNativeDossier(page, (p) => {
      p.cover.template = p.letter.design.template = p.cv.design.template = item.id;
      p.cover.font = p.letter.design.font = p.cv.design.font = "freundlich";
      p.letter.design.fontOverride = "freundlich";
      Object.assign(p.cover, { colors: {}, layout: {} });
      p.cover.data.ort = p.cover.data.datum = "";
      p.letter.design.colors = {};
      p.cv.design.colors = {};
      p.cv.data.sectionLayouts = {};
      p.cv.portableState.layout = defaultCvLayoutForTemplate(item.id);
      for (const settings of [p.chrome.shared, p.chrome.cv, p.chrome.letter])
        Object.assign(settings, DEFAULT_DOSSIER_CHROME_OPTIONS);
    });
    // Use the same saved-state availability and export functions as both menus.
    // The canonical Brief browser spec covers the actual download buttons.
    const result = await page.evaluate(async () => {
      const sourceUrl = "/src/lib/docx-next/app-source.ts";
      const exportUrl = "/src/lib/dossier-docx-next-export.ts";
      const source = await import(sourceUrl);
      const exporter = await import(exportUrl);
      const snapshots = () =>
        ["titelblatt:v3", "anschreiben:v1", "lebenslauf:v1"].map((key) =>
          localStorage.getItem(key),
        );
      const before = snapshots();
      const files: Array<{ name: string; encoded?: string; error?: string }> = [];
      for (const part of ["cover", "letter", "cv", undefined] as const) {
        const name = part ?? "dossier";
        const availability = source.savedAppDocxNextAvailability(part);
        if (!availability.available) {
          files.push({ name, error: availability.reason });
          continue;
        }
        try {
          const { blob } = await exporter.createSavedDossierDocxNext(part);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let result = "";
          for (let i = 0; i < bytes.length; i += 8192)
            result += String.fromCharCode(...bytes.subarray(i, i + 8192));
          files.push({ name, encoded: btoa(result) });
        } catch (error) {
          files.push({ name, error: String(error) });
        }
      }
      return { files, changed: JSON.stringify(before) !== JSON.stringify(snapshots()) };
    });
    expect(result.changed).toBe(false);
    for (const entry of result.files) {
      expect.soft(entry.error, `${item.id}/${entry.name}`).toBeUndefined();
      if (entry.encoded)
        await verifyFile(
          Buffer.from(entry.encoded, "base64"),
          item.id,
          entry.name,
          entry.name === "dossier" ? 3 : 1,
        );
    }
  });
}
