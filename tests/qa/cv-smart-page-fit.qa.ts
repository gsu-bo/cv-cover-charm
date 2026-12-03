import type { EditableProject } from "../e2e/support/native-docx-fixture";
import { expect, test, type Page } from "@playwright/test";
import {
  DEMO_CV,
  CV_SECTION_ORDER,
  cvSectionOrder,
  type CvData,
  type CvDesign,
} from "../../src/components/cv/types";
import { BASE_URL, waitEditorReady } from "../e2e/support/dossier-gallery-shared";
import { collectDocument, documentRoots } from "./pagination-browser";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import approvedProject from "../fixtures/import/modern-sidebar-from-23okt.json" with { type: "json" };
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { createCanvas } from "@napi-rs/canvas";

function splitFixture() {
  const data = structuredClone(DEMO_CV);
  data.person.foto = "";
  data.sectionLayouts = Object.fromEntries(
    cvSectionOrder(data).map((key, index) => [
      key,
      { page: index > 3 ? 2 : 1, width: "full", packing: "rows", positioning: "flow" },
    ]),
  );
  return data;
}

async function load(
  page: Page,
  data: CvData,
  layout = "modern",
  side = "left",
  extraStorage: Record<string, string> = {},
  design: Partial<CvDesign> = {},
) {
  await page.goto(`${BASE_URL}/fonts/Cabin-OFL.txt`);
  await page.evaluate(
    ({ data, layout, side, extraStorage, design }) => {
      localStorage.clear();
      localStorage.setItem(
        "lebenslauf:v1",
        JSON.stringify({
          version: 2,
          data,
          design: {
            template: "modern",
            colors: {},
            bgOpacity: 0.06,
            useElements: false,
            ...design,
          },
          elements: [],
        }),
      );
      localStorage.setItem("lebenslauf:layout:v1", layout);
      localStorage.setItem("lebenslauf:photo-place:v1", JSON.stringify({ mode: "auto" }));
      localStorage.setItem(
        "lebenslauf:info-position:v1",
        side === "right" ? "mirrored" : "standard",
      );
      for (const [key, value] of Object.entries(extraStorage)) localStorage.setItem(key, value);
    },
    { data, layout, side, extraStorage, design },
  );
  await page.goto(`${BASE_URL}/lebenslauf`);
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  const root = page.locator(documentRoots("cv").web).first();
  await expect(root.locator("[data-cv-page]").first()).toBeVisible();
  // The editor normalizes legacy presentation defaults before its first
  // autosave. Compare fitting with that settled state, not the raw import.
  await expect.poll(async () => (await saved(page)).design.font).toBe("freundlich");
  return root;
}

async function autoFit(page: Page) {
  await page.getByRole("button", { name: "Menü", exact: true }).click();
  await page.locator('[data-cv-page-fit-mode-control="auto"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-cv-page-fit-mode="auto"]')).toHaveCount(0);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
}

async function saved(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("lebenslauf:v1")!));
}

function denseFixture(count: number) {
  const data = splitFixture();
  data.schule = data.schule.slice(0, 1);
  data.erfahrung = Array.from({ length: count }, (_, index) => ({
    ...data.erfahrung[0],
    id: `retained-experience-${index}`,
    titel: `Praxiserfahrung ${index + 1}`,
    beschreibung:
      "Zusammenarbeit und selbstständige Planung und Dokumentation von Aufgaben. ".repeat(2),
  }));
  for (const layout of Object.values(data.sectionLayouts!)) layout!.page = 1;
  return data;
}

function unevenMasonryFixture(targetPage: 1 | 2 = 1) {
  const data = structuredClone(DEMO_CV);
  data.person.foto = "";
  data.hidden = Object.fromEntries(CV_SECTION_ORDER.map((key) => [key, true]));
  data.customSections = [
    {
      id: "tall-a",
      title: "Ausführliches Projekt",
      description: "Planung und Dokumentation gemeinsamer Aufgaben. ".repeat(16),
    },
    { id: "short-b", title: "Kurzes Projekt", description: "Kurzer Eintrag." },
    { id: "short-c", title: "Weiteres Projekt", description: "Zusammenarbeit im Team. ".repeat(3) },
  ].map(({ id, title, description }) => ({
    id,
    title,
    entries: [{ id: `${id}-entry`, zeit: "", titel: title, ort: "", beschreibung: description }],
  }));
  data.sectionOrder = ["person", "custom:tall-a", "custom:short-b", "custom:short-c"];
  data.sectionLayouts = Object.fromEntries(
    data.customSections.map(({ id }) => [
      `custom:${id}`,
      { page: targetPage, width: "half", positioning: "flow", packing: "masonry" },
    ]),
  );
  if (targetPage === 2) {
    data.hidden.referenzen = false;
    data.sectionLayouts.referenzen = {
      page: 1,
      width: "full",
      packing: "rows",
      positioning: "free",
      x: 24,
      y: 120,
      widthMm: 150,
      heightMm: 45,
    };
  }
  return data;
}

