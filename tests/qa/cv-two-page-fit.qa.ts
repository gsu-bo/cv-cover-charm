import { expect, test, type Page } from "@playwright/test";
import { DEMO_CV, type CvData, type CvDesign } from "../../src/components/cv/types";
import { BASE_URL, waitEditorReady } from "../e2e/support/dossier-gallery-shared";
import { collectDocument, documentRoots } from "./pagination-browser";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import approvedProject from "../fixtures/import/modern-sidebar-from-23okt.json" with { type: "json" };
import { readZipEntries } from "../../src/lib/docx-next/zip";

async function load(
  page: Page,
  data: CvData,
  layout = "classic",
  design: Partial<CvDesign> = {},
  extraStorage: Record<string, string> = {},
) {
  await page.goto(`${BASE_URL}/fonts/Cabin-OFL.txt`);
  await page.evaluate(
    ({ data, layout, design, extraStorage }) => {
      localStorage.clear();
      localStorage.setItem(
        "lebenslauf:v1",
        JSON.stringify({
          version: 6,
          data,
          design: {
            template: "modern",
            colors: {},
            bgOpacity: 0.25,
            useElements: false,
            ...design,
          },
          elements: [],
          elementStyles: {},
        }),
      );
      localStorage.setItem("lebenslauf:layout:v1", layout);
      localStorage.setItem("lebenslauf:photo-place:v1", JSON.stringify({ mode: "auto" }));
      for (const [key, value] of Object.entries(extraStorage)) localStorage.setItem(key, value);
    },
    { data, layout, design, extraStorage },
  );
  await page.goto(`${BASE_URL}/lebenslauf`);
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
  return page.locator(documentRoots("cv").web).first();
}

async function two(page: Page) {
  await page.getByRole("button", { name: "Menü", exact: true }).click();
  await page.locator('[data-cv-page-fit-mode-control="two"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-cv-page-fit-mode="two"]')).toHaveCount(0);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
}

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>(
      '[data-dossier-document="cv"][data-export-mode="false"]',
    )!;
    const wrapper = root.parentElement!;
    const path = "/src/components/cv/page-fit.ts";
    const helpers = await import(path);
    return {
      saved: JSON.parse(localStorage.getItem("lebenslauf:v1")!),
      measured: helpers.measureCvPageFitSectionHeights(wrapper),
      pages: Array.from(root.querySelectorAll<HTMLElement>("[data-cv-page]")).map((sheet) => {
        const main = sheet.querySelector<HTMLElement>("[data-cv-main]")!;
        const rect = main.getBoundingClientRect();
        const height = Array.from(main.children).reduce(
          (sum, node) => sum + node.getBoundingClientRect().height,
          0,
        );
        return { text: sheet.textContent, mainFill: height / rect.height };
      }),
    };
  });
}

test("two-page: prior Masonry must not change the resulting full-width split", async ({ page }) => {
  const results = [];
  for (const compact of [false, true]) {
    const data = structuredClone(DEMO_CV);
    data.person.foto = "";
    if (compact)
      data.sectionLayouts = Object.fromEntries(
        ["sprachen", "hobbys", "staerken"].map((key) => [
          key,
          { page: 1, width: "half", positioning: "flow", packing: "masonry" },
        ]),
      );
    await load(page, data);
    const before = await snapshot(page);
    await two(page);
    const after = await snapshot(page);
    results.push({ compact, before, after });
  }
  await mkdir("artifacts/two-page-fit", { recursive: true });
  await writeFile("artifacts/two-page-fit/masonry-split.json", JSON.stringify(results, null, 2));
  expect(results[1].after.saved.data.sectionLayouts).toEqual(
    results[0].after.saved.data.sectionLayouts,
  );
});

async function checkedOutput(page: Page, expectedPages = 2) {
  for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
    const pages = await collectDocument(page, selector, "cv");
    expect(pages).toHaveLength(expectedPages);
    expect(pages.flatMap((p) => p.issues)).toEqual([]);
    const text = pages.map((p) => p.text).join(" ");
    expect(text).toContain("Herr Thomas Weber");
    expect(text).toContain("Französisch");
  }
}

