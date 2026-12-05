import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { copyFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { paginationFixture, type PaginationFixture } from "./pagination-fixtures";
import {
  DEFAULT_DOSSIER_CHROME_STATE,
  DOSSIER_CHROME_STORAGE_KEY,
} from "../../src/lib/dossier-chrome";
import { normalizeContent } from "./pagination-assertions";
import { importNativeDossier, waitForNativeEditorSaved } from "../e2e/support/native-docx-fixture";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import {
  auditDocument,
  collectDocument,
  documentRoots,
  evidenceDir,
  loadFixture,
  runtimeProvenance,
} from "./pagination-browser";

const exportRoot = "[data-letter-standalone-export] [data-letter-document-root]";
async function loadLetter(page: Page, advisory = true) {
  if (advisory)
    await page.addInitScript(() => {
      const install = () => {
        if (!document.head || document.getElementById("consent-boundary-probe")) return;
        const style = document.createElement("style");
        style.id = "consent-boundary-probe";
        style.textContent =
          "[data-letter-pagination-measurements] [data-letter-text-layer]{height:0!important;min-height:0!important;max-height:0!important;bottom:auto!important}";
        document.head.append(style);
      };
      new MutationObserver(install).observe(document, { childList: true, subtree: true });
      install();
    });
  const fixture = paginationFixture("brief", { paragraphs: 2 });
  await loadFixture(page, fixture, "letter");
  return fixture;
}
async function attach(info: TestInfo, result: unknown) {
  await info.attach("consent-boundary", {
    body: JSON.stringify({ ...runtimeProvenance(), result }, null, 2),
    contentType: "application/json",
  });
}
const openDownload = (page: Page) =>
  page.getByRole("button", { name: "Download", exact: true }).click();
const normal = (page: Page) => page.getByRole("menuitem", { name: "PDF", exact: true });
const override = (page: Page) =>
  page.getByRole("menuitem", { name: "PDF trotzdem herunterladen", exact: true });
async function status(page: Page) {
  return page.locator(exportRoot).evaluate(async (root) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const path = "/src/lib/pdf-preflight.ts";
    return (await import(path)).inspectPdfPreflight(root, "letter").status;
  });
}

const hobbyMarkers = Array.from(
  { length: 36 },
  (_, index) => `QAHOBBY${String(index + 1).padStart(3, "0")}`,
);

async function openLongSidebar(
  page: Page,
  side: "left" | "right",
  firstPage: 1 | 2,
  width: "full" | "half" | "mixed",
) {
  const project = await importNativeDossier(page, (input) => {
    input.cv.portableState.mirrored = side === "right";
    input.cv.portableState.infoPosition = side === "right" ? "mirrored" : "standard";
    if (firstPage === 2 || width !== "full")
      input.cv.data.sectionLayouts = {
        ...input.cv.data.sectionLayouts,
        hobbys: {
          page: firstPage,
          width: width === "half" ? "half" : "full",
          positioning: "flow",
          packing: "rows",
        },
      };
    if (width === "mixed") {
      const half = { page: firstPage, width: "half", positioning: "flow", packing: "rows" };
      input.cv.data.sectionLayouts = {
        ...input.cv.data.sectionLayouts,
        sprachen: half,
        staerken: half,
      };
      const order = input.cv.data.sectionOrder.filter(
        (key) => !["hobbys", "sprachen", "staerken"].includes(key),
      );
      const pair = side === "left" ? ["sprachen", "staerken"] : ["staerken", "sprachen"];
      order.splice(order.indexOf("referenzen"), 0, "hobbys", ...pair);
      input.cv.data.sectionOrder = order;
      input.cv.data.sprachen = [
        {
          id: "qa-half-language",
          name: "QALANG",
          niveau: "Grundkenntnisse im Schriftlichen und im täglichen Austausch",
        },
      ];
      input.cv.data.staerken = ["QAPOWER"];
    }
    input.cv.data.hobbys = hobbyMarkers.map(
      (marker) =>
        `${marker} Fotografie und gemeinsame Projekte mit klaren Arbeitsschritten und Verantwortung.`,
    );
    if (width === "half") {
      input.cv.data.sectionLayouts = {
        ...input.cv.data.sectionLayouts,
        staerken: { page: firstPage, width: "half", positioning: "flow", packing: "rows" },
      };
      const order = input.cv.data.sectionOrder.filter(
        (key) => key !== "hobbys" && key !== "staerken",
      );
      order.splice(
        order.indexOf("referenzen"),
        0,
        ...(side === "left" ? ["hobbys", "staerken"] : ["staerken", "hobbys"]),
      );
      input.cv.data.sectionOrder = order;
      input.cv.data.staerken = ["QAPAIR"];
      if (side === "right") input.cv.data.hobbys = [input.cv.data.hobbys.join(" ")];
    }
  });
  await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
  await waitForNativeEditorSaved(page);
  return project;
}

async function pdfSidebarMarkers(filename: string, markers = /QAHOBBY\d{3}/g) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({
    data: new Uint8Array(await readFile(filename)),
    disableFontFace: true,
  });
  const pdf = await loading.promise;
  try {
    return await Promise.all(
      Array.from({ length: pdf.numPages }, async (_, index) => {
        const { items } = await (await pdf.getPage(index + 1)).getTextContent();
        return (
          items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" ")
            .match(markers) ?? []
        );
      }),
    );
  } finally {
    await loading.destroy();
  }
}

