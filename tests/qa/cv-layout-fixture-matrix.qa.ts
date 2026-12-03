import { expect, test, type Locator } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { auditDocument, documentRoots, evidenceDir, loadFixture } from "./pagination-browser";
import { paginationFixture, type FixtureOptions } from "./pagination-fixtures";
import type { CvData } from "../../src/components/cv/types";

const variants = [
  ["classic", { layout: "classic" }],
  ["masonry", { layout: "classic", masonry: true }],
  ["sidebar-left", { layout: "modern" }],
  ["sidebar-right", { layout: "modern", mirrored: true }],
] as const satisfies readonly (readonly [string, FixtureOptions])[];

async function photoGeometry(root: Locator) {
  const frame = root.locator("[data-cv-page] [data-cv-photo]");
  await expect(frame).toHaveCount(1);
  return frame.evaluate(async (el) => {
    const image = el.querySelector("img")!;
    await image.decode();
    const sheet = el.closest<HTMLElement>("[data-cv-page]")!;
    const p = sheet.getBoundingClientRect();
    const mm = (rect: DOMRect) =>
      [
        ((rect.x - p.x) * 210) / p.width,
        ((rect.y - p.y) * 297) / p.height,
        (rect.width * 210) / p.width,
        (rect.height * 297) / p.height,
      ].map((value) => +value.toFixed(3));
    const style = getComputedStyle(image);
    return {
      page: Number(sheet.dataset.cvPage),
      frame: mm(el.getBoundingClientRect()),
      image: mm(image.getBoundingClientRect()),
      source: image.getAttribute("src"),
      natural: [image.naturalWidth, image.naturalHeight],
      crop: [style.objectFit, style.objectPosition],
    };
  });
}

for (const template of ["modern", "studio3"] as const) {
  for (const [variant, options] of variants) {
    for (const pages of [1, 2] as const) {
      const name = `${template}-${variant}-${pages}p`;
      test(name, async ({ page }) => {
        const fixture = paginationFixture(template, { ...options, works: 1, schools: 1 });
        const cv = JSON.parse(fixture.storage["lebenslauf:v1"]) as { data: CvData };
        // Deliberately pin only the last rubric. One and two pages use the same
        // text so clipping or movement cannot be hidden by recalibration.
        if (pages === 2) {
          cv.data.sectionLayouts = {
            ...cv.data.sectionLayouts,
            "custom:qa-projects": {
              ...cv.data.sectionLayouts?.["custom:qa-projects"],
              page: 2,
            },
          };
        }
        // Four large, asymmetric blocks make source and crop changes observable.
        const photo = await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 160;
          canvas.height = 200;
          const ctx = canvas.getContext("2d")!;
          for (const [x, y, color] of [
            [0, 0, "#c94838"],
            [80, 0, "#246baf"],
            [0, 100, "#e5c551"],
            [80, 100, "#188442"],
          ] as const) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, 80, 100);
          }
          return canvas.toDataURL();
        });
        cv.data.person.foto = photo;
        fixture.storage["lebenslauf:v1"] = JSON.stringify(cv);
        const shape = pages === 1 ? "portrait" : "circle";
        fixture.storage["lebenslauf:photo:v2"] = JSON.stringify({
          shape,
          zoom: 1.25,
          x: 65,
          y: 35,
          borderWidth: 0.5,
        });
        fixture.storage["lebenslauf:photo-place:v1"] = JSON.stringify({ mode: "auto" });
        await loadFixture(page, fixture, "cv");

        const selectors = documentRoots("cv");
        const web = page.locator(selectors.web);
        const canonical = page.locator(selectors.canonical);
        for (const root of [web, canonical]) {
          await expect(root).toHaveAttribute("data-cv-template", template);
          await expect(root).toHaveAttribute("data-cv-layout", options.layout);
          await expect(root).toHaveAttribute("data-cv-photo-shape", shape);
          await expect(root.locator(selectors.pages)).toHaveCount(pages);
          if (variant === "masonry") {
            await expect(
              root.locator('[data-cv-page="0"] [data-cv-rubric="schule"]'),
            ).toHaveAttribute("data-cv-section-packing", "masonry");
          }
        }
        const actual = await photoGeometry(web);
        const exported = await photoGeometry(canonical);
        expect(actual.page).toBe(0);
        expect(exported.page).toBe(0);
        expect(actual.source).toBe(photo);
        expect(exported.source).toBe(photo);
        expect(actual.natural).toEqual([160, 200]);
        expect(exported.natural).toEqual(actual.natural);
        expect(exported.crop).toEqual(actual.crop);
        for (const key of ["frame", "image"] as const)
          for (const [index, value] of actual[key].entries())
            expect(Math.abs(value - exported[key][index])).toBeLessThanOrEqual(0.3);
        expect(actual.frame[2]).toBeGreaterThan(10);
        expect(actual.frame[3]).toBeGreaterThan(10);
        await mkdir(evidenceDir, { recursive: true });
        await web.locator('[data-cv-page="0"]').screenshot({
          path: join(evidenceDir, `${name}-web.png`),
          animations: "disabled",
          style: "[data-cv-photo-handle]{visibility:hidden!important}",
        });
        await writeFile(
          join(evidenceDir, `${name}-photo.json`),
          JSON.stringify({ frameMm: actual.frame, crop: actual.crop, shape }, null, 2),
        );
        const audit = await auditDocument(page, fixture, "cv", name);
        expect(audit.findings).toEqual([]);
        expect(audit.pdf?.pages).toHaveLength(pages);
        if (pages === 2)
          expect(audit.web[1].markers).toEqual(
            expect.arrayContaining(["QAPROJECT001", "QAPROJECTEND001"]),
          );
        if (variant.startsWith("sidebar")) {
          const first = audit.web[0];
          expect(first.sidebar).not.toBeNull();
          expect(first.sidebarSide).toBe(variant === "sidebar-left" ? "left" : "right");
        }
      });
    }
  }
}
