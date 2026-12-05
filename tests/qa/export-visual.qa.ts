import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  registeredAppCoverProfile,
  registeredAppCvProfile,
  registeredAppLetterProfile,
} from "../../src/lib/docx-next/templates";
import {
  BASE_URL,
  GALLERY_CASES,
  galleryBaseName,
  waitEditorReady,
} from "../e2e/support/dossier-gallery-shared";
import { importNativeDossier } from "../e2e/support/native-docx-fixture";
import { galleryInputHash } from "./dossier-gallery-docx";

const out = process.env.CVCC_VISUAL_OUT ?? "artifacts/export-visual";
for (const [index, item] of GALLERY_CASES.entries()) {
  test(`Dreiervergleich ${item.id}`, async ({ page }) => {
    page.on("requestfailed", (req) => {
      if (req.failure()?.errorText !== "net::ERR_ABORTED")
        console.log(req.failure()?.errorText, req.url());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) console.log(res.status(), res.url());
    });
    const dir = join(out, galleryBaseName(index, item.label));
    await mkdir(dir, { recursive: true });
    await page.goto(BASE_URL);
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 120;
      canvas.height = 180;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#dd6758";
      ctx.fillRect(0, 0, 120, 180);
      ctx.fillStyle = "#4a87b4";
      ctx.fillRect(60, 0, 60, 180);
      ctx.fillStyle = "#e6c062";
      ctx.fillRect(0, 125, 120, 55);
      return canvas.toDataURL();
    });
    const project = await importNativeDossier(page, (p) => {
      p.cover.template = item.id;
      p.cover.font = registeredAppCoverProfile(item.id)?.font ?? "sans";
      Object.assign(p.cover, { colors: {}, layout: {} });
      Object.assign(p.cover.data, { foto: photo });
      p.cover.data.ort = p.cover.data.datum = "";
      p.letter.design.template = item.id;
      p.letter.design.font = p.letter.design.fontOverride =
        registeredAppLetterProfile(item.id)?.font ?? "sans";
      Object.assign(p.letter.design, { colors: {} });
      p.cv.design.template = item.id;
      p.cv.design.font = registeredAppCvProfile(item.id)?.font ?? "sans";
      Object.assign(p.cv.design, { colors: {} });
      p.cv.data.sectionLayouts = {};
      p.cv.data.person.foto = photo;
      p.cv.portableState.layout = "classic";
      for (const settings of [p.chrome.shared, p.chrome.cv, p.chrome.letter]) {
        Object.assign(settings, { headerMode: "compact", headerHeightMm: 4, headerGapMm: 4 });
      }
    });
    await writeFile(join(dir, "fixture.json"), JSON.stringify(project));
    for (const [part, route, selector] of [
      ["cover", "titelblatt", 'main [data-dossier-document="cover"]'],
      ["letter", "anschreiben", "main [data-letter-document-pages] [data-letter-page]"],
      ["cv", "lebenslauf", '[data-export-mode="false"] [data-cv-page]'],
    ]) {
      await page.goto(`${BASE_URL}/${route}`, { waitUntil: "domcontentloaded" });
      try {
        await waitEditorReady(page);
      } catch {
        await page.reload({ waitUntil: "domcontentloaded" });
        await waitEditorReady(page);
      }
      await page.evaluate(() => document.fonts.ready);
      const sheet = page.locator(selector);
      await expect(sheet).toHaveCount(1);
      await sheet.screenshot({ path: join(dir, `app-${part}.png`), animations: "disabled" });
    }
    await page.goto(BASE_URL);
    const inputHash = await galleryInputHash(page);
    const opener = page.getByRole("button", { name: /Gesamtdossier herunterladen/ });
    await opener.click();
    const pdfButton = page.getByRole("button", { name: "PDF herunterladen", exact: true });
    await expect(pdfButton).toBeEnabled({ timeout: 30_000 });
    const pdf = page.waitForEvent("download", { timeout: 65_000 });
    await pdfButton.click();
    await (await pdf).saveAs(join(dir, "app-export.pdf"));
    if (!(await page.getByRole("dialog").isVisible())) await opener.click();
    await page
      .getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)" })
      .click({ timeout: 7_000 })
      .catch(async (error) => {
        throw new Error(
          (await page.locator("[data-dossier-export-check]").textContent({ timeout: 2_000 })) ??
            String(error),
        );
      });
    const docxButton = page.getByRole("button", { name: "DOCX herunterladen", exact: true });
    await expect(docxButton).toBeEnabled({ timeout: 30_000 });
    const docx = page.waitForEvent("download", { timeout: 45_000 });
    await docxButton.click();
    await (await docx).saveAs(join(dir, "dossier.docx"));
    expect(await galleryInputHash(page)).toBe(inputHash);
  });
}