for (const [side, pageNumber] of [
  ["left", 1],
  ["right", 2],
] as const) {
  test(`standalone CV prevents a clipped ${side} sidebar PDF on page ${pageNumber} and exports the indivisible entry after moving it`, async ({
    page,
  }, info) => {
    await importNativeDossier(page, (input) => {
      input.cv.portableState.mirrored = side === "right";
      input.cv.portableState.infoPosition = side === "right" ? "mirrored" : "standard";
      input.cv.data.sectionLayouts = {
        ...input.cv.data.sectionLayouts,
        sprachen: { page: pageNumber, width: "half", positioning: "flow", packing: "rows" },
      };
      input.cv.data.sprachen = [
        {
          id: "qa-oversized-language",
          name: "Deutsch",
          niveau: hobbyMarkers
            .map((marker) => `${marker} Beschreibung von Sprachkenntnissen im Alltag.`)
            .join(" "),
        },
      ];
    });
    await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const preview = page.locator(documentRoots("cv").web);
    const sidebar = preview.locator(
      `[data-cv-page="${pageNumber - 1}"] [data-cv-sidebar-side="${side}"]`,
    );
    await expect(sidebar).toContainText(hobbyMarkers.at(-1)!);
    expect(await sidebar.evaluate((rail) => rail.scrollHeight > rail.clientHeight)).toBe(true);
    const warning = `Auf Seite ${pageNumber} wird Text in der seitlichen Spalte abgeschnitten`;
    await expect(page.getByText(warning)).toBeVisible();

    const downloads: string[] = [];
    page.on("download", (file) => downloads.push(file.suggestedFilename()));
    await openDownload(page);
    await normal(page).click();
    await expect(page.getByRole("status").filter({ hasText: warning })).toBeVisible();
    expect(downloads).toEqual([]);

    const languages = page.locator('[data-editor-section-title="Sprachen"]');
    const section = languages.getByRole("button", { name: /Sprachen/ });
    if ((await section.getAttribute("aria-expanded")) !== "true") await section.click();
    await languages.getByRole("button", { name: "Main", exact: true }).click();
    await languages.getByLabel("sprachen: Breite").selectOption("full");
    await expect(
      preview.locator("[data-cv-page] [data-cv-main]").getByText(hobbyMarkers.at(-1)!),
    ).toBeVisible();
    await openDownload(page);
    const [download] = await Promise.all([page.waitForEvent("download"), normal(page).click()]);
    const filename = info.outputPath(`sidebar-${side}-recovered.pdf`);
    await download.saveAs(filename);
    expect((await pdfSidebarMarkers(filename)).flat()).toEqual(hobbyMarkers);
    expect(downloads).toHaveLength(1);
  });

  test(`standalone CV flows a long ${side} sidebar from page ${pageNumber} through Web and PDF`, async ({
    page,
  }, info) => {
    const project = await openLongSidebar(page, side, pageNumber, "full");
    const preview = page.locator(documentRoots("cv").web);
    const pages = preview.locator("[data-cv-page]");
    const rails = pages.locator(`[data-cv-sidebar-side="${side}"]`);
    const distribution = () =>
      rails.evaluateAll((nodes) =>
        nodes.map((node) => node.textContent?.match(/QAHOBBY\d{3}/g) ?? []),
      );
    await expect(rails.last()).toContainText(hobbyMarkers.at(-1)!);
    const before = await distribution();
    expect(before.flat()).toEqual(hobbyMarkers);
    expect(before.findIndex((markers) => markers.length)).toBe(pageNumber - 1);
    expect(before.filter((markers) => markers.length).length).toBeGreaterThan(1);
    expect(
      await rails.evaluateAll((nodes) =>
        nodes.every((node) => node.scrollHeight <= node.clientHeight + 1),
      ),
    ).toBe(true);
    await expect(pages.locator('[data-dossier-field-id="cv.section.hobbys.heading"]')).toHaveCount(
      1,
    );
    await expect(pages.locator("[data-cv-main]").filter({ hasText: /QAHOBBY\d{3}/ })).toHaveCount(
      0,
    );
    await openDownload(page);
    const [download] = await Promise.all([page.waitForEvent("download"), normal(page).click()]);
    const filename = info.outputPath(`sidebar-${side}-flow.pdf`);
    await download.saveAs(filename);
    expect(await pdfSidebarMarkers(filename)).toEqual(before);
    await page.reload({ waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    await expect.poll(distribution).toEqual(before);
    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem("lebenslauf:v1")!).data,
    );
    expect(saved.hobbys).toEqual(project.cv.data.hobbys);
    expect(saved.sectionLayouts).toEqual(project.cv.data.sectionLayouts);

    if (side === "left") {
      const onePageDemand = await preview.evaluate(async (root) => {
        const path = "/src/components/cv/page-fit.ts";
        return (await import(path)).measureCvOnePageDemand(root);
      });
      expect(onePageDemand).toBeGreaterThan(1);
      const section = page.locator('[data-editor-section-title="Hobbys & Interessen"]');
      const toggle = section.getByRole("button", { name: /Hobbys & Interessen/ });
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      const entries = section.locator('input[data-dossier-field-id^="cv.entry.hobbys:"]');
      for (let index = hobbyMarkers.length - 1; index >= 3; index--) {
        await entries.nth(index).fill("");
      }
      await expect(pages).toHaveCount(1);
      await expect.poll(distribution).toEqual([hobbyMarkers.slice(0, 3)]);
    } else {
      await page.goto("http://127.0.0.1:4173/");
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
      const combined = dialog.getByRole("button", {
        name: /^(PDF herunterladen|Dossier herunterladen)$/,
      });
      const [dossier] = await Promise.all([page.waitForEvent("download"), combined.click()]);
      const combinedFilename = info.outputPath("dossier-sidebar-flow.pdf");
      await dossier.saveAs(combinedFilename);
      expect((await pdfSidebarMarkers(combinedFilename)).slice(-before.length)).toEqual(before);
    }
  });

  test(`a tall half-width ${side} sidebar section continues in its original track`, async ({
    page,
  }, info) => {
    const project = await openLongSidebar(page, side, pageNumber, "half");
    const preview = page.locator(documentRoots("cv").web);
    const rails = preview.locator(`[data-cv-page] [data-cv-sidebar-side="${side}"]`);
    const longSection = rails.locator('[data-cv-fit-section="hobbys"]');
    await expect.poll(() => longSection.count()).toBeGreaterThan(1);
    const sectionPosition = (key: string) =>
      rails.locator(`[data-cv-fit-section="${key}"]`).evaluateAll((nodes) =>
        nodes.map((node) => ({
          track: getComputedStyle(node).gridColumnStart,
          page: Number(node.closest("[data-cv-page]")?.getAttribute("data-cv-page")),
        })),
      );
    const positions = await sectionPosition("hobbys");
    const pairedPositions = await sectionPosition("staerken");
    const track = side === "left" ? "1" : "2";
    expect(positions.every((fragment) => fragment.track === track)).toBe(true);
    expect(positions[0].page).toBe(pageNumber - 1);
    expect(pairedPositions).toEqual([{ track: track === "1" ? "2" : "1", page: pageNumber - 1 }]);
    await expect(rails.getByText("QAPAIR", { exact: true })).toHaveCount(1);
    await expect(rails.locator('[data-dossier-field-id="cv.section.hobbys.heading"]')).toHaveCount(
      1,
    );
    expect(
      await rails.evaluateAll((nodes) =>
        nodes.every((rail) => rail.scrollHeight <= rail.clientHeight + 1),
      ),
    ).toBe(true);
    const distribution = () =>
      rails.evaluateAll((nodes) =>
        nodes.map((rail) => rail.textContent?.match(/QAHOBBY\d{3}/g) ?? []),
      );
    const before = await distribution();
    expect(before.flat()).toEqual(hobbyMarkers);
    if (side === "right") {
      const fields = await longSection.locator("[data-cv-flow-text]").allTextContents();
      expect(fields.join("")).toBe(project.cv.data.hobbys[0]);
    }
    await page.reload({ waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    await expect.poll(distribution).toEqual(before);
    expect(await sectionPosition("hobbys")).toEqual(positions);
    const layouts = await page.evaluate(
      () => JSON.parse(localStorage.getItem("lebenslauf:v1")!).data.sectionLayouts,
    );
    expect(layouts).toEqual(project.cv.data.sectionLayouts);

    if (side === "right") {
      await page.goto("http://127.0.0.1:4173/");
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    } else {
      await openDownload(page);
    }
    const exportButton =
      side === "left"
        ? normal(page)
        : page
            .getByRole("dialog", { name: "Dossier herunterladen" })
            .getByRole("button", { name: /^(PDF herunterladen|Dossier herunterladen)$/ });
    const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
    const filename = info.outputPath(`sidebar-${side}-half-continuation.pdf`);
    await download.saveAs(filename);
    const pdfPages = (
      await pdfSidebarMarkers(filename, /Q\s*A\s*(?:H\s*O\s*B\s*B\s*Y(?:\s*\d){3}|P\s*A\s*I\s*R)/g)
    ).map((tokens) => tokens.map((token) => token.replace(/\s+/g, "")));
    const intro = side === "right" ? 2 : 0;
    expect(pdfPages).toHaveLength(intro + before.length);
    expect(
      pdfPages.slice(intro).map((tokens) => tokens.filter((token) => token.startsWith("QAHOBBY"))),
    ).toEqual(before);
    expect(pdfPages.flat().filter((token) => token === "QAPAIR")).toHaveLength(1);
    expect(pdfPages[intro + pageNumber - 1]).toContain("QAPAIR");
  });

  test(`mixed-width ${side} sidebar flows full-width entries and keeps paired rubrics together`, async ({
    page,
  }, info) => {
    const project = await openLongSidebar(page, side, pageNumber, "mixed");
    const preview = page.locator(documentRoots("cv").web);
    const rails = preview.locator(`[data-cv-page] [data-cv-sidebar-side="${side}"]`);
    const distribution = () =>
      rails.evaluateAll((nodes) =>
        nodes.map((node) => node.textContent?.match(/QAHOBBY\d{3}/g) ?? []),
      );
    await expect
      .poll(async () => (await distribution()).filter((items) => items.length).length)
      .toBeGreaterThan(1);
    const before = await distribution();
    expect(before.flat()).toEqual(hobbyMarkers);
    expect(before.findIndex((items) => items.length)).toBe(pageNumber - 1);

    const pair = rails.locator(
      '[data-cv-fit-section="sprachen"], [data-cv-fit-section="staerken"]',
    );
    await expect(pair).toHaveCount(2);
    const [language, strength] = await pair.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, left, width } = node.getBoundingClientRect();
        return {
          page: Number(node.closest("[data-cv-page]")?.getAttribute("data-cv-page")),
          top,
          left,
          width,
        };
      }),
    );
    expect(language.page).toBeGreaterThan(pageNumber - 1);
    expect(strength.page).toBe(language.page);
    expect(strength.top).toBeCloseTo(language.top, 1);
    const [first, second] = side === "left" ? [language, strength] : [strength, language];
    expect(second.left).toBeGreaterThanOrEqual(first.left + first.width - 1);
    expect(
      await rails.evaluateAll((nodes) =>
        nodes.every((node) => node.scrollHeight <= node.clientHeight + 1),
      ),
    ).toBe(true);
    await page.reload({ waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    await expect.poll(distribution).toEqual(before);
    const layouts = await page.evaluate(
      () => JSON.parse(localStorage.getItem("lebenslauf:v1")!).data.sectionLayouts,
    );
    expect(layouts).toEqual(project.cv.data.sectionLayouts);

    if (side === "right") {
      await page.goto("http://127.0.0.1:4173/");
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    } else {
      await openDownload(page);
    }
    const exportButton =
      side === "left"
        ? normal(page)
        : page
            .getByRole("dialog", { name: "Dossier herunterladen" })
            .getByRole("button", { name: /^(PDF herunterladen|Dossier herunterladen)$/ });
    const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
    const filename = info.outputPath(`sidebar-${side}-mixed.pdf`);
    await download.saveAs(filename);
    const pdfPages = await pdfSidebarMarkers(filename, /QAHOBBY\d{3}|QALANG|QAPOWER/g);
    const coverAndLetter = side === "right" ? 2 : 0;
    expect(pdfPages).toHaveLength(coverAndLetter + before.length);
    expect(pdfPages.slice(0, coverAndLetter).flat()).toEqual([]);
    const fromPdf = pdfPages.slice(coverAndLetter);
    expect(fromPdf.map((tokens) => tokens.filter((token) => token.startsWith("QAHOBBY")))).toEqual(
      before,
    );
    for (const marker of ["QALANG", "QAPOWER"]) {
      expect(fromPdf.flat().filter((item) => item === marker)).toHaveLength(1);
      expect(fromPdf[language.page]).toContain(marker);
    }
  });
}