for (const targetPage of [1, 2] as const) {
  test(`Masonry measured heights: ${targetPage === 1 ? "desktop page one" : "mobile page two with free reference"}`, async ({
    page,
  }) => {
    if (targetPage === 2) await page.setViewportSize({ width: 390, height: 844 });
    const data = unevenMasonryFixture(targetPage);
    const root = await load(page, data, "classic");
    const rubricInColumn = (rubric: string, column: number) =>
      root.locator(
        `[data-cv-measure-page] [data-cv-masonry-column="${column}"] [data-cv-rubric="${rubric}"]`,
      );
    await expect(rubricInColumn("custom:short-c", 2)).toHaveCount(1);
    const before = await saved(page);
    const outputs = [];
    for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
      const output = await collectDocument(page, selector, "cv");
      expect(output).toHaveLength(targetPage);
      expect(output.flatMap((p) => p.issues)).toEqual([]);
      if (targetPage === 2) expect(output[0].text).toContain("Herr Thomas Weber");
      const sheet = page
        .locator(selector)
        .first()
        .locator("[data-cv-page]")
        .nth(targetPage - 1);
      for (const section of data.customSections!)
        await expect(
          sheet.locator(
            `[data-dossier-field-id="cv.entry.custom:${section.id}:${section.id}-entry.description"]`,
          ),
        ).toHaveText(section.entries[0].beschreibung.trim());
      const geometry = await sheet.evaluate((el) => {
        const columns = Array.from(el.querySelectorAll<HTMLElement>("[data-cv-masonry-column]"));
        return columns.map((column) =>
          Array.from(column.querySelectorAll<HTMLElement>("[data-cv-rubric]")).map((node) => ({
            key: node.dataset.cvRubric,
            top: node.getBoundingClientRect().top,
            bottom: node.getBoundingClientRect().bottom,
            height: node.getBoundingClientRect().height,
          })),
        );
      });
      expect(geometry.map((column) => column.map((node) => node.key))).toEqual([
        ["custom:tall-a"],
        ["custom:short-b", "custom:short-c"],
      ]);
      expect(geometry[1][1].top).toBeGreaterThanOrEqual(geometry[1][0].bottom - 0.5);
      const [a, b, c] = [geometry[0][0].height, geometry[1][0].height, geometry[1][1].height];
      const savedHeight = Math.max(a + c, b) - Math.max(a, b + c);
      expect(savedHeight).toBeGreaterThan(c - 1);
      outputs.push({ selector, output, geometry, savedHeight });
    }
    expect(await saved(page)).toEqual(before);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const downloading = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const directory = "artifacts/smart-fit-29okt";
    await mkdir(directory, { recursive: true });
    const filename = resolve(`${directory}/measured-masonry-page-${targetPage}.pdf`);
    await (await downloading).saveAs(filename);
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({
      data: new Uint8Array(await readFile(filename)),
      disableFontFace: true,
    });
    const pdf = await task.promise;
    try {
      expect(pdf.numPages).toBe(targetPage);
      const content = await (await pdf.getPage(targetPage)).getTextContent();
      const items = content.items.filter((item) => "str" in item);
      for (const title of ["Ausführliches Projekt", "Kurzes Projekt", "Weiteres Projekt"])
        expect(items.filter((item) => item.str === title)).toHaveLength(1);
      const a = items.find((item) => item.str === "Ausführliches Projekt")!;
      const b = items.find((item) => item.str === "Kurzes Projekt")!;
      const c = items.find((item) => item.str === "Weiteres Projekt")!;
      expect(c.transform[4]).toBeGreaterThan(a.transform[4] + 50);
      expect(c.transform[4]).toBeCloseTo(b.transform[4], 0);
      expect(c.transform[5]).toBeLessThan(b.transform[5]);
    } finally {
      await task.destroy();
    }
    // A live text edit reverses the height imbalance. Re-measure the moved
    // nodes as well as the initial ones; an observer of detached nodes can
    // otherwise restore the obsolete assignment or oscillate between columns.
    const section = page.locator('[data-editor-section-title="Ausführliches Projekt"]');
    await section.locator("[data-editor-section-toggle]").click();
    await section
      .locator('input[data-dossier-field-id="cv.entry.custom:tall-a:tall-a-entry.description"]')
      .fill("Kurzer Eintrag.");
    // The two shorter rubrics now fit together in the first column.
    await expect(rubricInColumn("custom:short-b", 1)).toHaveCount(1);
    await expect(rubricInColumn("custom:short-c", 2)).toHaveCount(1);
    await expect
      .poll(async () => (await saved(page)).data.customSections[0].entries[0].beschreibung)
      .toBe("Kurzer Eintrag.");
    const after = await saved(page);
    const expected = structuredClone(before);
    expected.data.customSections[0].entries[0].beschreibung = "Kurzer Eintrag.";
    expect(after).toEqual(expected);
    await page.reload();
    await waitEditorReady(page);
    await expect(rubricInColumn("custom:short-b", 1)).toHaveCount(1);
    await expect(rubricInColumn("custom:short-c", 2)).toHaveCount(1);
    await expect.poll(() => saved(page)).toEqual(after);
    await writeFile(
      `${directory}/measured-masonry-page-${targetPage}.json`,
      JSON.stringify({ before, after, outputs }, null, 2),
    );
  });
}