async function repeatAndReload(page: Page) {
  const after = (await snapshot(page)).saved;
  await two(page);
  expect((await snapshot(page)).saved).toEqual(after);
  await page.reload();
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => (await snapshot(page)).saved).toEqual(after);
  await checkedOutput(page);
}

async function actualPdf(page: Page, name: string, markers = ["Herr Thomas Weber", "Französisch"]) {
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const download = await downloading;
  await mkdir("artifacts/two-page-fit", { recursive: true });
  const path = resolve(`artifacts/two-page-fit/${name}.pdf`);
  await download.saveAs(path);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), disableFontFace: true });
  const pdf = await task.promise;
  try {
    expect(pdf.numPages).toBe(2);
    const text = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      text.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    for (const marker of markers) expect(text.join(" ")).toContain(marker);
  } finally {
    await task.destroy();
  }
}

for (const layout of ["classic", "modern"]) {
  test(`two-page ${layout}: an oversized experience rubric reuses page one and continues on page two`, async ({
    page,
  }) => {
    const data = structuredClone(DEMO_CV);
    data.person.foto = "";
    data.schule = [];
    data.sprachen = [];
    data.hobbys = [];
    data.staerken = [];
    data.referenzen = [];
    data.customSections = [];
    data.erfahrung = Array.from({ length: 10 }, (_, index) => ({
      ...DEMO_CV.erfahrung[0],
      id: `continued-experience-${index}`,
      titel: `Praxis${String(index + 1).padStart(2, "0")}`,
      ort: "Beispiel AG",
      beschreibung:
        "Selbstständige Planung, Zusammenarbeit und Dokumentation von Aufgaben. ".repeat(4) +
        ` EndePraxis${String(index + 1).padStart(2, "0")}`,
    }));
    data.sectionLayouts = { erfahrung: { page: 2, width: "full", positioning: "flow" } };
    const root = await load(page, data, layout, {
      bodyScale: 1.04,
      headingScale: 1.06,
      titleScale: 1.1,
    });
    const initial = await snapshot(page);
    const before = initial.saved;
    await mkdir("artifacts/two-page-fit", { recursive: true });
    await writeFile(
      `artifacts/two-page-fit/continued-${layout}-before.json`,
      JSON.stringify(initial, null, 2),
    );
    await expect(root.locator("[data-cv-page]")).toHaveCount(3);
    await two(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    await expect
      .poll(async () => (await snapshot(page)).saved.data.sectionLayouts.erfahrung.page)
      .toBe(1);
    const after = (await snapshot(page)).saved;
    expect(after.design).toEqual(before.design);
    expect({ ...after.data, sectionLayouts: undefined }).toEqual({
      ...before.data,
      sectionLayouts: undefined,
    });
    const markers = data.erfahrung.flatMap((entry, index) => [
      entry.titel,
      `EndePraxis${String(index + 1).padStart(2, "0")}`,
    ]);
    const check = async () => {
      for (const selector of [documentRoots("cv").web, documentRoots("cv").canonical]) {
        const pages = await collectDocument(page, selector, "cv");
        expect(pages).toHaveLength(2);
        expect(pages.flatMap((page) => page.issues)).toEqual([]);
        const text = pages.map((page) => page.text).join(" ");
        for (const marker of markers) expect(text).toContain(marker);
      }
    };
    await check();
    await two(page);
    expect((await snapshot(page)).saved).toEqual(after);
    await page.reload();
    await waitEditorReady(page);
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => (await snapshot(page)).saved).toEqual(after);
    await check();
    await actualPdf(page, `continued-${layout}`, markers);
    await writeFile(
      `artifacts/two-page-fit/continued-${layout}.json`,
      JSON.stringify({ before, after, markers }, null, 2),
    );
  });
}