for (const side of ["left", "right"] as const) {
  test(`an oversized ${side} sidebar description flows without duplicating its entry label`, async ({
    page,
  }, info) => {
    const key = side === "left" ? "erfahrung" : "schule";
    const markers = Array.from(
      { length: 124 },
      (_, index) => `QADESC${String(index + 1).padStart(3, "0")}`,
    );
    const description = markers
      .map((marker) => `${marker} Arbeit dokumentiert und Ergebnisse gemeinsam geprüft.`)
      .join(" ");
    await importNativeDossier(page, (input) => {
      input.cv.portableState.mirrored = side === "right";
      input.cv.portableState.infoPosition = side === "right" ? "mirrored" : "standard";
      input.cv.portableState.placements[key] = "side";
      input.cv.data.sectionLayouts = {
        ...input.cv.data.sectionLayouts,
        [key]: {
          page: side === "left" ? 1 : 2,
          width: "full",
          positioning: "flow",
          packing: "rows",
        },
      };
      input.cv.data[key] = [
        {
          ...input.cv.data[key][0],
          id: "qa-oversized",
          zeit: "QALONGDATE",
          titel: "QALONGTITLE",
          ort: "QALONGPLACE",
          beschreibung: description,
        },
      ];
    });
    await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    const preview = page.locator(documentRoots("cv").web);
    const rails = preview.locator(`[data-cv-page] [data-cv-sidebar-side="${side}"]`);
    const field = `[data-dossier-field-id="cv.entry.${key}:qa-oversized.description"]`;
    const distribution = () =>
      rails.evaluateAll(
        (nodes, selector) => nodes.map((rail) => rail.querySelector(selector)?.textContent ?? ""),
        field,
      );
    await expect.poll(async () => (await distribution()).filter(Boolean).length).toBeGreaterThan(1);
    const fragments = await distribution();
    expect(fragments.join("")).toBe(description);
    expect(fragments.findIndex(Boolean)).toBe(side === "left" ? 0 : 1);
    await expect(rails.locator(`[data-dossier-field-id="cv.section.${key}.heading"]`)).toHaveCount(
      1,
    );
    for (const label of ["QALONGDATE", "QALONGTITLE", "QALONGPLACE"]) {
      await expect(rails.getByText(label, { exact: true })).toHaveCount(1);
      await expect(
        rails.nth(fragments.findIndex(Boolean)).getByText(label, { exact: true }),
      ).toBeVisible();
    }
    expect(
      await rails.evaluateAll((nodes) =>
        nodes.every((node) => node.scrollHeight <= node.clientHeight + 1),
      ),
    ).toBe(true);

    await page.reload({ waitUntil: "networkidle" });
    await waitForNativeEditorSaved(page);
    await expect.poll(distribution).toEqual(fragments);
    if (side === "right") {
      await page.goto("http://127.0.0.1:4173/");
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    } else {
      await openDownload(page);
    }
    const button =
      side === "left"
        ? normal(page)
        : page
            .getByRole("dialog", { name: "Dossier herunterladen" })
            .getByRole("button", { name: /^(PDF herunterladen|Dossier herunterladen)$/ });
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const filename = info.outputPath(`oversized-sidebar-${side}.pdf`);
    await download.saveAs(filename);
    const fromPdf = await pdfSidebarMarkers(filename, /QADESC\d{3}|QALONG(?:DATE|TITLE|PLACE)/g);
    const intro = side === "right" ? 2 : 0;
    expect(fromPdf).toHaveLength(intro + fragments.length);
    expect(fromPdf.flat().filter((marker) => marker.startsWith("QADESC"))).toEqual(markers);
    expect(
      fromPdf.slice(intro).map((tokens) => tokens.filter((token) => token.startsWith("QADESC"))),
    ).toEqual(fragments.map((fragment) => fragment.match(/QADESC\d{3}/g) ?? []));
    for (const label of ["QALONGDATE", "QALONGTITLE", "QALONGPLACE"])
      expect(fromPdf.flat().filter((part) => part === label)).toHaveLength(1);
    if (side === "left") {
      await openDownload(page);
      const word = page.getByRole("menuitem", { name: "DOCX", exact: true });
      await expect(word).toBeEnabled();
      const [docx] = await Promise.all([
        page.waitForEvent("download", { timeout: 30_000 }),
        word.click(),
      ]);
      const docxPath = info.outputPath("oversized-sidebar-left.docx");
      await docx.saveAs(docxPath);
      const document = readZipEntries(await readFile(docxPath)).find(
        (entry) => entry.name === "word/document.xml",
      );
      expect(new TextDecoder().decode(document?.bytes).match(/QADESC\d{3}/g)).toEqual(markers);
      const form = page.locator('[data-editor-section-title="Praktika & Schnuppertage"]');
      const toggle = form.getByRole("button", { name: /Praktika & Schnuppertage/ });
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      await form.locator(`input${field}`).fill("Kurze Ergänzung");
      await expect(rails).toHaveCount(1);
      await expect.poll(distribution).toEqual(["Kurze Ergänzung"]);
    }
  });
}

test("oversized sidebar list entries retain their text and a single visible bullet", async ({
  page,
}, info) => {
  const lines = (prefix: string) =>
    Array.from(
      { length: 74 },
      (_, index) =>
        `${prefix}${String(index + 1).padStart(3, "0")} Gemeinsame Aufgaben geplant und schrittweise umgesetzt.`,
    ).join(" ");
  const strengths = lines("QASTR");
  const hobbies = lines("QAINT");
  await importNativeDossier(page, (input) => {
    input.cv.data.staerken = [strengths];
    input.cv.data.hobbys = [hobbies];
  });
  await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
  await waitForNativeEditorSaved(page);
  const preview = page.locator(documentRoots("cv").web);
  const rails = preview.locator('[data-cv-page] [data-cv-sidebar-side="left"]');
  for (const [key, original] of [
    ["staerken", strengths],
    ["hobbys", hobbies],
  ] as const) {
    const fields = rails.locator(`[data-dossier-field-id^="cv.entry.${key}:"]`);
    await expect.poll(() => fields.count()).toBeGreaterThan(1);
    expect((await fields.allTextContents()).join("")).toBe(original);
  }
  const strengthText = await rails
    .locator('[data-dossier-field-id^="cv.entry.staerken:"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
  expect(strengthText.every((left) => Math.abs(left - strengthText[0]) < 0.2)).toBe(true);
  await expect(
    rails.locator('[data-cv-fit-section="staerken"] [data-cv-list-marker]:visible'),
  ).toHaveCount(1);
  const pageCount = await rails.count();
  await page.goto("http://127.0.0.1:4173/");
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const pdfButton = page
    .getByRole("dialog", { name: "Dossier herunterladen" })
    .getByRole("button", { name: /^(PDF herunterladen|Dossier herunterladen)$/ });
  await expect(pdfButton).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), pdfButton.click()]);
  const path = info.outputPath("oversized-sidebar-list.pdf");
  await download.saveAs(path);
  const output = await pdfSidebarMarkers(path, /QA(?:STR|INT)\d{3}/g);
  expect(output).toHaveLength(2 + pageCount);
  for (const [prefix, source] of [
    ["QASTR", strengths],
    ["QAINT", hobbies],
  ])
    expect(output.flat().filter((token) => token.startsWith(prefix))).toEqual(
      source.match(/QA(?:STR|INT)\d{3}/g),
    );
});

test("an unbroken sidebar token wraps without losing characters", async ({ page }, info) => {
  const unicode = "e\u0301a".repeat(1800);
  await importNativeDossier(page, (input) => {
    input.cv.design.sidebarPct = 0.22;
    input.cv.data.hobbys = [unicode];
  });
  await page.goto("http://127.0.0.1:4173/lebenslauf", { waitUntil: "networkidle" });
  await waitForNativeEditorSaved(page);
  const preview = page.locator(documentRoots("cv").web);
  const rails = preview.locator('[data-cv-page] [data-cv-sidebar-side="left"]');
  const field = '[data-dossier-field-id^="cv.entry.hobbys:"]';
  const fragments = () =>
    rails.evaluateAll(
      (nodes, selector) => nodes.map((rail) => rail.querySelector(selector)?.textContent ?? ""),
      field,
    );
  await expect.poll(async () => (await fragments()).filter(Boolean).length).toBeGreaterThan(1);
  const unicodeFragments = await fragments();
  expect(unicodeFragments.join("")).toBe(unicode);
  expect(unicodeFragments.some((part) => /^\p{Mark}/u.test(part))).toBe(false);
  expect(
    await rails.evaluateAll((nodes) =>
      nodes.every(
        (rail) =>
          rail.scrollWidth <= rail.clientWidth + 1 && rail.scrollHeight <= rail.clientHeight + 1,
      ),
    ),
  ).toBe(true);

  const section = page.locator('[data-editor-section-title="Hobbys & Interessen"]');
  const toggle = section.getByRole("button", { name: /Hobbys & Interessen/ });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const ascii = "Z".repeat(1800);
  await section.locator(`input${field}`).fill(ascii);
  await expect.poll(async () => (await fragments()).join("")).toBe(ascii);
  const before = await fragments();
  expect(before.filter(Boolean).length).toBeGreaterThan(1);
  await openDownload(page);
  const [download] = await Promise.all([page.waitForEvent("download"), normal(page).click()]);
  const path = info.outputPath("sidebar-unbroken-token.pdf");
  await download.saveAs(path);
  const pdfFragments = await pdfSidebarMarkers(path, /(?<![\p{L}\p{N}])Z+(?![\p{L}\p{N}])/gu);
  expect(pdfFragments.map((page) => page.join(""))).toEqual(before);
});