test("measured Masonry leaves the taller final rubric its own column", async ({ page }, info) => {
  const data = unevenMasonryFixture();
  data.sectionOrder = ["person", "custom:short-b", "custom:short-c", "custom:tall-a"];
  await load(page, data, "classic");
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
  const before = await saved(page);
  const heights = [];

  for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
    const sheet = page.locator(selector).first().locator("[data-cv-page]").first();
    await expect(
      sheet.locator('[data-cv-masonry-column="1"] [data-cv-rubric="custom:short-c"]'),
    ).toHaveCount(1);
    const columns = await sheet.locator("[data-cv-masonry-column]").evaluateAll((nodes) =>
      nodes.map((column) =>
        Array.from(column.querySelectorAll<HTMLElement>("[data-cv-rubric]"), (rubric) => ({
          key: rubric.dataset.cvRubric,
          height: rubric.getBoundingClientRect().height,
        })),
      ),
    );
    expect(columns.map((column) => column.map(({ key }) => key))).toEqual([
      ["custom:short-b", "custom:short-c"],
      ["custom:tall-a"],
    ]);
    const [[short, medium], [tall]] = columns;
    expect(short.height).toBeLessThan(medium.height);
    const previousHeight = Math.max(short.height + tall.height, medium.height);
    const actualHeight = Math.max(short.height + medium.height, tall.height);
    expect(previousHeight - actualHeight).toBeGreaterThan(10);
    heights.push({ selector, previousHeight, actualHeight });
    const output = await collectDocument(page, selector, "cv");
    expect(output).toHaveLength(1);
    expect(output[0].issues).toEqual([]);
  }

  await page.getByRole("button", { name: "Download", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const directory = "artifacts/smart-fit-29okt";
  await mkdir(directory, { recursive: true });
  const filename = resolve(`${directory}/measured-masonry-final-tall.pdf`);
  await (await downloading).saveAs(filename);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(await readFile(filename)),
    disableFontFace: true,
  });
  try {
    const pdf = await task.promise;
    expect(pdf.numPages).toBe(1);
    const content = await (await pdf.getPage(1)).getTextContent();
    const items = content.items.filter((item) => "str" in item);
    const [short, medium, tall] = [
      "Kurzes Projekt",
      "Weiteres Projekt",
      "Ausführliches Projekt",
    ].map((title) => {
      const matches = items.filter((item) => item.str === title);
      expect(matches).toHaveLength(1);
      return matches[0];
    });
    expect(short.transform[4]).toBeCloseTo(medium.transform[4], 0);
    expect(tall.transform[4]).toBeGreaterThan(short.transform[4] + 50);
  } finally {
    await task.destroy();
  }
  await page.reload();
  await waitEditorReady(page);
  await expect.poll(() => saved(page)).toEqual(before);
  await expect(
    page
      .locator(documentRoots("cv").web)
      .first()
      .locator('[data-cv-page] [data-cv-masonry-column="2"] [data-cv-rubric="custom:tall-a"]'),
  ).toHaveCount(1);
  await info.attach("masonry-height-comparison", {
    body: JSON.stringify(heights),
    contentType: "application/json",
  });
});

async function loadClassicMasonryProject(
  page: Page,
  data: CvData,
  photoOptions?: Partial<EditableProject["cv"]["portableState"]>,
) {
  const input = {
    ...approvedProject,
    cv: {
      ...approvedProject.cv,
      data,
      portableState: { ...approvedProject.cv.portableState, ...photoOptions, layout: "classic" },
    },
  };
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(BASE_URL);
  const reloaded = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
  await page.locator('input[type="file"][accept*="json"]').setInputFiles({
    name: "masonry-word.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(input)),
  });
  await reloaded;
  await page.goto(`${BASE_URL}/lebenslauf`);
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
}