for (const layout of ["classic", "modern"]) {
  test(`two-page ${layout}: preserves custom typography and source order, repeats and exports PDF`, async ({
    page,
  }) => {
    const data = structuredClone(DEMO_CV);
    data.person.foto = "";
    const root = await load(page, data, layout, {
      bodyScale: 1.08,
      headingScale: 1.12,
      titleScale: 1.16,
    });
    const before = (await snapshot(page)).saved;
    await two(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    const after = (await snapshot(page)).saved;
    expect(after.design).toEqual(before.design);
    expect({ ...after.data, sectionLayouts: undefined }).toEqual({
      ...before.data,
      sectionLayouts: undefined,
    });
    await checkedOutput(page);
    await repeatAndReload(page);
    await actualPdf(page, `custom-${layout}`);
  });
}

for (const mirrored of [false, true]) {
  test(`two-page long Sidebar ${mirrored ? "mobile right" : "desktop left"}: balances separately with automatic photo`, async ({
    page,
  }) => {
    if (mirrored) await page.setViewportSize({ width: 390, height: 844 });
    const data = structuredClone(DEMO_CV);
    data.person.foto = approvedProject.cv.data.person.foto;
    data.sprachen = Array.from({ length: 10 }, (_, i) => ({
      id: `language-${i}`,
      name: `Sprache ${i + 1}`,
      niveau: "Gute mündliche und schriftliche Kenntnisse",
    }));
    data.sprachen[0].name = "Französisch";
    data.hobbys = Array.from(
      { length: 12 },
      (_, i) => `Kreatives Hobby ${i + 1} mit regelmässigem Training`,
    );
    const root = await load(
      page,
      data,
      "modern",
      {},
      { "lebenslauf:info-position:v1": mirrored ? "mirrored" : "standard" },
    );
    const before = (await snapshot(page)).saved;
    await two(page);
    await expect(root.locator("[data-cv-page]")).toHaveCount(2);
    const after = (await snapshot(page)).saved;
    expect(after.data.person.foto).toBe(before.data.person.foto);
    expect(after.design).toEqual(before.design);
    await checkedOutput(page);
    await repeatAndReload(page);
    await writeFile(
      `artifacts/two-page-fit/side-${mirrored ? "right" : "left"}.json`,
      JSON.stringify({ before, after }, null, 2),
    );
  });
}

test("two-page: custom continuation top and section spacing are measured and preserved", async ({
  page,
}) => {
  const data = structuredClone(DEMO_CV);
  data.person.foto = "";
  await load(
    page,
    data,
    "classic",
    {},
    { "lebenslauf:continuation-top-margin:v1": "110", "lebenslauf:section-gap:v1": "4" },
  );
  await two(page);
  await checkedOutput(page);
  await repeatAndReload(page);
  expect(
    await page.evaluate(() => localStorage.getItem("lebenslauf:continuation-top-margin:v1")),
  ).toBe("110");
  expect(await page.evaluate(() => localStorage.getItem("lebenslauf:section-gap:v1"))).toBe("4");
});

test("two-page: an impossible fit retains the source instead of clipping or shrinking", async ({
  page,
}) => {
  const data = structuredClone(DEMO_CV);
  data.person.foto = "";
  data.erfahrung = Array.from({ length: 30 }, (_, i) => ({
    ...data.erfahrung[0],
    id: `long-${i}`,
    beschreibung: "Planung und Zusammenarbeit. ".repeat(10),
  }));
  await load(page, data);
  const before = (await snapshot(page)).saved;
  await two(page);
  expect((await snapshot(page)).saved).toEqual(before);
  await expect(
    page
      .locator('[role="status"]:visible')
      .filter({ hasText: "Dieser Inhalt passt mit deinen Einstellungen nicht auf 2 Seiten." }),
  ).toBeVisible();
  await two(page);
  expect((await snapshot(page)).saved).toEqual(before);
});

test("two-page: protects a free second-page rubric and its coordinates", async ({ page }) => {
  const data = structuredClone(DEMO_CV);
  data.person.foto = "";
  data.sectionLayouts = {
    staerken: { page: 2, positioning: "free", width: "half", x: 25, y: 80, widthMm: 65 },
  };
  await load(page, data);
  const before = (await snapshot(page)).saved;
  await two(page);
  expect((await snapshot(page)).saved.data.sectionLayouts.staerken).toEqual(
    before.data.sectionLayouts.staerken,
  );
});

async function loadWordProject(page: Page, input: typeof approvedProject) {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(BASE_URL);
  const reloaded = page.waitForEvent("domcontentloaded", { timeout: 20_000 });
  await page.locator('input[type="file"][accept*="json"]').setInputFiles({
    name: "two-page.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(input)),
  });
  await reloaded;
  await page.goto(`${BASE_URL}/lebenslauf`);
  await waitEditorReady(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[role="status"][title="Automatisch gespeichert"]')).toBeVisible();
}

test("two-page: the editor offers CV and dossier DOCX alongside PDF after reload", async ({
  page,
}) => {
  await loadWordProject(page, approvedProject);
  await two(page);
  await checkedOutput(page);
  const before = (await snapshot(page)).saved;
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await waitEditorReady(page);
      await expect.poll(async () => (await snapshot(page)).saved).toEqual(before);
    }
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "DOCX", exact: true })).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "Dossier DOCX", exact: true })).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "PDF", exact: true })).toBeEnabled();
    await page.keyboard.press("Escape");
  }
  await actualPdf(page, "native-two-page-pdf-alternative");
  expect((await snapshot(page)).saved).toEqual(before);
  expect(before.data.person.foto).toBe(approvedProject.cv.data.person.foto);
  await page.goto(BASE_URL);
  await page.getByRole("button").filter({ hasText: "Gesamtdossier herunterladen" }).click();
  const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
  await expect(dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)" })).toBeEnabled();
  await expect(dialog.getByRole("radio", { name: "Fertiges Dossier (PDF)" })).toBeEnabled();
});

