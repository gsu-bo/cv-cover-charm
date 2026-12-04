import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { waitEditorReady } from "../e2e/support/dossier-gallery-shared";
import { importNativeDossier } from "../e2e/support/native-docx-fixture";
import { readDocxDocument, readPages, readTextPages, writer } from "./docx-writer";
import { documentRoots, runtimeProvenance } from "./pagination-browser";

const base = "http://127.0.0.1:4173";
const out = "artifacts/cv-layout-orthogonality";
const markers = {
  schule: "OrthogonalSchule",
  erfahrung: "OrthogonalPraxis",
  sprachen: "OrthogonalSprache",
};
const mark = ["schule", "erfahrung", "sprachen"] as const;
const web = (page: Page) => page.locator(documentRoots("cv").web).first();
const useWriter = Boolean(process.env.CV_QA_LO_KIT ?? process.env.CLASSIC_CV_QA_LO_KIT);
const openPicker = async (page: Page) => {
  const button = page.locator('[data-editor-section-title="Vorlage"] [data-editor-section-toggle]');
  await expect(button).toBeVisible();
  if ((await button.getAttribute("aria-expanded")) !== "true")
    await button.click({ timeout: 10000 });
};

async function prepare(page: Page, masonry = false) {
  await importNativeDossier(page, (p) => {
    p.cv.data.schule[0].titel = markers.schule;
    p.cv.data.erfahrung[0].titel = markers.erfahrung;
    p.cv.data.sprachen[0].name = markers.sprachen;
    if (masonry) {
      const half = { width: "half", packing: "masonry", positioning: "flow", page: 1 };
      Object.assign(p.cv.data, { sectionLayouts: { schule: half, erfahrung: half } });
    }
  });
  await page.goto(base + "/lebenslauf");
  await waitEditorReady(page);
  await openPicker(page);
}

const option = (page: Page, name: string) =>
  page
    .locator('[data-editor-section-title="Vorlage"] [data-editor-section-body]')
    .getByRole("button", { name: new RegExp(`^${name}(?:\\s|$)`) });
const entry = (root: Locator, key: (typeof mark)[number]) =>
  root.getByText(markers[key], { exact: true });

async function shape(page: Page, template: string, layout: string, side?: "left" | "right") {
  const root = web(page);
  await expect(root).toHaveAttribute("data-cv-template", template);
  await expect(root).toHaveAttribute("data-cv-layout", layout);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const cv = JSON.parse(localStorage.getItem("lebenslauf:v1") ?? "null");
        return [cv?.design?.template, localStorage.getItem("lebenslauf:layout:v1")];
      }),
    )
    .toEqual([template, layout]);
  await expect(root.locator("[data-cv-page]")).toHaveCount(1);
  const sheet = root.locator('[data-cv-page="0"]');
  if (side) await expect(sheet.locator(`[data-cv-sidebar-side="${side}"]`)).toHaveCount(1);
  else await expect(sheet.locator("[data-cv-sidebar-side]")).toHaveCount(0);
  for (const key of mark) await expect(entry(sheet, key)).toBeVisible();
  return sheet;
}

async function download(page: Page, menuName: string, file: string) {
  await page.getByRole("button", { name: "Download", exact: true }).click({ timeout: 10000 });
  const button = page
    .locator("[data-editor-download-menu]")
    .getByRole("menuitem", { name: menuName, exact: true });
  await expect(button).toBeEnabled();
  const pending = page.waitForEvent("download", { timeout: 90_000 });
  await button.click();
  await (await pending).saveAs(file);
}

async function pdfPositions(file: string, pages: number, cvPage: number) {
  const text = await readTextPages(file);
  expect(text).toHaveLength(pages);
  const positions = {} as Record<(typeof mark)[number], number>;
  for (const key of mark) {
    const marker = markers[key];
    const hits = text.flatMap((items, page) => {
      const lines = items.filter((line) => line.str.trim());
      return lines
        .filter((line, index) => {
          if (line.str.includes(marker)) return true;
          // Writer can wrap a long language label inside the narrow name column.
          // Join adjacent fragments only on the same page and at the same x.
          const next = lines[index + 1];
          if (
            !next ||
            Math.abs(line.transform[4] - next.transform[4]) > 1 ||
            Math.abs(line.transform[5] - next.transform[5]) > 24
          )
            return false;
          for (let split = 1; split < marker.length; split++) {
            if (
              line.str.trimEnd().endsWith(marker.slice(0, split)) &&
              next.str.trimStart().startsWith(marker.slice(split))
            )
              return true;
          }
          return false;
        })
        .map((line) => ({ line, page }));
    });
    expect(hits, `${file}: ${key}`).toHaveLength(1);
    expect(hits[0].page).toBe(cvPage);
    positions[key] = hits[0].line.transform[4];
  }
  return positions;
}

function columns(p: Record<(typeof mark)[number], number>, layout: "masonry" | "left" | "right") {
  if (layout === "masonry") expect(p.erfahrung - p.schule).toBeGreaterThan(20);
  if (layout === "left") expect(p.erfahrung - p.sprachen).toBeGreaterThan(20);
  if (layout === "right") expect(p.sprachen - p.erfahrung).toBeGreaterThan(20);
}

const tags = (xml: string) =>
  [...xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g)]
    .map(([, field]) => field)
    .filter((field) => field.startsWith("cv."))
    .sort();