test("two-page letter exports the same split paragraph, header and final attachments as the editor", async ({
  page,
}, info) => {
  const fixture = paginationFixture("brief", { paragraphs: 9 });
  const letter = JSON.parse(fixture.storage["anschreiben:v1"]);
  const paragraph = fixture.segments.letter.join(" ");
  letter.data.text = paragraph;
  letter.data.empfaengerFirma = "QAEMPFAENGER001 Beispiel AG";
  letter.data.betreff = "QABETREFF001 Bewerbung um eine Lehrstelle";
  letter.design.chromeContent = { headerTextEnabled: true, headerText: "QAKOPF001 Lehrstelle" };
  fixture.storage["anschreiben:v1"] = JSON.stringify(letter);
  fixture.markers.letter.push("QAEMPFAENGER001", "QABETREFF001");
  // Page chrome interrupts the paragraph in extracted PDF text. Check the
  // authored body by itself, then compare the complete text per physical page.
  fixture.segments.letter = [];

  const chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  chrome.sync = false;
  chrome.letter = {
    ...chrome.letter,
    headerMode: "contact",
    headerDifferentFirstPage: true,
    headerContinuationMode: "compact",
    headerGapMm: 6,
    footerMode: "details",
    footerHeightMm: 18,
  };
  fixture.storage[DOSSIER_CHROME_STORAGE_KEY] = JSON.stringify(chrome);
  await loadFixture(page, fixture, "letter");
  const roots = documentRoots("letter");
  const webPages = page.locator(`${roots.web} ${roots.pages}`);
  await expect(webPages).toHaveCount(2);
  const bodies = await webPages.locator('[data-letter-pdf-richtext="body"]').allTextContents();
  expect(bodies).toHaveLength(2);
  expect(bodies.every((text) => text.trim().length > 0)).toBe(true);
  expect(normalizeContent(bodies.join(""))).toBe(normalizeContent(paragraph));
  for (const [index, headerMode] of ["contact", "compact"].entries()) {
    const sheet = webPages.nth(index);
    await expect(sheet.locator('[data-dossier-chrome="letter"]')).toHaveAttribute(
      "data-dossier-effective-header-mode",
      headerMode,
    );
    await expect(sheet.locator("[data-dossier-header-custom-text]")).toHaveText(
      "QAKOPF001 Lehrstelle",
    );
    await expect(sheet.locator("[data-letter-footer-attachments]")).toHaveCount(index);
    await sheet.screenshot({ path: info.outputPath(`two-page-letter-web-${index + 1}.png`) });
  }
  await expect.poll(() => status(page)).toBe("pass");
  const name = "two-page-letter-brief-chrome";
  const result = await auditDocument(page, fixture, "letter", name);
  expect(result.findings).toEqual([]);
  expect(result.pdf?.pages.map(({ text }) => normalizeContent(text))).toEqual(
    result.web.map(({ text }) => normalizeContent(text)),
  );
  expect(result.pdf?.pages.map(({ markers }) => markers.filter((m) => m === "QAKOPF001"))).toEqual([
    ["QAKOPF001"],
    ["QAKOPF001"],
  ]);
  expect(
    result.pdf?.pages.map(({ markers }) =>
      markers.filter((m) => /^(QAEMPFAENGER|QABETREFF|QAATTACHMENT|QACLOSING|QASIGNATURE)/.test(m)),
    ),
  ).toEqual([
    ["QAEMPFAENGER001", "QABETREFF001"],
    ["QACLOSING001", "QASIGNATURE001", "QAATTACHMENT001", "QAATTACHMENT002"],
  ]);
  await copyFile(join(evidenceDir, `${name}.pdf`), info.outputPath(`${name}.pdf`));
  await attach(info, result);
});

for (const [profile, headerMode, continuation] of [
  ["compact", "compact", undefined],
  ["contact", "contact", undefined],
  ["contact-to-compact", "contact", "compact"],
  ["contact-to-none", "contact", "none"],
] as const) {
  test(`two-page Modern letter preserves the ${profile} profile through PDF and DOCX downloads`, async ({
    page,
  }, info) => {
    const sentences = Array.from(
      { length: 38 },
      (_, index) =>
        `QABODY${String(index + 1).padStart(3, "0")} Ich plante die Arbeitsschritte, dokumentierte die Ergebnisse und besprach die nächsten Aufgaben im Team.`,
    );
    const input = await importNativeDossier(page, (project) => {
      Object.assign(project.letter.data, {
        empfaengerFirma: "QARECIPIENT001 Fachstelle für Informatik und digitale Lernangebote",
        betreff:
          "QASUBJECT001 Bewerbung um eine Lehrstelle als Informatikerin EFZ für Applikationsentwicklung und betriebliche Lernsysteme",
        text:
          headerMode === "compact"
            ? sentences.join(" ")
            : Array.from({ length: 7 }, (_, index) =>
                sentences.slice(index * 6, (index + 1) * 6).join(" "),
              ).join("\n\n"),
        gruss: "QACLOSING001 Freundliche Grüsse",
        unterschrift: "QASIGNATURE001 Lea Müller",
        beilagen: [
          "QAENCLOSURE001 Lebenslauf",
          "QAENCLOSURE002 Zeugnisse und Leistungsnachweise",
          "QAENCLOSURE003 Praktikumsbestätigung",
        ],
      });
      project.chrome.shared.headerMode = headerMode;
      if (continuation) {
        Object.assign(project.chrome.shared, {
          headerDifferentFirstPage: true,
          headerContinuationMode: continuation,
        });
      }
    });
    await page.goto("http://127.0.0.1:4173/anschreiben");
    await waitForNativeEditorSaved(page);
    await page.evaluate(() => document.fonts.ready);
    const roots = documentRoots("letter");
    const sheets = page.locator(`${roots.web} ${roots.pages}`);
    await expect(sheets).toHaveCount(2);
    const body = await sheets.locator('[data-letter-pdf-richtext="body"]').allTextContents();
    expect(body.every((part) => part.includes("QABODY"))).toBe(true);
    expect(normalizeContent(body.join(""))).toBe(normalizeContent(input.letter.data.text));
    for (const [index, sheet] of (await sheets.all()).entries()) {
      await expect(sheet.locator('[data-dossier-chrome="letter"]')).toHaveAttribute(
        "data-dossier-effective-header-mode",
        index === 0 ? headerMode : (continuation ?? headerMode),
      );
      await expect(sheet.locator('[data-dossier-footer="compact"]')).toHaveCount(1);
      await sheet.screenshot({
        path: info.outputPath(`modern-${headerMode}-web-${index + 1}.png`),
      });
    }
    const storage = await page.evaluate(() => ({
      "anschreiben:v1": localStorage.getItem("anschreiben:v1")!,
    }));
    const sequence = [
      "QARECIPIENT001",
      "QASUBJECT001",
      ...sentences.map((sentence) => sentence.split(" ")[0]),
      "QACLOSING001",
      "QASIGNATURE001",
      "QAENCLOSURE001",
      "QAENCLOSURE002",
      "QAENCLOSURE003",
    ];
    const fixture: PaginationFixture = {
      storage,
      markers: { letter: sequence, cv: [] },
      sequences: { letter: [sequence], cv: [] },
      segments: { letter: sentences, cv: [] },
    };
    await expect.poll(() => status(page)).toBe("pass");
    const name = `modern-${profile}-letter-word`;
    const result = await auditDocument(page, fixture, "letter", name);
    expect(result.findings).toEqual([]);
    expect(result.pdf?.pages.map(({ text }) => normalizeContent(text))).toEqual(
      result.web.map(({ text }) => normalizeContent(text)),
    );
    await copyFile(join(evidenceDir, `${name}.pdf`), info.outputPath(`${name}.pdf`));

    await openDownload(page);
    const docx = page.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    const downloading = page.waitForEvent("download");
    await docx.click();
    const path = info.outputPath(`${name}.docx`);
    await (await downloading).saveAs(path);
    const entry = readZipEntries(await readFile(path)).find(
      ({ name }) => name === "word/document.xml",
    );
    const xml = new TextDecoder().decode(entry?.bytes);
    const wordBody = Array.from(
      xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g),
      ([, value]) => value,
    ).join("");
    expect(wordBody.match(/QA[A-Z]+\d{3}/g)).toEqual(sequence);
    expect(normalizeContent(wordBody)).toContain(normalizeContent(input.letter.data.text));
    const tags = Array.from(xml.matchAll(/<w:tag w:val="([^"]+)"\/>/g), ([, id]) => id);
    expect(tags).toContain("letter.subject");
    expect(tags).toContain("letter.signature");
    expect(tags.filter((id) => id.startsWith("letter.body.paragraph:"))).toEqual(
      input.letter.data.text.split("\n").map((_, index) => `letter.body.paragraph:${index}`),
    );
    expect(xml.match(/<w:pgMar [^>]+\/>/)?.[0]).toContain('w:bottom="283"');
    expect(await page.evaluate(() => localStorage.getItem("anschreiben:v1"))).toBe(
      storage["anschreiben:v1"],
    );
    await attach(info, result);
  });
}

test("fabricated consent cannot call the actual PDF API", async ({ page }, info) => {
  await loadLetter(page);
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  const result = await page.locator(exportRoot).evaluate(async (root) => {
    const path = "/src/lib/dossier-pdf.ts";
    try {
      await (
        await import(path)
      ).downloadLetterPdf(root, "must-not-download.pdf", { title: "QA", author: "QA" }, {});
      return "UNSAFE SUCCESS";
    } catch (error) {
      return String(error);
    }
  });
  expect(result).toContain("abgelaufen");
  expect(downloads).toEqual([]);
  await attach(info, { result, downloads });
});

test("an identical replacement root needs its own consent even when signatures match", async ({
  page,
}, info) => {
  await loadLetter(page);
  const result = await page.locator(exportRoot).evaluate(async (root) => {
    const path = "/src/lib/pdf-preflight.ts";
    const api = await import(path);
    const before = api.inspectPdfPreflight(root, "letter");
    const consent = api.createPdfAdvisoryConsent(root, "letter");
    const clone = root.cloneNode(true) as HTMLElement;
    root.replaceWith(clone);
    const after = api.inspectPdfPreflight(clone, "letter");
    let error = "";
    try {
      api.beginPdfSafetyValidation(clone, "letter", consent)();
    } catch (failure) {
      error = String(failure);
    }
    api.beginPdfSafetyValidation(clone, "letter", api.createPdfAdvisoryConsent(clone, "letter"))();
    return { before, after, error };
  });
  expect(result.before.status).toBe("advisory");
  expect(result.after.status).toBe("advisory");
  expect(result.after.signature).toBe(result.before.signature);
  expect(result.error).toContain("abgelaufen");
  await attach(info, result);
});

test("a rejected cross-document attempt consumes the original letter consent", async ({
  page,
}, info) => {
  await loadLetter(page);
  const result = await page.locator(exportRoot).evaluate(async (root) => {
    const path = "/src/lib/pdf-preflight.ts";
    const api = await import(path);
    const consent = api.createPdfAdvisoryConsent(root, "letter");
    let crossKind = "",
      replay = "";
    try {
      api.beginPdfSafetyValidation(root, "dossier", consent)();
    } catch (error) {
      crossKind = String(error);
    }
    try {
      api.beginPdfSafetyValidation(root, "letter", consent)();
    } catch (error) {
      replay = String(error);
    }
    api.beginPdfSafetyValidation(root, "letter", api.createPdfAdvisoryConsent(root, "letter"))();
    return { crossKind, replay };
  });
  expect(result.crossKind).toContain("vollständig");
  expect(result.replay).toContain("abgelaufen");
  await attach(info, result);
});