async function downloadCvDocx(page: Page) {
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "DOCX", exact: true }).click();
  return downloading;
}

for (const { label, mirrored, width, long } of [
  { label: "left", mirrored: false },
  { label: "right", mirrored: true },
  { label: "narrow", mirrored: false, width: 0.22 },
  { label: "wide", mirrored: true, width: 0.5 },
  { label: "long", mirrored: false, long: true },
]) {
  test(`two-page Word download: ${label} preserves semantic fields in two native tables`, async ({
    page,
  }) => {
    const input = structuredClone(approvedProject);
    input.cv.portableState.infoPosition = mirrored ? "mirrored" : "standard";
    input.cv.portableState.mirrored = mirrored;
    if (width) input.cv.design.sidebarPct = width;
    if (long)
      input.cv.data.erfahrung.push(
        ...Array.from({ length: 7 }, (_, index) => ({
          ...input.cv.data.erfahrung[0],
          id: `probe-praxis-${index + 1}`,
          titel: `Praxiseinsatz ${index + 1}`,
          ort: "Beispielbetrieb",
          beschreibung:
            "Planung und Dokumentation von Aufgaben. Zusammenarbeit im Team. ".repeat(3) +
            `Abschluss ${index + 1}.`,
        })),
      );
    await loadWordProject(page, input);
    await two(page);
    await checkedOutput(page);
    const saved = (await snapshot(page)).saved;
    await page.reload();
    await waitEditorReady(page);
    await expect.poll(async () => (await snapshot(page)).saved).toEqual(saved);
    const download = await downloadCvDocx(page);
    expect((await snapshot(page)).saved).toEqual(saved);

    await mkdir("artifacts/two-page-fit", { recursive: true });
    const filename = `artifacts/two-page-fit/word-download-${label}.docx`;
    await download.saveAs(filename);
    const bytes = await readFile(filename);
    const entry = readZipEntries(bytes).find((entry) => entry.name === "word/document.xml");
    const xml = new TextDecoder().decode(entry?.bytes);
    const split = "<w:pageBreakBefore/>";
    const pages = xml.split(split);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('w:val="cv.sidebar"');
    expect(pages[0]).toContain('name="cv.person.photo"');
    const portrait = pages[0]
      .match(/<wp:anchor\b[^>]*>[\s\S]*?<\/wp:anchor>/g)
      ?.find((anchor) => anchor.includes('name="cv.person.photo"'));
    expect(portrait).toContain("<a:tile ");
    expect(portrait).toContain('<mc:Choice Requires="a14">');
    expect(pages[1]).toContain('w:val="cv.sidebar.continuation"');
    expect(pages[1]).toContain("Herr Thomas Weber");
    expect(pages[1]).not.toContain('name="cv.person.photo"');
    const fieldIds = Array.from(xml.matchAll(/<w:tag w:val="([^"]+)"\/>/g), ([, id]) => id);
    expect(new Set(fieldIds).size).toBe(fieldIds.length);
    expect(fieldIds).toHaveLength(long ? 71 : 43);
    if (long)
      for (let index = 1; index <= 7; index++) {
        const field = `w:val="cv.entry.erfahrung:probe-praxis-${index}.title"`;
        expect(pages[index <= 3 ? 0 : 1]).toContain(field);
      }
  });
}