test("template and explicit CV layout can be changed independently and survive reload", async ({
  page,
}) => {
  await prepare(page);
  await option(page, "Sidebar rechts").click({ timeout: 10000 });
  await shape(page, "modern", "modern", "right");
  await option(page, "Kolumne").click({ timeout: 10000 });
  await shape(page, "terracotta", "modern", "right");
  await option(page, "Standard").click({ timeout: 10000 });
  await shape(page, "terracotta", "classic");
  await option(page, "Sidebar rechts").click({ timeout: 10000 });
  await shape(page, "terracotta", "modern", "right");
  await page.reload();
  await waitEditorReady(page);
  await shape(page, "terracotta", "modern", "right");

  await mkdir(out, { recursive: true });
  const pdf = join(out, "kolumne-sidebar-right.pdf");
  await download(page, "PDF", pdf);
  columns(await pdfPositions(pdf, 1, 0), "right");
  await page.getByRole("button", { name: "Download", exact: true }).click({ timeout: 10000 });
  const menu = page.locator("[data-editor-download-menu]");
  for (const label of ["DOCX", "Dossier DOCX"]) {
    const button = menu.getByRole("menuitem", { name: label, exact: true });
    await expect(button).toBeDisabled();
  }
  await page.keyboard.press("Escape");

  await openPicker(page);
  await option(page, "Modern").click({ timeout: 10000 });
  await shape(page, "modern", "modern", "right");
  await page.getByRole("button", { name: "Download", exact: true }).click({ timeout: 10000 });
  await expect(menu.getByRole("menuitem", { name: "DOCX", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");

  // Plain Modern stays exportable without forcing Masonry, just like Sidebar.
  await openPicker(page);
  await option(page, "Standard").click({ timeout: 10000 });
  await shape(page, "modern", "classic");
  await page.getByRole("button", { name: "Download", exact: true }).click({ timeout: 10000 });
  await expect(menu.getByRole("menuitem", { name: "DOCX", exact: true })).toBeEnabled();
  await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeEnabled();
  await expect(menu.getByRole("menuitem", { name: "PDF", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");

  const classic = join(out, "modern-standard.docx");
  await download(page, "DOCX", classic);
  const xml = await readDocxDocument(classic);
  for (const marker of Object.values(markers)) expect(xml).toContain(marker);
  expect(tags(xml)).toContain("cv.section.schule.heading");
});

for (const mode of ["left", "right", "masonry"] as const) {
  test(`Modern ${mode}: actual PDF, standalone DOCX and dossier DOCX`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await prepare(page, mode === "masonry");
    await option(
      page,
      { left: "Sidebar links", right: "Sidebar rechts", masonry: "Standard" }[mode],
    ).click({ timeout: 10000 });
    const root = await shape(
      page,
      "modern",
      mode === "masonry" ? "classic" : "modern",
      mode === "masonry" ? undefined : mode,
    );
    if (mode === "masonry")
      await expect(root.locator('[data-cv-rubric="schule"]')).toHaveAttribute(
        "data-cv-section-packing",
        "masonry",
      );

    const positions = {} as Record<(typeof mark)[number], number>;
    for (const key of mark) {
      positions[key] = await entry(root, key).evaluate(
        (el) =>
          el.getBoundingClientRect().left -
          el.closest("[data-cv-page]")!.getBoundingClientRect().left,
      );
    }
    columns(positions, mode);
    await mkdir(out, { recursive: true });
    const pdf = join(out, `modern-${mode}.pdf`);
    await download(page, "PDF", pdf);
    const pdfX = await pdfPositions(pdf, 1, 0);
    columns(pdfX, mode);
    const record = {
      ...runtimeProvenance(),
      mode,
      webX: positions,
      pdfX,
      writer: [] as Record<string, unknown>[],
    };
    for (const [kind, label, pages] of [
      ["cv", "DOCX", 1],
      ["dossier", "Dossier DOCX", 3],
    ] as const) {
      const file = join(out, `modern-${mode}-${kind}.docx`);
      await download(page, label, file);
      const xml = await readDocxDocument(file);
      const originalTags = tags(xml);
      for (const key of mark) expect(xml.split(markers[key])).toHaveLength(2);
      expect(originalTags.length).toBeGreaterThan(10);
      if (!useWriter) continue;

      const path = (suffix: string) => info.outputPath(`${kind}-${suffix}`);
      const originalPdf = path("open.pdf"),
        savedDocx = path("saved.docx"),
        savedPdf = path("reopen.pdf");
      await writer(file, originalPdf, "pdf");
      const before = await pdfPositions(originalPdf, pages, pages - 1);
      columns(before, mode);
      await writer(file, savedDocx, "docx");
      await writer(savedDocx, savedPdf, "pdf");
      const after = await pdfPositions(savedPdf, pages, pages - 1);
      columns(after, mode);
      const normalize = (s: string) =>
        s
          .replace(/\uf0b7/g, " • ")
          .trim()
          .split(/\s+/)
          .sort();
      expect((await readPages(savedPdf)).map(normalize)).toEqual(
        (await readPages(originalPdf)).map(normalize),
      );
      expect(tags(await readDocxDocument(savedDocx))).toEqual(originalTags);
      for (const key of mark) expect(Math.abs(before[key] - after[key])).toBeLessThanOrEqual(0.5);
      record.writer.push({ kind, pages, before, after, fieldIds: originalTags.length });
    }
    await writeFile(join(out, `modern-${mode}.json`), JSON.stringify(record, null, 2));
  });
}