for (const change of ["colour", "margin", "source-contract", "unknown-warning"] as const) {
  test(`consent expires after ${change}`, async ({ page }, info) => {
    await loadLetter(page);
    const result = await page.locator(exportRoot).evaluate(async (node, change) => {
      const root = node as HTMLElement;
      const path = "/src/lib/pdf-preflight.ts";
      const api = await import(path);
      const consent = api.createPdfAdvisoryConsent(root, "letter");
      const body = root.querySelector<HTMLElement>('[data-letter-pdf-richtext="body"]')!;
      if (change === "colour") body.style.color = "rgb(30, 40, 50)";
      else if (change === "margin") body.style.marginLeft = "1px";
      else if (change === "source-contract") root.dataset.letterContentHash = "changed-source";
      else root.dataset.letterPaginationWarning = "unrecognised-warning";
      const after = api.inspectPdfPreflight(root, "letter");
      let error = "UNSAFE SUCCESS";
      try {
        api.beginPdfSafetyValidation(root, "letter", consent)();
      } catch (failure) {
        error = String(failure);
      }
      return { after, error };
    }, change);
    expect(result.after.status).toBe(
      change === "colour" || change === "margin" ? "advisory" : "blocked",
    );
    if (change === "colour" || change === "margin") expect(result.error).toContain("abgelaufen");
    else
      expect(
        result.after.issues.some(
          (issue: { code: string }) =>
            issue.code === (change === "source-contract" ? "content-missing" : "pagination-unsafe"),
        ),
      ).toBe(true);
    expect(result.error).not.toBe("UNSAFE SUCCESS");
    await attach(info, result);
  });
}