for (const { mirrored, withOverflow, main } of [
  { mirrored: false, withOverflow: false, main: false },
  { mirrored: true, withOverflow: false, main: false },
  { mirrored: false, withOverflow: true, main: false },
  { mirrored: false, withOverflow: false, main: true },
  { mirrored: true, withOverflow: false, main: true },
] as const) {
  const side = mirrored ? "right" : "left";
  const area = main ? `main area with ${side} sidebar` : `${side} sidebar`;
  const label = withOverflow ? `${area} after flowing languages` : area;
  test(`two-page Word download: paired rubrics fit in the ${label} on page two`, async ({
    page,
  }, info) => {
    const input = structuredClone(approvedProject);
    if (main && !mirrored) input.chrome.shared.headerMode = "compact";
    input.cv.portableState.infoPosition = mirrored ? "mirrored" : "standard";
    input.cv.portableState.mirrored = mirrored;
    // A saved Classic packing preference is dormant in the Modern sidebar layout.
    const packing = main && mirrored ? "masonry" : "rows";
    const half = { page: 2, width: "half", positioning: "flow", packing } as const;
    input.cv.data.sectionLayouts = { hobbys: half, staerken: half };
    if (main)
      Object.assign(input.cv.portableState.placements, { hobbys: "main", staerken: "main" });
    input.cv.data.hobbys = ["Volleyball", "Fotografie"];
    input.cv.data.staerken = ["Teamarbeit", "Zuverlässigkeit"];
    if (withOverflow) {
      const order = input.cv.data.sectionOrder.filter((key) => key !== "sprachen");
      order.splice(order.indexOf("staerken"), 0, "sprachen");
      input.cv.data.sectionOrder = order;
      input.cv.data.sprachen.push(
        ...Array.from({ length: 18 }, (_, i) => ({
          id: `qa-language-${i + 1}`,
          name: `Prüfsprache ${i + 1}`,
          niveau: "Einfache Gespräche in Alltag und Beruf",
        })),
      );
    }
    await loadWordProject(page, input);
    await checkedOutput(page);
    const preview = page.locator(documentRoots("cv").web);
    const rail = preview
      .locator('[data-cv-page="1"]')
      .locator(main ? "[data-cv-main]" : `[data-cv-sidebar-side="${side}"]`);
    const section = main ? "data-cv-rubric" : "data-cv-fit-section";
    if (packing === "masonry")
      await expect(rail.locator('[data-cv-rubric="hobbys"]')).toHaveAttribute(
        "data-cv-section-packing",
        "rows",
      );
    const left = await rail.locator(`[${section}="hobbys"]`).boundingBox();
    const right = await rail.locator(`[${section}="staerken"]`).boundingBox();
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(left!.x + left!.width).toBeLessThan(right!.x);
    expect(Math.abs(left!.y - right!.y)).toBeLessThan(1);
    if (withOverflow) {
      const continuation = rail.getByText("Prüfsprache 18", { exact: true });
      await expect(continuation).toBeVisible();
      expect((await continuation.boundingBox())!.y).toBeLessThan(left!.y);
    }
    await expect(preview.locator('[data-cv-page="0"]')).not.toContainText("Volleyball");
    await expect(preview.locator('[data-cv-page="0"]')).not.toContainText("Teamarbeit");

    const saved = (await snapshot(page)).saved;
    expect(saved.data.sectionLayouts.hobbys.packing).toBe(packing);
    const download = await downloadCvDocx(page);
    const filename = info.outputPath(
      `paired-${main ? "main" : "sidebar"}-${withOverflow ? "overflow" : side}.docx`,
    );
    await download.saveAs(filename);
    expect((await snapshot(page)).saved).toEqual(saved);
    const part = readZipEntries(await readFile(filename)).find(
      ({ name }) => name === "word/document.xml",
    );
    const xml = new TextDecoder().decode(part?.bytes);
    const pages = xml.split("<w:pageBreakBefore/>");
    expect(pages).toHaveLength(2);
    expect(pages[0]).not.toContain('w:val="cv.section.hobbys.heading"');
    expect(pages[0]).not.toContain('w:val="cv.section.staerken.heading"');
    expect(pages[0]).toContain('name="cv.person.photo"');
    expect(pages[1]).not.toContain('name="cv.person.photo"');
    const caption = 'w:val="cv.section.hobbys.half-row"';
    expect(pages[1]).toContain(caption);
    if (withOverflow) {
      expect(pages[1]).toContain("Prüfsprache 18");
      expect(pages[1].indexOf("Prüfsprache 18")).toBeLessThan(pages[1].indexOf(caption));
    }
    const pair = pages[1].split(caption)[1].split("</w:tbl>")[0];
    const grid = [...pair.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map(([, width]) => Number(width));
    expect(grid).toHaveLength(3);
    expect(Math.abs(grid[0] - grid[2])).toBeLessThanOrEqual(1);
    expect(Math.abs(grid[1] - Math.round(((main ? 6 : 2.2) * 1440) / 25.4))).toBeLessThanOrEqual(1);
    const cells = pair.split("</w:tc>");
    expect(cells[0]).toContain("Volleyball");
    expect(cells[0]).toContain("Fotografie");
    expect(cells[0]).not.toContain("Teamarbeit");
    expect(cells[2]).toContain("Teamarbeit");
    expect(cells[2]).toContain("Zuverlässigkeit");
    expect(xml.match(/w:tag w:val="cv.section.hobbys.heading"/g)).toHaveLength(1);
    expect(xml.match(/w:tag w:val="cv.section.staerken.heading"/g)).toHaveLength(1);

    if (mirrored || withOverflow) return;
    let dossierDownload;
    if (main) {
      await page.goto(BASE_URL);
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
      await dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)" }).click();
      dossierDownload = page.waitForEvent("download");
      await dialog.getByRole("button", { name: "DOCX herunterladen", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Download", exact: true }).click();
      dossierDownload = page.waitForEvent("download");
      await page.getByRole("menuitem", { name: "Dossier DOCX", exact: true }).click();
    }
    await mkdir("artifacts/two-page-fit", { recursive: true });
    const dossierFile = `artifacts/two-page-fit/dossier-paired-${main ? "main" : "sidebar"}.docx`;
    await (await dossierDownload).saveAs(dossierFile);
    const dossierPart = readZipEntries(await readFile(dossierFile)).find(
      ({ name }) => name === "word/document.xml",
    );
    const dossierXml = new TextDecoder().decode(dossierPart?.bytes);
    const sections = dossierXml.split("</w:sectPr>");
    expect(sections).toHaveLength(4);
    expect(sections[0]).toContain('r:id="cover-header"');
    expect(sections[1]).toContain('w:val="letter.subject"');
    if (main) expect(sections[1]).toContain('name="letter.chrome-paint.first.header"');
    expect(sections[2]).toContain('r:id="cv-header"');
    const cvPages = sections[2].split("<w:pageBreakBefore/>");
    expect(cvPages).toHaveLength(2);
    expect(cvPages[0]).toContain('name="cv.person.photo"');
    expect(cvPages[0]).not.toContain(caption);
    expect(cvPages[1]).not.toContain('name="cv.person.photo"');
    expect(cvPages[1]).toContain(caption);
    const dossierPair = cvPages[1].split(caption)[1].split("</w:tbl>")[0];
    expect(dossierPair.match(/<w:gridCol w:w="\d+"\/>/g)).toEqual(
      pair.match(/<w:gridCol w:w="\d+"\/>/g),
    );
    const dossierCells = dossierPair.split("</w:tc>");
    expect(dossierCells[0]).toContain("Fotografie");
    expect(dossierCells[2]).toContain("Teamarbeit");
  });
}
