import { expect, test } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { importNativeDossier, waitForNativeEditorSaved } from "../e2e/support/native-docx-fixture";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { documentRoots } from "./pagination-browser";

const out = "artifacts/sidebar-free-photo";
function fixturePhoto(format: "png" | "jpeg" | "webp") {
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
  return c.toDataURL(`image/${format}`);
}

function downloadSourcePhoto(directory: string, tag: string, format: string, source: string) {
  return writeFile(
    `${directory}/${tag}-source.${format}`,
    Buffer.from(source.split(",")[1], "base64"),
  );
}

for (const k of [
  {
    tag: "left",
    right: false,
    x: 12,
    y: 38,
    width: 28,
    pages: 1,
    shape: "portrait",
    format: "png",
    border: 0.5,
  },
  {
    tag: "right",
    right: true,
    x: 160,
    y: 70,
    width: 28,
    pages: 2,
    shape: "portrait",
    format: "png",
    border: 0.5,
  },
  {
    tag: "right-jpeg-square",
    right: true,
    x: 12,
    y: 22,
    width: 24,
    pages: 1,
    shape: "square",
    format: "jpeg",
    border: 0.7,
  },
  {
    tag: "left-webp-circle",
    right: false,
    x: 7,
    y: 248,
    width: 25,
    pages: 2,
    shape: "circle",
    format: "webp",
    border: 1.1,
  },
] as const) {
  test(`actual sidebar free portrait ${k.tag}`, async ({ page }) => {
    const source = fixturePhoto(k.format);
    await importNativeDossier(page, (p) => {
      p.cv.data.person.foto = source;
      p.cv.portableState.mirrored = k.right;
      p.cv.portableState.infoPosition = k.right ? "mirrored" : "standard";
      p.cv.portableState.photoStyle = {
        shape: k.shape,
        zoom: 1.65,
        x: 77,
        y: 25,
        borderWidth: k.border,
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
    await expect(cv).toHaveAttribute("data-cv-photo-shape", k.shape);
    await expect(photo.locator("img")).toHaveAttribute(
      "src",
      new RegExp(`^data:image/${k.format}`),
    );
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
    for (const [actual, expected] of [
      [frame[0], k.right ? 210 - k.x - k.width : k.x],
      [frame[1], k.y],
      [frame[2], k.width],
    ]) {
      expect(Math.abs(actual - expected)).toBeLessThanOrEqual(0.15);
    }
    await mkdir(out, { recursive: true });
    await downloadSourcePhoto(out, k.tag, k.format, source);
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
    await writeFile(
      `${out}/${k.tag}.json`,
      JSON.stringify({ frame, cvPages: k.pages, shape: k.shape, format: k.format }),
    );
  });
}

test("actual Modern standalone cover keeps original photo and cropped shape", async ({ page }) => {
  const source = fixturePhoto("png");
  await importNativeDossier(page, (p) => {
    Object.assign(p.cover.data, { foto: source });
    Object.assign(p.cover.layout.foto, { imgZoom: 1.65, imgX: 25, imgY: 72 });
  });
  await page.goto("http://127.0.0.1:4173/titelblatt", { waitUntil: "networkidle" });
  await waitForNativeEditorSaved(page);
  const photo = page.locator('main [data-dossier-document="cover"] [data-block-id="foto"]');
  await expect(photo).toHaveCount(1);
  await expect(photo.locator("img")).toHaveAttribute("src", source);
  const frame = await photo.evaluate((el) => {
    const paper = el.closest('[data-dossier-document="cover"]')!.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return [
      ((b.left - paper.left) * 210) / paper.width,
      ((b.top - paper.top) * 297) / paper.height,
      (b.width * 210) / paper.width,
      (b.height * 297) / paper.height,
    ];
  });
  await mkdir(out, { recursive: true });
  await downloadSourcePhoto(out, "standalone-cover", "png", source);
  for (const label of ["PDF", "DOCX"]) {
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const item = page.getByRole("menuitem", { name: label, exact: true });
    await expect(item).toBeEnabled();
    const download = page.waitForEvent("download", { timeout: 20_000 });
    await item.click();
    await (await download).saveAs(`${out}/standalone-cover.${label.toLowerCase()}`);
  }
  await writeFile(
    `${out}/standalone-cover.json`,
    JSON.stringify({ frame, format: "png", shape: "circle" }),
  );
});