test("a safe colour edit during actual raster generation invalidates consent before download", async ({
  page,
}, info) => {
  await loadLetter(page);
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  const result = await page.locator(exportRoot).evaluate(async (root) => {
    const policyPath = "/src/lib/pdf-preflight.ts",
      exportPath = "/src/lib/dossier-pdf.ts";
    const policy = await import(policyPath),
      api = await import(exportPath);
    const consent = policy.createPdfAdvisoryConsent(root, "letter");
    let applied = false;
    const observer = new MutationObserver(() => {
      if (applied || !document.querySelector("iframe.html2canvas-container")) return;
      applied = true;
      const style = document.createElement("style");
      style.textContent =
        '[data-letter-standalone-export] [data-letter-pdf-richtext="body"]{color:rgb(30,40,50)!important}';
      document.head.append(style);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    let error = "UNSAFE SUCCESS";
    try {
      await api.downloadLetterPdf(
        root,
        "must-not-download.pdf",
        { title: "QA", author: "QA" },
        consent,
      );
    } catch (failure) {
      error = String(failure);
    } finally {
      observer.disconnect();
    }
    return { applied, error, after: policy.inspectPdfPreflight(root, "letter") };
  });
  expect(result.applied).toBe(true);
  expect(result.after.status).toBe("advisory");
  expect(result.error).toContain("verändert");
  expect(downloads).toEqual([]);
  await attach(info, { ...result, downloads });
});

test("an open normal menu follows a physical fault and its repair before actual download", async ({
  page,
}, info) => {
  const fixture = await loadLetter(page, false);
  await openDownload(page);
  expect(await status(page)).toBe("pass");
  await expect(normal(page)).toBeEnabled();
  await expect(override(page)).toHaveCount(0);
  const fault = await page.addStyleTag({
    content: `${exportRoot} [data-letter-pdf-richtext="body"]{transform:translateY(1200px)!important}`,
  });
  expect(await status(page)).toBe("blocked");
  await expect(normal(page)).toBeDisabled();
  await expect(override(page)).toHaveCount(0);
  await fault.evaluate((style) => style.parentNode?.removeChild(style));
  expect(await status(page)).toBe("pass");
  await expect(normal(page)).toBeEnabled();
  const canonical = await collectDocument(page, exportRoot, "letter");
  const pending = page.waitForEvent("download", { timeout: 90_000 });
  await normal(page).click();
  const download = await pending,
    file = info.outputPath("clean-letter.pdf");
  await download.saveAs(file);
  expect(await download.failure()).toBeNull();
  await attach(info, {
    file,
    canonical,
    transitions: ["pass", "blocked", "pass"],
    expectedSegments: fixture.segments.letter,
  });
});

test("the explicit UI override downloads once without saving an override across reopen or reload", async ({
  page,
}, info) => {
  const fixture = await loadLetter(page);
  await openDownload(page);
  await expect(normal(page)).toBeDisabled();
  await expect(override(page)).toBeEnabled();
  const before = await page.evaluate(() => ({ ...localStorage }));
  const canonical = await collectDocument(page, exportRoot, "letter");
  const pending = page.waitForEvent("download", { timeout: 90_000 });
  await override(page).click();
  const download = await pending,
    file = info.outputPath("confirmed-letter.pdf");
  await download.saveAs(file);
  expect(await download.failure()).toBeNull();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
  await openDownload(page);
  await expect(normal(page)).toBeDisabled();
  await expect(override(page)).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(exportRoot)).toHaveAttribute("data-letter-pagination-ready", "true", {
    timeout: 30_000,
  });
  await openDownload(page);
  await expect(normal(page)).toBeDisabled();
  await expect(override(page)).toBeEnabled();
  await attach(info, {
    file,
    canonical,
    unchangedStorage: true,
    reopened: "advisory",
    reloaded: "advisory",
    expectedSegments: fixture.segments.letter,
  });
});

for (const fault of ["removed-block", "empty-line", "hidden-text", "missing-contract"] as const) {
  test(`combined cover source text blocks ${fault} and recovers after reload`, async ({
    page,
  }, info) => {
    await loadLetter(page, false);
    await page.goto("http://127.0.0.1:4173");
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const root = page.locator("[data-dossier-pdf-canvas]");
    const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    const downloadButton = dialog.getByRole("button", {
      name: /^(PDF herunterladen|Dossier herunterladen)$/,
    });
    const inspect = () =>
      root.evaluate(async (node) => {
        const path = "/src/lib/pdf-preflight.ts";
        const { inspectPdfPreflight } = await import(path);
        return inspectPdfPreflight(node as HTMLElement, "dossier");
      });
    await expect.poll(async () => (await inspect()).status).toBe("pass");
    await expect(downloadButton).toBeEnabled();
    const before = await page.evaluate(() => ({ ...localStorage }));
    const downloads: string[] = [];
    page.on("download", (download) => downloads.push(download.suggestedFilename()));
    await root
      .locator('[data-dossier-document="cover"] [data-block-id="name"]')
      .evaluate((node, fault) => {
        if (fault === "missing-contract")
          node
            .closest('[data-dossier-document="cover"]')!
            .removeAttribute("data-cover-text-contract");
        else if (fault === "removed-block") node.remove();
        else if (fault === "empty-line") node.textContent = "";
        else (node as HTMLElement).style.display = "none";
      }, fault);
    await expect.poll(async () => (await inspect()).status).toBe("blocked");
    const result = await inspect();
    expect(
      result.issues.some(
        (issue: { code: string }) =>
          issue.code ===
          (fault === "missing-contract" ? "cover-content-contract" : "cover-content-missing"),
      ),
    ).toBe(true);
    await expect(downloadButton).toBeDisabled();
    const failure = await root.evaluate(async (node) => {
      const path = "/src/lib/dossier-pdf.ts";
      const { downloadCombinedDossierPdf } = await import(path);
      try {
        await downloadCombinedDossierPdf(node as HTMLElement, "must-not-download.pdf", {
          title: "QA",
          author: "QA",
        });
        return "UNSAFE SUCCESS";
      } catch (error) {
        return String(error);
      }
    });
    expect(failure).toContain("Titelblatt");
    expect(downloads).toEqual([]);
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
    await page.reload();
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    await expect.poll(async () => (await inspect()).status).toBe("pass");
    await expect(downloadButton).toBeEnabled();
    await attach(info, { fault, result, failure, downloads, recovered: true });
  });
}

test("combined cover text missing only in raster clone cannot download", async ({ page }, info) => {
  await loadLetter(page, false);
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const root = page.locator("[data-dossier-pdf-canvas]");
  const inspect = () =>
    root.evaluate(async (node) => {
      const path = "/src/lib/pdf-preflight.ts";
      return (await import(path)).inspectPdfPreflight(node as HTMLElement, "dossier");
    });
  await expect.poll(async () => (await inspect()).status).toBe("pass");
  // The live viewport is 1800px; the production raster iframe is 794px wide.
  // This ordinary media query removes text only in that actual export clone.
  await page.addStyleTag({
    content:
      '@media (max-width:800px){[data-dossier-document="cover"] [data-block-id="name"]{display:none!important}}',
  });
  expect((await inspect()).status).toBe("pass");
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  const failure = await root.evaluate(async (node) => {
    const path = "/src/lib/dossier-pdf.ts";
    try {
      await (
        await import(path)
      ).downloadCombinedDossierPdf(node as HTMLElement, "must-not-download.pdf", {
        title: "QA",
        author: "QA",
      });
      return "UNSAFE SUCCESS";
    } catch (error) {
      return String(error);
    }
  });
  expect(failure).toContain("Titelblatt");
  expect(downloads).toEqual([]);
  expect((await inspect()).status).toBe("pass");
  await attach(info, { failure, downloads, liveStatus: "pass", cloneText: "missing" });
});

for (const fault of [
  "removed-entry",
  "hidden-text",
  "missing-contract",
  "missing-root",
  "missing-name",
] as const) {
  test(`combined CV source text blocks ${fault} and recovers after reload`, async ({
    page,
  }, info) => {
    await loadLetter(page, false);
    await page.goto("http://127.0.0.1:4173");
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const root = page.locator("[data-dossier-pdf-canvas]");
    const downloadButton = page
      .getByRole("dialog", { name: "Dossier herunterladen" })
      .getByRole("button", { name: /^(PDF herunterladen|Dossier herunterladen)$/ });
    const inspect = () =>
      root.evaluate(async (node) => {
        const path = "/src/lib/pdf-preflight.ts";
        return (await import(path)).inspectPdfPreflight(node as HTMLElement, "dossier");
      });
    await expect.poll(async () => (await inspect()).status).toBe("pass");
    const before = await page.evaluate(() => ({ ...localStorage }));
    const downloads: string[] = [];
    page.on("download", (download) => downloads.push(download.suggestedFilename()));
    await root
      .locator(
        fault === "missing-name"
          ? "[data-cv-page] [data-cv-name]"
          : '[data-cv-page] [data-dossier-field-id="cv.entry.erfahrung:qa-work-0.title"]',
      )
      .evaluate((node, fault) => {
        if (fault === "missing-name") node.remove();
        else if (fault === "removed-entry") node.closest("[data-cv-entry]")!.remove();
        else if (fault === "hidden-text") (node as HTMLElement).style.color = "transparent";
        else
          node
            .closest('[data-dossier-document="cv"]')!
            .removeAttribute(
              fault === "missing-root" ? "data-dossier-document" : "data-cv-text-contract",
            );
      }, fault);
    await expect.poll(async () => (await inspect()).status).toBe("blocked");
    const result = await inspect();
    expect(
      result.issues.some(
        (issue: { code: string }) =>
          issue.code ===
          (["missing-contract", "missing-root"].includes(fault)
            ? "cv-content-contract"
            : "cv-content-missing"),
      ),
    ).toBe(true);
    await expect(downloadButton).toBeDisabled();
    const failure = await root.evaluate(async (node) => {
      const path = "/src/lib/dossier-pdf.ts";
      try {
        await (
          await import(path)
        ).downloadCombinedDossierPdf(node as HTMLElement, "must-not-download.pdf", {
          title: "QA",
          author: "QA",
        });
        return "UNSAFE SUCCESS";
      } catch (error) {
        return String(error);
      }
    });
    expect(failure).toContain("Lebenslauf");
    expect(downloads).toEqual([]);
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
    await page.reload();
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    await expect.poll(async () => (await inspect()).status).toBe("pass");
    await expect(downloadButton).toBeEnabled();
    await attach(info, { fault, result, failure, downloads, recovered: true });
  });
}

test("CV split descriptions and sidebar values are checked on physical pages, never their measurement copies", async ({
  page,
}, info) => {
  const fixture = paginationFixture("brief", {
    layout: "modern",
    descriptionRepeats: 30,
    paragraphs: 2,
  });
  const cv = JSON.parse(fixture.storage["lebenslauf:v1"]);
  cv.data.customSections.push({
    id: "family",
    title: "Familie",
    preset: "familie",
    entries: [
      {
        id: "parent",
        zeit: "legacy date omitted",
        titel: "Vater",
        ort: "Markus Beispiel",
        beschreibung: "Lehrer",
      },
    ],
  });
  fixture.storage["lebenslauf:v1"] = JSON.stringify(cv);
  await loadFixture(page, fixture, "letter");
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const root = page.locator("[data-dossier-pdf-canvas]");
  const inspect = () =>
    root.evaluate(async (node) => {
      const path = "/src/lib/pdf-preflight.ts";
      return (await import(path)).inspectPdfPreflight(node as HTMLElement, "dossier");
    });
  await expect.poll(async () => (await inspect()).status, { timeout: 30_000 }).toBe("pass");
  const result = await root.evaluate(async (node) => {
    const path = "/src/lib/pdf-preflight.ts";
    const { inspectPdfPreflight } = await import(path);
    const selector = '[data-dossier-field-id="cv.entry.erfahrung:qa-work-0.description"]';
    const fragments = Array.from(node.querySelectorAll<HTMLElement>(`[data-cv-page] ${selector}`));
    const measure = node.querySelector<HTMLElement>(`[data-cv-measure-page] ${selector}`)!;
    const last = fragments.at(-1)!;
    const oldText = last.textContent;
    last.textContent = "";
    const missingFragment = inspectPdfPreflight(node as HTMLElement, "dossier");
    last.textContent = oldText;
    const repaired = inspectPdfPreflight(node as HTMLElement, "dossier");
    const sidebar = node.querySelector<HTMLElement>(
      '[data-cv-page] [data-cv-sidebar] [data-dossier-field-id^="cv.entry.sprachen:"]',
    )!;
    const sidebarId = sidebar.dataset.dossierFieldId!;
    sidebar.style.visibility = "hidden";
    const hiddenSidebar = inspectPdfPreflight(node as HTMLElement, "dossier");
    sidebar.style.removeProperty("visibility");
    return {
      fragmentCount: fragments.length,
      measurementRetained: Boolean(measure?.textContent),
      missingFragment,
      repaired,
      sidebarId,
      hiddenSidebar,
      recovered: inspectPdfPreflight(node as HTMLElement, "dossier"),
    };
  });
  expect(result.fragmentCount).toBeGreaterThan(1);
  expect(result.measurementRetained).toBe(true);
  expect(
    result.missingFragment.issues.some(
      (issue: { code: string }) => issue.code === "cv-content-missing",
    ),
  ).toBe(true);
  expect(result.repaired.status).toBe("pass");
  expect(
    result.hiddenSidebar.issues.some(
      (issue: { code: string; element: string }) =>
        issue.code === "cv-content-missing" && issue.element.includes(result.sidebarId),
    ),
  ).toBe(true);
  expect(result.recovered.status).toBe("pass");
  await attach(info, result);
});

test("combined CV text missing only in raster clone cannot download", async ({ page }, info) => {
  await loadLetter(page, false);
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const root = page.locator("[data-dossier-pdf-canvas]");
  const inspect = () =>
    root.evaluate(async (node) => {
      const path = "/src/lib/pdf-preflight.ts";
      return (await import(path)).inspectPdfPreflight(node as HTMLElement, "dossier");
    });
  await expect.poll(async () => (await inspect()).status).toBe("pass");
  await page.addStyleTag({
    content:
      '@media (max-width:800px){[data-cv-page] [data-dossier-field-id="cv.entry.erfahrung:qa-work-0.title"]{display:none!important}}',
  });
  expect((await inspect()).status).toBe("pass");
  const before = await page.evaluate(() => ({ ...localStorage }));
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  const failure = await root.evaluate(async (node) => {
    const path = "/src/lib/dossier-pdf.ts";
    try {
      await (
        await import(path)
      ).downloadCombinedDossierPdf(node as HTMLElement, "must-not-download.pdf", {
        title: "QA",
        author: "QA",
      });
      return "UNSAFE SUCCESS";
    } catch (error) {
      return String(error);
    }
  });
  expect(failure).toContain("Lebenslauf");
  expect(downloads).toEqual([]);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
  expect((await inspect()).status).toBe("pass");
  await attach(info, { failure, downloads, liveStatus: "pass", cloneText: "missing" });
});

async function openAssetDossier(page: Page) {
  const fixture = paginationFixture("brief", { paragraphs: 2 });
  const photo =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect width="80" height="100" fill="#84655a"/></svg>',
    );
  const letter = JSON.parse(fixture.storage["anschreiben:v1"]);
  letter.data.images = [
    {
      id: "qa-letter-image",
      src: photo.replace("84655a", "2878bd"),
      side: "right",
      topMm: 0,
      widthMm: 18,
      gapMm: 4,
    },
  ];
  fixture.storage["anschreiben:v1"] = JSON.stringify(letter);
  const cover = JSON.parse(fixture.storage["titelblatt:v3"]);
  cover.data.foto = photo;
  cover.customs = [
    { id: "custom-qa-cover-image", kind: "image", label: "Testbild", text: "", src: photo },
    {
      id: "qa-legacy-shape",
      shape: "path",
      path: "M0 0 L95 10 L65 95 Z",
      label: "Testform",
      text: "",
    },
  ];
  cover.layout = {
    brief: {
      "custom-qa-cover-image": { x: 162, y: 150, w: 21, ratio: 1 },
      "qa-legacy-shape": { x: 162, y: 185, w: 20, ratio: 1, fill: "#d55187", opacity: 1 },
    },
  };
  fixture.storage["titelblatt:v3"] = JSON.stringify(cover);
  const cv = JSON.parse(fixture.storage["lebenslauf:v1"]);
  cv.data.person.foto = photo;
  cv.design.useElements = true;
  cv.elements = [
    {
      id: "custom-qa-cv-shape",
      kind: "shape",
      shape: "rect",
      label: "Testform",
      text: "",
      page: 2,
    },
    { id: "custom-qa-cv-text", kind: "text", label: "Testtext", text: "Freier CV-Text", page: 2 },
    {
      id: "custom-qa-cv-image",
      kind: "image",
      label: "Testbild",
      text: "",
      page: 2,
      src: photo.replace("84655a", "27a08c"),
    },
    {
      id: "custom-qa-hidden",
      kind: "shape",
      shape: "rect",
      label: "Ausgeblendete Form",
      text: "",
      page: 2,
    },
  ];
  cv.elementStyles = {
    "custom-qa-cv-shape": { x: 35, y: 95, w: 20, ratio: 0.5, fill: "#8062a3", opacity: 1 },
    "custom-qa-cv-text": { x: 35, y: 145, w: 54 },
    "custom-qa-cv-image": { x: 35, y: 185, w: 24, ratio: 1 },
    "custom-qa-hidden": { hidden: true },
  };
  fixture.storage["lebenslauf:v1"] = JSON.stringify(cv);
  return openCombinedDossier(page, fixture);
}

