import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  applyGalleryCase,
  BASE_URL,
  GALLERY_CASES,
  seedCanonicalDossier,
} from "../e2e/support/dossier-gallery-shared";
import { captureGalleryDocx, galleryInputHash } from "./dossier-gallery-docx";
import { readDocxDocument, readTextPages, writer } from "./docx-writer";

const warmCases = GALLERY_CASES.filter(({ id }) => ["freundlich", "warm2", "warm3"].includes(id));
const ids = Array.from({ length: 16 }, (_, index) => String(index + 1).padStart(2, "0"));
const tags = (xml: string) =>
  Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();

const normalizedPages = (pages: Awaited<ReturnType<typeof readTextPages>>) =>
  pages.map((items) =>
    items
      .map((item) => item.str)
      .join(" ")
      .replaceAll("\uF0B7", "•")
      .replace(/\s+/g, " ")
      .trim(),
  );

function referenceBaseline(page: Awaited<ReturnType<typeof readTextPages>>[number]) {
  const positions = page
    .filter((item) => item.str.trim() === "Referenzen")
    .map((item) => item.transform[5]);
  expect(positions, "one References heading on the short CV page").toHaveLength(1);
  return positions[0];
}

const cases = warmCases.flatMap((warm) =>
  (warm.id === "freundlich" ? ["short", "long"] : ["short", "long", "no-photo"]).map((length) => ({
    warm,
    length,
  })),
);
for (const { warm, length } of cases) {
  test(`Warm DOCX gallery retains pages and fields: ${warm.id} ${length}`, async ({
    page,
  }, info) => {
    const dir = info.outputPath("writer");
    await mkdir(dir, { recursive: true });
    const stored = await seedCanonicalDossier(page);
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 80;
      canvas.height = 100;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#c94838";
      context.fillRect(0, 0, 80, 100);
      context.fillStyle = "#246baf";
      context.fillRect(40, 0, 40, 100);
      context.fillStyle = "#e5c551";
      context.fillRect(0, 70, 80, 30);
      return canvas.toDataURL("image/png");
    });
    stored.cover.data.foto = stored.cv.data.person.foto = length === "no-photo" ? "" : photo;
    if (length === "long") {
      for (const id of ids)
        stored.cv.data.erfahrung.push({
          id: `qa-warm-${id}`,
          zeit: "2026",
          titel: `WarmPraktikum${id}`,
          ort: "Synthetischer QA-Betrieb",
          beschreibung:
            "Projektarbeit, Teamübergabe und nachvollziehbare Dokumentation. ".repeat(5) +
            `WarmAbschluss${id}`,
        });
    }
    await applyGalleryCase(page, stored, warm);
    await page.evaluate((variant) => {
      localStorage.setItem(
        "lebenslauf:photo:v2",
        JSON.stringify({ shape: "circle", zoom: 1.35, x: 30, y: 70, borderWidth: 0.3 }),
      );
      // Match the gallery’s template-default portrait rail rather than the seed’s free image.
      if (variant !== "freundlich")
        localStorage.setItem("lebenslauf:photo-place:v1", JSON.stringify({ mode: "auto" }));
    }, warm.id);
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    const inputHash = await galleryInputHash(page);
    const appPdf = join(dir, "app.pdf");
    if (length === "short" && warm.id === "freundlich") {
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      const button = page.getByRole("dialog").getByRole("button", {
        name: "PDF herunterladen",
        exact: true,
      });
      await expect(button).toBeEnabled({ timeout: 30_000 });
      const download = page.waitForEvent("download");
      await button.click();
      await (await download).saveAs(appPdf);
    }
    const capture = await captureGalleryDocx(page, dir, length, warm.id);
    expect(capture.regular.status).toBe("blocked");
    expect(capture.preview.status).toBe("exported");
    expect(await galleryInputHash(page)).toBe(inputHash);

    const original = join(dir, `${length}--preview.docx`);
    const firstPdf = join(dir, "first.pdf");
    const saved = join(dir, "saved.docx");
    const reopened = join(dir, "reopened.pdf");
    await writer(original, firstPdf, "pdf");
    await writer(original, saved, "docx");
    await writer(saved, reopened, "pdf");

    const [first, after] = await Promise.all([readTextPages(firstPdf), readTextPages(reopened)]);
    expect(normalizedPages(after)).toEqual(normalizedPages(first));
    const originalTags = tags(await readDocxDocument(original));
    expect(originalTags).toContain("cv.section.referenzen.heading");
    expect(tags(await readDocxDocument(saved))).toEqual(originalTags);

    if (length !== "long") {
      expect(first).toHaveLength(3);
      if (warm.id !== "freundlich") {
        const [cover, letter, cv] = normalizedPages(after);
        expect(cover).toContain(stored.cv.data.person.email);
        expect(cover).toContain("Motivationsschreiben");
        expect(cover).toContain("Zeugnis");
        expect(letter).toContain("Guten Tag Herr Weber");
        expect(cv).toContain("Referenzen");
        expect(cv).toContain("079 555 12 34");
        // The native image wraps normal text, but not table cells in Writer.
        // Keep both contact rows to its right on open and after saving.
        for (const cvPage of [first[2], after[2]]) {
          const positions = [stored.cv.data.person.adresse, stored.cv.data.person.email].map(
            (field) => {
              const value = cvPage.find((item) => item.str.includes(field));
              expect(value, field).toBeDefined();
              return (value!.transform[4] * 25.4) / 72;
            },
          );
          const leftMm = Math.min(...positions);
          if (length === "no-photo") expect(leftMm).toBeLessThan(32);
          else expect(leftMm).toBeGreaterThan(61);
        }
        return;
      }
      // The last white contact row must stay above the bottom of the
      // 32 mm dark header band, not merely survive in extracted PDF text.
      for (const cvPage of [first[2], after[2]]) {
        const email = cvPage.find((item) => item.str.includes(stored.cv.data.person.email));
        expect(email, "visible contact email in the header").toBeDefined();
        const mmFromTop = 297 - (email!.transform[5] * 25.4) / 72;
        const inkBottom = mmFromTop + (email!.height * 0.28 * 25.4) / 72;
        expect(inkBottom).toBeLessThan(32);
      }
      const app = await readTextPages(appPdf);
      expect(app).toHaveLength(3);
      // The older native single-line spacing drifted by over 30 mm by the
      // References heading. The test compares actual same-input PDF baselines.
      const driftMm =
        (Math.abs(referenceBaseline(first[2]) - referenceBaseline(app[2])) * 25.4) / 72;
      expect(driftMm).toBeLessThan(25);
      expect(Math.abs(referenceBaseline(first[2]) - referenceBaseline(after[2]))).toBeLessThan(0.5);
    } else {
      expect(first.length).toBeGreaterThan(3);
      const [cover, letter] = normalizedPages(after);
      expect(cover).toContain("Zeugnis");
      expect(letter).toContain("Guten Tag Herr Weber");
      const text = normalizedPages(after).join(" ");
      expect(text.match(/WarmPraktikum\d+/g)).toEqual(ids.map((id) => `WarmPraktikum${id}`));
      expect(text.match(/WarmAbschluss\d+/g)).toEqual(ids.map((id) => `WarmAbschluss${id}`));
    }
  });
}
