import { expect, test } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { importNativeDossier, waitForNativeEditorSaved } from "../e2e/support/native-docx-fixture";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { documentRoots } from "./pagination-browser";

const out = "artifacts/sidebar-free-photo";
for (const k of [
  { tag: "left", right: false, x: 12, y: 38, width: 28, pages: 1 },
  { tag: "right", right: true, x: 160, y: 70, width: 28, pages: 2 },
]) {
  test(`actual sidebar free portrait ${k.tag}`, async ({ page }) => {
    const c = createCanvas(156, 208);
    const ctx = c.getContext("2d");
    const h = ctx.createLinearGradient(0, 0, 156, 0);
    h.addColorStop(0, "#120011");
    h.addColorStop(1, "#f000dc");
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, 156, 208);
    const v = ctx.createLinearGradient(0, 0, 0, 208);
    v.addColorStop(0, "#00200000");
    v.addColorStop(1, "#00e800ee");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 156, 208);
    await importNativeDossier(page, (p) => {
      p.cv.data.person.foto = c.toDataURL("image/png");
      p.cv.portableState.mirrored = k.right;
      p.cv.portableState.infoPosition = k.right ? "mirrored" : "standard";
      p.cv.portableState.photoStyle = {
        shape: "portrait",
        zoom: 1.65,
        x: 77,
        y: 25,
        borderWidth: 0.5,
      };
      p.cv.portableState.photoPlacement = {
        mode: "frei",
        xMm: k.x,
        yMm: k.y,
        widthMm: k.width,
        frameColor: "#6430a2",
      };
      if (k.pages === 2) {
        Object.assign(p.cv.data, {
          sectionLayouts: {
            hobbys: { page: 2, width: "full", positioning: "flow", packing: "rows" },
          },
        });
      }
    });
    await page.goto("http://127.0.0.1:4173/lebenslauf");
    await waitForNativeEditorSaved(page);
    await page.evaluate(() => document.fonts.ready);
    const cv = page.locator(documentRoots("cv").web).first();
    await expect(cv.locator("[data-cv-page]")).toHaveCount(k.pages);
    const photo = cv.locator('[data-cv-page="0"] [data-cv-photo-free]');
    await expect(photo).toHaveCount(1);
    const frame = await photo.evaluate((el) => {
      const p = el.closest("[data-cv-page]")!.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return [
        ((b.left - p.left) * 210) / p.width,
        ((b.top - p.top) * 297) / p.height,
        (b.width * 210) / p.width,
        (b.height * 297) / p.height,
      ];
    });
    await mkdir(out, { recursive: true });
    for (const [label, file] of [
      ["PDF", "cv.pdf"],
      ["DOCX", "cv.docx"],
      ["Dossier DOCX", "dossier.docx"],
    ]) {
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const item = page.getByRole("menuitem", { name: label, exact: true });
      const title = await item.getAttribute("title");
      expect(await item.isEnabled(), title ?? label).toBe(true);
      const download = page.waitForEvent("download", { timeout: 12000 });
      await item.click();
      await (await download).saveAs(`${out}/${k.tag}-${file}`);
      if (file.endsWith(".docx")) {
        const entries = readZipEntries(await readFile(`${out}/${k.tag}-${file}`));
        const xml = new TextDecoder().decode(
          entries.find((e) => e.name === "word/document.xml")?.bytes,
        );
        const photo = xml
          .match(/<wp:anchor\b[^>]*>[\s\S]*?<\/wp:anchor>/g)
          ?.find((a) => a.includes('name="cv.person.photo"'));
        expect(photo).toContain('<wp:positionV relativeFrom="margin">');
        expect(photo).toContain(`<wp:positionH relativeFrom="${k.right ? "margin" : "page"}">`);
        expect(photo).toContain("<a:tile ");
        expect(photo).toContain("<wp:wrapNone/>");
      }
    }
    await writeFile(`${out}/${k.tag}.json`, JSON.stringify({ frame, cvPages: k.pages }));
  });
}