async function openCombinedDossier(
  page: Page,
  fixture: PaginationFixture,
  expectedStatus: "pass" | "advisory" = "pass",
) {
  await loadFixture(page, fixture, "letter");
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const root = page.locator("[data-dossier-pdf-canvas]");
  const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
  const button = dialog.getByRole("button", {
    name: /^(PDF herunterladen|Dossier herunterladen)$/,
  });
  const confirm = dialog.getByRole("button", { name: "PDF trotzdem herunterladen", exact: true });
  const inspect = () =>
    root.evaluate(async (node) => {
      const path = "/src/lib/pdf-preflight.ts";
      return (await import(path)).inspectPdfPreflight(node as HTMLElement, "dossier");
    });
  const download = () =>
    root.evaluate(async (node) => {
      const path = "/src/lib/dossier-pdf.ts";
      try {
        await (
          await import(path)
        ).downloadCombinedDossierPdf(node as HTMLElement, "qa-dossier-assets.pdf", {
          title: "QA",
          author: "QA",
        });
        return "downloaded";
      } catch (error) {
        return String(error);
      }
    });
  const waitForStatus = (status: "pass" | "advisory") =>
    expect
      .poll(
        async () => {
          const result = await inspect();
          return result.status === status ? result.status : JSON.stringify(result.issues);
        },
        { timeout: 20_000 },
      )
      .toBe(status);
  await waitForStatus(expectedStatus);
  if (expectedStatus === "pass") await expect(button).toBeEnabled();
  return { root, button, confirm, inspect, download, waitForPass: () => waitForStatus("pass") };
}

test("combined PDF requires explicit confirmation for the complete one-page letter fallback", async ({
  page,
}, info) => {
  const fixture = await loadLetter(page);
  const { root, button, confirm, inspect, download } = await openCombinedDossier(
    page,
    fixture,
    "advisory",
  );
  await expect(button).toBeDisabled();
  await expect(confirm).toBeEnabled();
  await expect(confirm).toHaveAccessibleDescription(/Umbruchmessung war uneindeutig/);
  const { issues } = await inspect();
  expect(issues).toMatchObject([{ code: "measurement-advisory", overridePermitted: true }]);
  await expect(root.locator("[data-letter-document-pages] [data-letter-page]")).toHaveCount(1);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  expect(await download()).toContain("Umbruchmessung war uneindeutig");
  expect(downloads).toEqual([]);
  const pending = Promise.race([
    page.waitForEvent("download", { timeout: 90_000 }),
    page
      .getByRole("status")
      .filter({ hasText: /^(?!Gesamtdossier wurde als PDF erstellt)/ })
      .textContent({ timeout: 90_000 })
      .then((message) => {
        throw new Error(`Dossier download failed: ${message}`);
      }),
  ]);
  await confirm.click();
  const file = await pending;
  await file.saveAs(info.outputPath("confirmed-combined-dossier.pdf"));
  expect(await file.failure()).toBeNull();
  expect(downloads).toHaveLength(1);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage);
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    await expect(button).toBeDisabled();
    await expect(confirm).toBeEnabled();
    await page.getByRole("button", { name: "Zurück zum Bearbeiten" }).click();
  }
  await attach(info, {
    issues,
    downloads,
    unchangedStorage: true,
    expectedLetter: fixture.segments.letter,
  });
});

test("combined confirmation expires and cannot bypass faults alongside a measurement warning", async ({
  page,
}, info) => {
  const fixture = await loadLetter(page);
  const { root, button, confirm, inspect } = await openCombinedDossier(page, fixture, "advisory");
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  const faults = [
    {
      selector: "[data-letter-document-root]",
      attribute: "data-letter-pagination-ready",
      value: "false",
      code: "pagination-pending",
    },
    {
      selector: "[data-letter-document-root]",
      attribute: "data-letter-content-hash",
      value: null,
      code: "letter-content-contract",
    },
    {
      selector: "[data-letter-document-root]",
      attribute: "data-letter-required-images",
      value: "{",
      code: "letter-image-contract",
    },
    {
      selector: "[data-letter-document-root]",
      attribute: "data-letter-pagination-warning",
      value: "unknown",
      code: "pagination-unsafe",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="name"]',
      attribute: "hidden",
      value: "",
      code: "cover-content-missing",
    },
    {
      selector: "[data-letter-page]",
      attribute: "data-letter-final-page",
      value: "false",
      code: "page-structure",
    },
    {
      selector: '[data-letter-page] [data-letter-pdf-richtext="body"]',
      attribute: "style",
      value: "transform: translateY(300mm)",
      code: "physical-overflow",
    },
  ];
  const evidence = [];
  for (const fault of faults) {
    await expect(confirm).toBeEnabled();
    const original = await root.locator(fault.selector).evaluate((node, { attribute, value }) => {
      const old = node.getAttribute(attribute);
      if (value === null) node.removeAttribute(attribute);
      else node.setAttribute(attribute, value);
      return old;
    }, fault);
    await expect(confirm).toHaveCount(0);
    await expect(button).toBeDisabled();
    const { status, issues } = await inspect();
    expect(status).toBe(fault.code === "pagination-pending" ? "pending" : "blocked");
    expect(issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: fault.code })]));
    await root.locator(fault.selector).evaluate(
      (node, { attribute, original }) => {
        if (original === null) node.removeAttribute(attribute);
        else node.setAttribute(attribute, original);
      },
      { attribute: fault.attribute, original },
    );
    evidence.push({ code: fault.code, status });
  }
  await expect(confirm).toBeEnabled();
  const result = await root.evaluate(async (node) => {
    const policyPath = "/src/lib/pdf-preflight.ts";
    const exporterPath = "/src/lib/dossier-pdf.ts";
    const { createPdfAdvisoryConsent } = await import(policyPath);
    const { downloadCombinedDossierPdf } = await import(exporterPath);
    const root = node as HTMLElement;
    const consent = createPdfAdvisoryConsent(root, "dossier");
    const body = root.querySelector<HTMLElement>(
      '[data-letter-page] [data-letter-pdf-richtext="body"]',
    )!;
    const request = async () => {
      try {
        await downloadCombinedDossierPdf(
          root,
          "must-not-download.pdf",
          { title: "QA", author: "QA" },
          consent,
        );
        return "UNSAFE SUCCESS";
      } catch (error) {
        return String(error);
      }
    };
    body.style.color = "#182950";
    const changed = await request();
    body.style.removeProperty("color");
    const replay = await request();
    return { changed, replay };
  });
  expect(result.changed).toContain("abgelaufen");
  expect(result.replay).toContain("abgelaufen");
  expect(downloads).toEqual([]);
  await attach(info, { evidence, result, downloads });
});

test("combined confirmation rejects letter text lost only in the raster clone", async ({
  page,
}, info) => {
  const fixture = await loadLetter(page);
  const { root, confirm, inspect } = await openCombinedDossier(page, fixture, "advisory");
  await page.addStyleTag({
    content:
      '@media (max-width:800px){[data-letter-page] [data-letter-pdf-richtext="body"]{display:none!important}}',
  });
  expect((await inspect()).status).toBe("advisory");
  await expect(confirm).toBeEnabled();
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  const failure = await root.evaluate(async (node) => {
    const policyPath = "/src/lib/pdf-preflight.ts";
    const exporterPath = "/src/lib/dossier-pdf.ts";
    const { createPdfAdvisoryConsent } = await import(policyPath);
    const { downloadCombinedDossierPdf } = await import(exporterPath);
    const root = node as HTMLElement;
    try {
      await downloadCombinedDossierPdf(
        root,
        "must-not-download.pdf",
        { title: "QA", author: "QA" },
        createPdfAdvisoryConsent(root, "dossier"),
      );
      return "UNSAFE SUCCESS";
    } catch (error) {
      return String(error);
    }
  });
  expect(failure).toContain("Im PDF-Raster fehlen erforderliche Angaben des Motivationsschreibens");
  expect(downloads).toEqual([]);
  await attach(info, { failure, downloads, liveStatus: "advisory" });
});

test("combined PDF requires authored photos, images and free CV blocks on their assigned pages", async ({
  page,
}, info) => {
  const { root, button, inspect, download } = await openAssetDossier(page);
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  const storage = await page.evaluate(() => ({ ...localStorage }));
  const faults = [
    {
      selector: '[data-letter-page] [data-letter-flow-image="qa-letter-image"] img',
      kind: "letter",
      id: "qa-letter-image",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="foto"]',
      kind: "cover",
      id: "foto",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="custom-qa-cover-image"] img',
      kind: "cover",
      id: "custom-qa-cover-image",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="qa-legacy-shape"] path',
      kind: "cover",
      id: "qa-legacy-shape",
    },
    { selector: "[data-cv-page] [data-cv-photo]", kind: "cv", id: "portrait" },
    {
      selector: '[data-cv-page="1"] [data-block-id="custom-qa-cv-image"] img',
      kind: "cv",
      id: "custom-qa-cv-image",
    },
    {
      selector: '[data-cv-page="1"] [data-block-id="custom-qa-cv-shape"]',
      kind: "cv",
      id: "custom-qa-cv-shape",
    },
    {
      selector: '[data-cv-page="1"] [data-block-id="custom-qa-cv-text"] [data-block-text-line]',
      kind: "cv",
      id: "custom-qa-cv-text",
    },
  ];
  const evidence = [];
  for (const fault of faults) {
    const removed = await root.locator(fault.selector).evaluateHandle((node) => {
      const place = document.createComment("asset under test");
      node.replaceWith(place);
      return { node, place };
    });
    const result = await inspect();
    expect(result.status, fault.id).toBe("blocked");
    expect(
      result.issues.some(
        (issue: { code: string; documentKind: string; element?: string }) =>
          issue.code ===
            (fault.kind === "letter" ? "image-content-missing" : "visual-content-missing") &&
          issue.documentKind === fault.kind &&
          issue.element?.includes(fault.id),
      ),
    ).toBe(true);
    await expect(button).toBeDisabled();
    const failure = await download();
    expect(failure).toContain(
      fault.kind === "letter"
        ? "Motivationsschreiben"
        : fault.kind === "cv"
          ? "Lebenslauf"
          : "Titelblatt",
    );
    evidence.push({ fault, result, failure });
    await removed.evaluate(({ node, place }) => place.replaceWith(node));
    await removed.dispose();
    await expect.poll(async () => (await inspect()).status).toBe("pass");
    await expect(button).toBeEnabled();
  }
  const swapped = await root
    .locator('[data-block-id="custom-qa-cover-image"] img')
    .evaluateHandle(async (node) => {
      const image = node as HTMLImageElement;
      const source = image.getAttribute("src")!;
      image.src = source.replace("84655a", "33a0cc");
      await image.decode();
      return { image, source };
    });
  const wrongImage = await inspect();
  expect(
    wrongImage.issues.some(
      (issue: { code: string; element?: string }) =>
        issue.code === "visual-content-missing" && issue.element?.includes("custom-qa-cover-image"),
    ),
  ).toBe(true);
  await swapped.evaluate(async ({ image, source }) => {
    image.src = source;
    await image.decode();
  });
  await swapped.dispose();
  await expect.poll(async () => (await inspect()).status).toBe("pass");
  const moved = await root
    .locator('[data-cv-page="1"] [data-block-id="custom-qa-cv-shape"]')
    .evaluateHandle((node) => {
      const place = document.createComment("original element page");
      node.replaceWith(place);
      document.querySelector('[data-dossier-pdf-canvas] [data-cv-page="0"]')!.append(node);
      return { node, place };
    });
  const wrongPage = await inspect();
  expect(
    wrongPage.issues.some(
      (issue: { code: string; element?: string }) =>
        issue.code === "visual-content-missing" && issue.element?.includes("custom-qa-cv-shape"),
    ),
  ).toBe(true);
  await moved.evaluate(({ node, place }) => place.replaceWith(node));
  await moved.dispose();
  await expect.poll(async () => (await inspect()).status).toBe("pass");
  expect(downloads).toEqual([]);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage);
  await attach(info, { evidence, wrongPage, wrongImage, downloads, recovered: true });
});