for (const secondPage of [false, true]) {
  test(`classic Masonry DOCX download matches measured columns on page ${secondPage ? 2 : 1}`, async ({
    page,
  }) => {
    const data = unevenMasonryFixture(secondPage ? 2 : 1);
    data.sectionOrder = ["person", "custom:short-b", "custom:short-c", "custom:tall-a"];
    if (secondPage) {
      data.person.foto = approvedProject.cv.data.person.foto;
      data.sectionOrder.splice(2, 0, "referenzen");
      data.sectionLayouts!.referenzen = {
        page: 1,
        width: "full",
        packing: "rows",
        positioning: "flow",
      };
    }
    await loadClassicMasonryProject(page, data);
    const before = await saved(page);
    const expected = [["custom:short-b", "custom:short-c"], ["custom:tall-a"]];
    const pageIndex = secondPage ? 1 : 0;
    for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
      const group = page
        .locator(selector)
        .first()
        .locator(`[data-cv-page="${pageIndex}"] [data-cv-masonry-measured="true"]`);
      await expect(group).toHaveCount(1);
      const visible = await group.evaluate((el) =>
        Array.from(el.children, (column) =>
          Array.from(column.querySelectorAll<HTMLElement>("[data-cv-rubric]"), (rubric) =>
            rubric.getAttribute("data-cv-rubric"),
          ),
        ),
      );
      expect(visible).toEqual(expected);
    }

    const directory = "artifacts/smart-fit-29okt";
    await mkdir(directory, { recursive: true });
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const downloading = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
    const pdfPath = `${directory}/pdf-masonry-page-${pageIndex + 1}.pdf`;
    await (await downloading).saveAs(pdfPath);
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({
      data: new Uint8Array(await readFile(pdfPath)),
      disableFontFace: true,
    });
    const pdf = await task.promise;
    try {
      expect(pdf.numPages).toBe(pageIndex + 1);
      const content = await (await pdf.getPage(pageIndex + 1)).getTextContent();
      const items = content.items.filter((item) => "str" in item);
      const [short, medium, tall] = [
        "Kurzes Projekt",
        "Weiteres Projekt",
        "Ausführliches Projekt",
      ].map((title) => {
        const matches = items.filter((item) => item.str === title);
        expect(matches).toHaveLength(1);
        return matches[0];
      });
      expect(short.transform[4]).toBeCloseTo(medium.transform[4], 0);
      expect(medium.transform[5]).toBeLessThan(short.transform[5]);
      expect(tall.transform[4]).toBeGreaterThan(short.transform[4] + 50);
    } finally {
      await task.destroy();
    }

    await page.getByRole("button", { name: "Download", exact: true }).click();
    const cvDownload = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "DOCX", exact: true }).click();
    const path = `${directory}/word-masonry-page-${pageIndex + 1}.docx`;
    await (await cvDownload).saveAs(path);
    expect(await saved(page)).toEqual(before);
    const entry = readZipEntries(await readFile(path)).find(
      (item) => item.name === "word/document.xml",
    );
    const xml = new TextDecoder().decode(entry?.bytes);
    const pages = xml.split('<w:br w:type="page"/>');
    expect(pages).toHaveLength(secondPage ? 2 : 1);
    if (secondPage) {
      expect(pages[0]).toContain("Herr Thomas Weber");
      expect(pages[0]).toContain('name="cv.person.photo"');
      expect(pages[0]).toContain('<mc:Choice Requires="a14"><a:graphic>');
      expect(pages[0]).toContain("<a:tile ");
      expect(pages[1]).not.toContain('name="cv.person.photo"');
    }
    const table = pages[pageIndex].match(/<w:tc(?:>|\s)[\s\S]*?<\/w:tc>/g) ?? [];
    const columns = table
      .map((cell) =>
        Array.from(
          cell.matchAll(/<w:tag w:val="cv\.entry\.(custom:[^:"]+):[^"]+\.description"\/>/g),
          ([, section]) => section,
        ),
      )
      .filter((column) => column.length);
    expect(columns).toEqual(expected);
    if (secondPage) {
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const dossierDownload = page.waitForEvent("download");
      await page.getByRole("menuitem", { name: "Dossier DOCX", exact: true }).click();
      const dossierPath = `${directory}/dossier-masonry-page-2.docx`;
      await (await dossierDownload).saveAs(dossierPath);
      expect(await saved(page)).toEqual(before);
      const part = readZipEntries(await readFile(dossierPath)).find(
        (item) => item.name === "word/document.xml",
      );
      const [cover, letter, cv] = new TextDecoder().decode(part?.bytes).split("</w:sectPr>");
      expect(cover).toContain('r:id="cover-header"');
      expect(letter).toContain('w:val="letter.subject"');
      expect(cv).toContain('name="cv.person.photo"');
      expect(cv.split('<w:br w:type="page"/>')[1]).toContain("Ausführliches Projekt");
    }
  });
}

const portraitCropMatrix = [
  {
    name: "edge-square",
    shape: "square",
    width: 240,
    height: 132,
    format: "jpeg",
    zoom: 1.75,
    x: 0,
    y: 100,
    borderWidth: 0.7,
  },
  {
    name: "circle",
    shape: "circle",
    width: 150,
    height: 150,
    format: "webp",
    zoom: 1.8,
    x: 90,
    y: 10,
    borderWidth: 0.3,
  },
  {
    name: "uncropped-portrait",
    shape: "portrait",
    width: 120,
    height: 150,
    format: "png",
    zoom: 1,
    x: 50,
    y: 50,
    borderWidth: 0,
  },
  {
    name: "edge-rect",
    shape: "rect",
    width: 120,
    height: 220,
    format: "png",
    zoom: 2.2,
    x: 100,
    y: 0,
    borderWidth: 1.2,
  },
] as const;

for (const { name, shape, width, height, format, zoom, x, y, borderWidth } of portraitCropMatrix) {
  test(`classic Masonry DOCX portrait round trip input: ${name}`, async ({ page }) => {
    const data = unevenMasonryFixture();
    data.sectionOrder = ["person", "custom:short-b", "custom:short-c", "custom:tall-a"];
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, "#120011");
    gradient.addColorStop(1, "#f000dc");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const vertical = context.createLinearGradient(0, 0, 0, height);
    vertical.addColorStop(0, "#00200000");
    vertical.addColorStop(1, "#00e800ee");
    context.fillStyle = vertical;
    context.fillRect(0, 0, width, height);
    data.person.foto = canvas.toDataURL(`image/${format}`);
    await loadClassicMasonryProject(page, data, {
      photoStyle: { shape, zoom, x, y, borderWidth },
      photoPlacement: { ...approvedProject.cv.portableState.photoPlacement, frameColor: "#6430a2" },
    });
    const root = page.locator(documentRoots("cv").web).first();
    await expect(root.locator('[data-cv-page="0"] [data-cv-photo] img').first()).toBeVisible();
    const directory = "artifacts/smart-fit-29okt";
    await mkdir(directory, { recursive: true });
    const before = await saved(page);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "DOCX", exact: true }).click();
    const path = `${directory}/masonry-portrait-${name}.docx`;
    await (await download).saveAs(path);
    const entries = readZipEntries(await readFile(path));
    const xml = new TextDecoder().decode(
      entries.find((e) => e.name === "word/document.xml")?.bytes,
    );
    expect(xml).toContain('name="cv.person.photo"');
    const anchor = xml
      .match(/<wp:anchor\b[^>]*>[\s\S]*?<\/wp:anchor>/g)
      ?.find((element) => element.includes('name="cv.person.photo"'));
    expect(anchor).toBeDefined();
    if (zoom === 1) {
      expect(anchor).not.toContain("<a:tile ");
      expect(anchor).toContain('<a:srcRect l="0" t="0" r="0" b="0"/>');
    } else {
      expect(anchor).toContain("<a:tile ");
      expect(anchor).toContain('<mc:Choice Requires="a14">');
      expect(anchor).toContain(`<a:srgbClr val="6430A2"`);
    }
    expect(await saved(page)).toEqual(before);
  });
}

test("classic Masonry spanning pages keeps the PDF fallback", async ({ page }) => {
  const data = unevenMasonryFixture();
  const tall = data.customSections![0];
  tall.entries = Array.from({ length: 6 }, (_, i) => ({
    ...tall.entries[0],
    id: `tall-entry-${i}`,
    titel: `Projektabschnitt ${i + 1}`,
  }));
  await loadClassicMasonryProject(page, data);
  const preview = page.locator(documentRoots("cv").web).first();
  await expect(preview.locator('[data-cv-page="1"] [data-cv-section-masonry]')).toBeVisible();
  const before = await saved(page);

  const menu = page.getByRole("menu");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await menu.getByRole("menuitem", { name: "DOCX", exact: true }).click();
  await expect(menu.getByRole("alert")).toContainText(
    "Bitte verwende für dieses Layout den PDF-Download.",
  );
  await expect(menu.getByRole("menuitem", { name: "PDF", exact: true })).toBeEnabled();
  expect(await saved(page)).toEqual(before);
});

async function unchangedOnePage(
  page: Page,
  before: Awaited<ReturnType<typeof saved>>,
  name: string,
) {
  await autoFit(page);
  await expect.poll(() => saved(page)).toEqual(before);
  await autoFit(page);
  expect(await saved(page)).toEqual(before);
  await page.reload();
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => saved(page)).toEqual(before);
  for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
    const output = await collectDocument(page, selector, "cv");
    expect(output).toHaveLength(1);
    expect(output.flatMap((p) => p.issues)).toEqual([]);
    for (const entry of before.data.erfahrung) expect(output[0].text).toContain(entry.titel);
  }
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const directory = "artifacts/smart-fit-29okt";
  await mkdir(directory, { recursive: true });
  const path = resolve(`${directory}/${name}.pdf`);
  await (await downloading).saveAs(path);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  const pdf = await task.promise;
  try {
    expect(pdf.numPages).toBe(1);
    const content = await (await pdf.getPage(1)).getTextContent();
    const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
    for (const entry of before.data.erfahrung) expect(text).toContain(entry.titel);
    expect(text).toContain("Herr Thomas Weber");
  } finally {
    await task.destroy();
  }
  await writeFile(
    `${directory}/${name}.json`,
    JSON.stringify({ before, after: await saved(page) }, null, 2),
  );
}

for (const layout of ["classic", "modern"]) {
  test(`smart fit ${layout}: a verified almost-full single page stays exactly unchanged`, async ({
    page,
  }) => {
    if (layout === "modern") await page.setViewportSize({ width: 390, height: 844 });
    const data = denseFixture(layout === "classic" ? 6 : 7);
    const root = await load(
      page,
      data,
      layout,
      "right",
      {},
      {
        bodyScale: layout === "classic" ? 0.92 : 0.99,
      },
    );
    await expect(root.locator("[data-cv-page]")).toHaveCount(1);
    const demand = await root.evaluate(async (root) => {
      const path = "/src/components/cv/page-fit.ts";
      return (await import(path)).measureCvOnePageDemand(root.parentElement);
    });
    expect(demand).toBeGreaterThan(0.9);
    expect(demand).toBeLessThanOrEqual(1);
    const before = await saved(page);
    await unchangedOnePage(page, before, `retained-${layout}`);
    await writeFile(
      `artifacts/smart-fit-29okt/retained-${layout}-demand.json`,
      JSON.stringify({ demand }),
    );
  });
}