test("combined raster clone preserves images and free shapes before a valid download", async ({
  page,
}, info) => {
  const { button, inspect, download } = await openAssetDossier(page);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  const faults = [
    {
      selector: '[data-letter-page] [data-letter-flow-image="qa-letter-image"] img',
      label: "Motivationsschreiben",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="custom-qa-cover-image"] img',
      label: "Titelblatt",
    },
    {
      selector: '[data-cv-page="1"] [data-block-id="custom-qa-cv-shape"] > :first-child',
      label: "Lebenslauf",
    },
    {
      selector: '[data-dossier-document="cover"] [data-block-id="custom-qa-cover-image"]',
      css: "left: 95% !important",
      label: "Titelblatt",
    },
    {
      selector: '[data-cv-page="1"] [data-block-id="custom-qa-cv-shape"]',
      css: "left: 95% !important",
      label: "Lebenslauf",
    },
  ];
  const evidence = [];
  for (const fault of faults) {
    const style = await page.addStyleTag({
      content: `@media(max-width:800px){${fault.selector}{${fault.css ?? "display:none!important"}}}`,
    });
    expect((await inspect()).status).toBe("pass");
    await expect(button).toBeEnabled();
    const failure = await download();
    expect(failure, fault.selector).toContain("PDF-Raster");
    expect(failure).toContain(fault.label);
    if (fault.css) expect(failure).toContain("ausserhalb der Seite");
    expect(downloads).toEqual([]);
    evidence.push({ ...fault, failure });
    await style.evaluate((node) => node.parentNode?.removeChild(node));
  }
  const pending = page.waitForEvent("download", { timeout: 90_000 });
  await button.click();
  const file = await pending;
  await file.saveAs(info.outputPath("complete-dossier-assets.pdf"));
  expect(await file.failure()).toBeNull();
  expect(downloads).toHaveLength(1);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage);
  await attach(info, { evidence, downloads, recovered: true });
});

async function openChromeDossier(page: Page) {
  const fixture = paginationFixture("brief", { paragraphs: 9 });
  const chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
  chrome.sync = false;
  chrome.cv = {
    ...chrome.cv,
    headerMode: "contact",
    headerDifferentFirstPage: true,
    headerGapMm: 6,
    footerMode: "compact",
    footerHeightMm: 8,
  };
  chrome.letter = {
    ...chrome.letter,
    headerMode: "contact",
    headerDifferentFirstPage: true,
    headerContinuationMode: "none",
    headerGapMm: 6,
    footerMode: "details",
    footerHeightMm: 18,
  };
  fixture.storage[DOSSIER_CHROME_STORAGE_KEY] = JSON.stringify(chrome);
  const cv = JSON.parse(fixture.storage["lebenslauf:v1"]);
  cv.data.sectionLayouts = { erfahrung: { page: 2, width: "full", positioning: "flow" } };
  cv.design.chromeContent = {
    headerTitleEnabled: true,
    headerTitle: "QA CV-Kopf",
    footerTitleEnabled: true,
    footerTitle: "QA CV-Fuss",
    footerTextEnabled: true,
    footerText: "QA CV-Fussangabe",
  };
  fixture.storage["lebenslauf:v1"] = JSON.stringify(cv);
  const letter = JSON.parse(fixture.storage["anschreiben:v1"]);
  letter.design.chromeContent = { headerTextEnabled: true, headerText: "QA Brief-Kopfangabe" };
  fixture.storage["anschreiben:v1"] = JSON.stringify(letter);
  return openCombinedDossier(page, fixture);
}

test("combined PDF requires the configured chrome text on each physical page", async ({
  page,
}, info) => {
  const { root, button, inspect, download, waitForPass } = await openChromeDossier(page);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  await expect(root.locator('[data-cv-page="1"] [data-dossier-continuation-contact]')).toHaveCount(
    1,
  );
  await expect(
    root.locator('[data-cv-page="1"] [data-dossier-contact-field="address"]'),
  ).toHaveCount(0);
  await expect(root.locator('[data-cv-page="1"] [data-dossier-header-title]')).toHaveCount(0);
  await expect(
    root.locator(
      '[data-letter-page][data-letter-final-page="true"] [data-dossier-integrated-contact]',
    ),
  ).toHaveCount(0);
  await expect(
    root.locator(
      '[data-letter-page][data-letter-final-page="false"] [data-letter-footer-attachments]',
    ),
  ).toHaveCount(0);
  const finalLetter = root.locator('[data-letter-page][data-letter-final-page="true"]');
  await expect(finalLetter.locator("[data-letter-footer-attachments]")).toHaveCount(1);
  const finalLetterIndex = Number(await finalLetter.getAttribute("data-letter-page-index"));
  expect(finalLetterIndex).toBeGreaterThan(0);
  const faults = [
    {
      selector:
        '[data-cv-page="1"] [data-dossier-continuation-contact] [data-dossier-contact-field="email"]',
      kind: "cv",
      pageIndex: 1,
      label: "Lebenslauf",
    },
    {
      selector: '[data-cv-page="0"] [data-dossier-field-id="cv.footer.text"]',
      kind: "cv",
      pageIndex: 0,
      label: "Lebenslauf",
    },
    {
      selector:
        '[data-letter-page][data-letter-final-page="true"] [data-letter-footer-attachments]',
      kind: "letter",
      pageIndex: finalLetterIndex,
      label: "Motivationsschreiben",
    },
    {
      selector: '[data-letter-page][data-letter-page-index="0"] [data-dossier-chrome="letter"]',
      kind: "letter",
      pageIndex: 0,
      label: "Motivationsschreiben",
    },
  ];
  const evidence = [];
  for (const fault of faults) {
    const removed = await root.locator(fault.selector).evaluateHandle((node) => {
      const place = document.createComment("chrome under test");
      node.replaceWith(place);
      return { node, place };
    });
    const result = await inspect();
    expect(result.status, fault.selector).toBe("blocked");
    expect(
      result.issues.some(
        (issue: { code: string; documentKind: string; pageIndex: number }) =>
          issue.code === "chrome-content-missing" &&
          issue.documentKind === fault.kind &&
          issue.pageIndex === fault.pageIndex,
      ),
    ).toBe(true);
    await expect(button).toBeDisabled();
    const failure = await download();
    expect(failure).toContain(fault.label);
    evidence.push({ fault, result, failure });
    await removed.evaluate(({ node, place }) => place.replaceWith(node));
    await removed.dispose();
    await waitForPass();
    await expect(button).toBeEnabled();
  }
  expect(downloads).toEqual([]);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage);
  await attach(info, { evidence, downloads, recovered: true });
});

test("combined raster clone preserves page chrome before a valid download", async ({
  page,
}, info) => {
  const { button, inspect, download } = await openChromeDossier(page);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  const faults = [
    {
      selector:
        '[data-letter-page][data-letter-final-page="true"] [data-letter-footer-attachments]',
      label: "Motivationsschreiben",
    },
    {
      selector:
        '[data-cv-page="1"] [data-dossier-continuation-contact] [data-dossier-contact-field="email"]',
      label: "Lebenslauf",
    },
  ];
  const evidence = [];
  for (const fault of faults) {
    const style = await page.addStyleTag({
      content: `@media(max-width:800px){${fault.selector}{opacity:0!important}}`,
    });
    expect((await inspect()).status).toBe("pass");
    await expect(button).toBeEnabled();
    const failure = await download();
    expect(failure).toContain("Im PDF-Raster fehlen Kopf- oder Fusszeilenangaben");
    expect(failure).toContain(fault.label);
    expect(downloads).toEqual([]);
    evidence.push({ ...fault, failure });
    await style.evaluate((node) => node.parentNode?.removeChild(node));
  }
  const pending = page.waitForEvent("download", { timeout: 90_000 });
  await button.click();
  const file = await pending;
  await file.saveAs(info.outputPath("complete-dossier-chrome.pdf"));
  expect(await file.failure()).toBeNull();
  expect(downloads).toHaveLength(1);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage);
  await attach(info, { evidence, downloads, recovered: true });
});