test("smart fit keeps the minimally compact result of the explicit one-page action", async ({
  page,
}) => {
  const root = await load(page, denseFixture(6), "classic", "left", {}, { bodyScale: 0.93 });
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await page.getByRole("button", { name: "Menü", exact: true }).click();
  await page.getByRole("button", { name: "Alles auf 1 Seite", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-cv-page-fit-mode="one"]')).toHaveCount(0);
  await expect(root.locator("[data-cv-page]")).toHaveCount(1);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
  const before = await saved(page);
  expect(
    Object.values(before.data.sectionLayouts as NonNullable<CvData["sectionLayouts"]>).filter(
      (layout) => layout?.packing === "masonry",
    ),
  ).toHaveLength(2);
  await unchangedOnePage(page, before, "retained-minimal-pair");
});

for (const side of ["left", "right"]) {
  for (const mobile of [false, true]) {
    test(`smart fit ${side} ${mobile ? "mobile" : "desktop"}: short split Sidebar returns to one page and survives reload`, async ({
      page,
    }) => {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      const data = splitFixture();
      const root = await load(page, data, "modern", side);
      await expect(root.locator("[data-cv-page]")).toHaveCount(2);
      const before = await saved(page);
      await autoFit(page);
      await expect(root.locator("[data-cv-page]")).toHaveCount(1);
      await expect.poll(async () => (await saved(page)).data.sectionLayouts.sprachen.page).toBe(1);
      const after = await saved(page);
      expect(after.design).toEqual(before.design);
      expect({ ...after.data, sectionLayouts: undefined }).toEqual({
        ...before.data,
        sectionLayouts: undefined,
      });
      for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
        const output = await collectDocument(page, selector, "cv");
        expect(output).toHaveLength(1);
        expect(output.flatMap((p) => p.issues)).toEqual([]);
        expect(output[0].text).toContain("Herr Thomas Weber");
        expect(output[0].text).toContain("Französisch");
        expect(output[0].text).toContain("Volleyball im Verein");
      }
      await autoFit(page);
      await expect(root.locator("[data-cv-page]")).toHaveCount(1);
      await expect.poll(() => saved(page)).toEqual(after);
      await page.reload();
      await waitEditorReady(page);
      await expect(root.locator("[data-cv-page]")).toHaveCount(1);
      expect(await saved(page)).toEqual(after);
      await expect(root.locator("[data-cv-measure-sidebar]")).toHaveCount(0);
      if (!mobile) {
        await mkdir("artifacts/smart-fit-29okt", { recursive: true });
        await root.screenshot({ path: `artifacts/smart-fit-29okt/${side}-one-page.png` });
        await page.getByRole("button", { name: "Download", exact: true }).click();
        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
        const download = await downloadPromise;
        const path = resolve(`artifacts/smart-fit-29okt/${side}-one-page.pdf`);
        await download.saveAs(path);
        const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const task = getDocument({
          data: new Uint8Array(await readFile(path)),
          disableFontFace: true,
        });
        const pdf = await task.promise;
        try {
          expect(pdf.numPages).toBe(1);
          const content = await (await pdf.getPage(1)).getTextContent();
          const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
          expect(text.match(/Herr Thomas Weber/g)).toHaveLength(1);
          expect(text).toContain("Französisch");
          expect(text).toContain("Volleyball im Verein");
        } finally {
          await task.destroy();
        }
      }
    });
  }

  test(`smart fit ${side}: a long Sidebar is not consolidated onto one page`, async ({ page }) => {
    const data = splitFixture();
    data.sprachen = Array.from({ length: 15 }, (_, index) => ({
      id: `language-${index}`,
      name: `Sprache ${index + 1}`,
      niveau: "Gute Schulkenntnisse und schriftliche Kommunikation",
    }));
    data.hobbys = Array.from({ length: 8 }, (_, i) => `Langfristiges kreatives Hobby ${i + 1}`);
    const root = await load(page, data, "modern", side);
    // With the saved page-two placements, the full Sidebar flows onto page three.
    await expect(root.locator("[data-cv-page]")).toHaveCount(3);
    await autoFit(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    // The measured two-column planner may keep languages on page one while
    // moving later Sidebar rubrics. Verify both rendered pages and all content.
    for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
      const output = await collectDocument(page, selector, "cv");
      expect(output).toHaveLength(2);
      expect(output.flatMap((p) => p.issues)).toEqual([]);
      const text = output.map((p) => p.text).join(" ");
      for (const row of data.sprachen) expect(text).toContain(row.name);
      for (const hobby of data.hobbys) expect(text).toContain(hobby);
    }
  });

  test(`smart fit ${side}: long main text still uses two pages`, async ({ page }) => {
    const data = splitFixture();
    data.erfahrung = Array.from({ length: 8 }, (_, index) => ({
      ...data.erfahrung[0],
      id: `experience-${index}`,
      titel: `Praxiserfahrung ${index + 1}`,
      beschreibung:
        "Planung und Dokumentation, Zusammenarbeit und selbstständige Aufgaben. ".repeat(2),
    }));
    const root = await load(page, data, "modern", side);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    await autoFit(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    await expect.poll(async () => (await saved(page)).data.sectionLayouts.referenzen.page).toBe(2);
  });

  test(`smart fit ${side}: imported dossier still exports a native CV DOCX after fitting`, async ({
    page,
  }) => {
    page.on("dialog", (dialog) => dialog.accept());
    const input = structuredClone(approvedProject);
    input.cv.data.sectionLayouts = splitFixture().sectionLayouts!;
    input.cv.portableState.infoPosition = side === "right" ? "mirrored" : "standard";
    input.cv.portableState.mirrored = side === "right";
    await page.goto(BASE_URL);
    await expect(page.getByRole("button", { name: "Dossier laden", exact: true })).toBeVisible();
    const reloaded = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: `smart-fit-${side}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(input)),
    });
    await reloaded;
    await page.goto(`${BASE_URL}/lebenslauf`);
    await waitEditorReady(page);
    const root = page.locator(documentRoots("cv").web).first();
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
    await autoFit(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(1);
    await expect.poll(async () => (await saved(page)).data.sectionLayouts.sprachen.page).toBe(1);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const downloading = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("menuitem", { name: "DOCX", exact: true }).click();
    const failure = page
      .getByRole("alert")
      .filter({ hasText: /DOCX|Word/ })
      .last();
    const outcome = await Promise.race([
      downloading.then((download) => ({ download })),
      failure
        .waitFor({ state: "visible", timeout: 90_000 })
        .then(async () => ({ error: await failure.innerText() })),
    ]);
    if ("error" in outcome) {
      const diagnostic = await page.evaluate(async () => {
        try {
          const path = "/src/lib/dossier-docx-next-export.ts";
          const result = await (await import(path)).createSavedDossierDocxNext("cv");
          return { bytes: result.blob.size, error: "" };
        } catch (error) {
          return { error: String(error), stack: error instanceof Error ? error.stack : "" };
        }
      });
      await mkdir("artifacts/smart-fit-29okt", { recursive: true });
      await writeFile(
        `artifacts/smart-fit-29okt/${side}-docx-failure.json`,
        JSON.stringify(diagnostic, null, 2),
      );
      throw new Error(`${outcome.error}: ${JSON.stringify(diagnostic)}`);
    }
    const download = outcome.download;
    const path = resolve(`artifacts/smart-fit-29okt/${side}-one-page.docx`);
    await mkdir("artifacts/smart-fit-29okt", { recursive: true });
    await download.saveAs(path);
    const entries = readZipEntries(await readFile(path));
    const stories = entries
      .filter((entry) => /^word\/(document|header\d+|footer\d+)\.xml$/.test(entry.name))
      .map((entry) => new TextDecoder().decode(entry.bytes))
      .join("\n");
    expect(stories).toContain('name="cv.person.photo"');
    for (const expected of [
      input.cv.data.person.vorname,
      input.cv.data.person.nachname,
      ...input.cv.data.erfahrung.map((entry) => entry.titel),
      ...input.cv.data.sprachen.map((entry) => entry.name),
    ])
      expect(stories).toContain(expected);
    expect(stories).not.toContain(input.letter.data.betreff);
    expect((await saved(page)).data.person.foto).toBe(input.cv.data.person.foto);
  });
}

test("smart fit measures a custom Sidebar rubric even when it starts on page two", async ({
  page,
}) => {
  const data = splitFixture();
  data.sectionLayouts!["custom:familie"]!.page = 2;
  const root = await load(page, data, "modern", "right", {
    "lebenslauf:placement:v1": JSON.stringify({ "custom:familie": "side" }),
  });
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(1);
  await expect(root.locator("[data-cv-page] [data-cv-sidebar]")).toContainText("Monika Müller");
  await expect
    .poll(async () => (await saved(page)).data.sectionLayouts["custom:familie"].page)
    .toBe(1);
});

test("smart fit measures Sidebar rubrics at the full widths its resulting layout will use", async ({
  page,
}) => {
  const data = splitFixture();
  data.sprachen = Array.from({ length: 12 }, (_, index) => ({
    id: `paired-language-${index}`,
    name: `Sprache ${index + 1}`,
    niveau: "Kenntnisse",
  }));
  data.hobbys = Array.from({ length: 14 }, (_, i) => `Kreatives Hobby ${i + 1}`);
  data.sectionLayouts!.sprachen!.width = "half";
  data.sectionLayouts!.hobbys!.width = "half";
  const root = await load(page, data);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await expect
    .poll(async () => (await saved(page)).data.sectionLayouts.sprachen.width)
    .toBe("full");
});

test("smart fit respects reduced first-page capacity from saved page margins", async ({ page }) => {
  const data = splitFixture();
  data.erfahrung = Array.from({ length: 6 }, (_, index) => ({
    ...data.erfahrung[0],
    id: `margin-experience-${index}`,
  }));
  const root = await load(page, data, "modern", "left", {
    "bewerbungsdossier:page-margins:v1": JSON.stringify({
      cv: { top: 80, bottom: 80, left: 20, right: 20 },
    }),
  });
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  const before = await page.evaluate(() =>
    localStorage.getItem("bewerbungsdossier:page-margins:v1"),
  );
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem("bewerbungsdossier:page-margins:v1"))).toBe(
    before,
  );
});

test("smart fit includes the automatic portrait in Sidebar capacity and preserves its bytes", async ({
  page,
}) => {
  const data = splitFixture();
  data.person.foto =
    "data:image/svg+xml;base64," +
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect width="80" height="100" fill="#326078"/><circle cx="40" cy="40" r="20" fill="#d0b080"/></svg>',
    ).toString("base64");
  const root = await load(page, data, "modern", "right");
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(1);
  await expect(root.locator("[data-cv-page] [data-cv-sidebar] [data-cv-photo] img")).toBeVisible();
  await expect.poll(async () => (await saved(page)).data.person.foto).toBe(data.person.foto);
});

test("smart fit keeps an explicitly positioned second-page rubric and its coordinates", async ({
  page,
}) => {
  const data = splitFixture();
  data.sectionLayouts!.referenzen = {
    page: 2,
    width: "full",
    packing: "rows",
    positioning: "free",
    x: 24,
    y: 90,
    widthMm: 100,
    heightMm: 45,
  };
  const root = await load(page, data);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  const before = (await saved(page)).data.sectionLayouts.referenzen;
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  await expect.poll(async () => (await saved(page)).data.sectionLayouts.referenzen).toEqual(before);
});

test("smart fit still consolidates a short standard CV without changing content or typography", async ({
  page,
}) => {
  const root = await load(page, splitFixture(), "classic");
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  const before = await saved(page);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(1);
  await expect.poll(async () => (await saved(page)).data.sectionLayouts.sprachen.page).toBe(1);
  expect((await saved(page)).design).toEqual(before.design);
});

function compactClassicFixture(packing: "rows" | "masonry" = "masonry") {
  const data = splitFixture();
  for (const key of ["sprachen", "hobbys", "staerken"] as const)
    data.sectionLayouts![key] = { page: 2, width: "half", packing, positioning: "flow" };
  return data;
}

for (const packing of ["rows", "masonry"] as const) {
  for (const mobile of [false, true]) {
    test(`smart fit compact classic ${packing} ${mobile ? "mobile" : "desktop"}: complete flow returns to one page without repacking`, async ({
      page,
    }) => {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      const root = await load(page, compactClassicFixture(packing), "classic");
      await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
      await expect(root.locator("[data-cv-page]")).toHaveCount(2);
      const before = await saved(page);
      await autoFit(page);
      await expect(root.locator("[data-cv-page]")).toHaveCount(1);
      const after = await saved(page);
      expect(after.design).toEqual(before.design);
      expect({ ...after.data, sectionLayouts: undefined }).toEqual({
        ...before.data,
        sectionLayouts: undefined,
      });
      for (const key of cvSectionOrder(before.data)) {
        expect(after.data.sectionLayouts[key].page).toBe(1);
        expect(after.data.sectionLayouts[key].width).toBe(before.data.sectionLayouts[key].width);
        expect(after.data.sectionLayouts[key].packing).toBe(
          before.data.sectionLayouts[key].packing,
        );
      }
      for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
        const output = await collectDocument(page, selector, "cv");
        expect(output).toHaveLength(1);
        expect(output.flatMap((p) => p.issues)).toEqual([]);
        for (const text of ["Französisch", "Volleyball im Verein", "Herr Thomas Weber"])
          expect(output[0].text).toContain(text);
      }
      await autoFit(page);
      await expect.poll(() => saved(page)).toEqual(after);
      await page.reload();
      await waitEditorReady(page);
      await expect(root.locator("[data-cv-page]")).toHaveCount(1);
      await expect.poll(() => saved(page)).toEqual(after);
      if (!mobile) {
        await page.getByRole("button", { name: "Download", exact: true }).click();
        const downloading = page.waitForEvent("download");
        await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
        const download = await downloading;
        const filename = resolve(`artifacts/smart-fit-29okt/compact-classic-${packing}.pdf`);
        await mkdir("artifacts/smart-fit-29okt", { recursive: true });
        await download.saveAs(filename);
        const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const task = getDocument({
          data: new Uint8Array(await readFile(filename)),
          disableFontFace: true,
        });
        const pdf = await task.promise;
        try {
          expect(pdf.numPages).toBe(1);
          const content = await (await pdf.getPage(1)).getTextContent();
          const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
          expect(text).toContain("Französisch");
          expect(text).toContain("Volleyball im Verein");
          expect(text.match(/Herr Thomas Weber/g)).toHaveLength(1);
        } finally {
          await task.destroy();
        }
      }
    });
  }
}

test("smart fit long compact classic content stays on two pages without shrinking", async ({
  page,
}) => {
  const data = compactClassicFixture();
  data.hobbys = Array.from(
    { length: 15 },
    (_, index) =>
      `Vereinsprojekt ${index + 1}: Gemeinsam einen grösseren Anlass sorgfältig planen und umsetzen`,
  );
  const root = await load(page, data, "classic");
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
  const before = await saved(page);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  expect((await saved(page)).design).toEqual(before.design);
  expect((await saved(page)).data.hobbys).toEqual(before.data.hobbys);
  for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
    const output = await collectDocument(page, selector, "cv");
    expect(output).toHaveLength(2);
    expect(output.flatMap((p) => p.issues)).toEqual([]);
    for (const text of data.hobbys) expect(output.map((p) => p.text).join(" ")).toContain(text);
  }
});

test("smart fit compact classic keeps a freely placed second-page reference", async ({ page }) => {
  const data = compactClassicFixture();
  data.sectionLayouts!.referenzen = {
    page: 2,
    width: "full",
    packing: "rows",
    positioning: "free",
    x: 24,
    y: 68,
    widthMm: 150,
    heightMm: 45,
  };
  const root = await load(page, data, "classic");
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
  const before = await saved(page);
  await autoFit(page);
  await expect(root.locator("[data-cv-page]")).toHaveCount(2);
  expect((await saved(page)).data.sectionLayouts.referenzen).toEqual(
    before.data.sectionLayouts.referenzen,
  );
  expect((await saved(page)).design).toEqual(before.design);
});
