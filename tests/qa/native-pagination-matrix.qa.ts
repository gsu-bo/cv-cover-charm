import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DEFAULT_DOSSIER_CHROME_STATE,
  DOSSIER_CHROME_STORAGE_KEY,
} from "../../src/lib/dossier-chrome";
import { BASE_URL } from "../e2e/support/dossier-gallery-shared";
import { captureNativeGalleryMatrix, galleryInputHash } from "./dossier-gallery-docx";
import { readDocxDocument, readPages, writer } from "./docx-writer";
import { auditDocument, loadFixture } from "./pagination-browser";
import { paginationFixture, type FixtureOptions } from "./pagination-fixtures";
import { normalizeContent } from "./pagination-assertions";

const configurations = [
  ["ledger", "cv", "one", { works: 1, schools: 1 }],
  ["ledger", "cv", "two", { works: 6, schools: 2 }],
  ["ledger", "cv", "many", { works: 18, schools: 3 }],
  ["studio3", "cv", "sidebar-left", { layout: "modern", works: 14, schools: 3 }],
  ["studio3", "cv", "sidebar-right", { layout: "modern", mirrored: true, works: 14, schools: 3 }],
  ["modern", "cv", "masonry", { layout: "classic", masonry: true, works: 12, schools: 3 }],
  ["studio2", "cv", "minimal", { layout: "minimal", works: 12, schools: 3 }],
  ["gallery", "cv", "timeline", { layout: "timeline", works: 12, schools: 3 }],
  ["ribbon", "cv", "editorial", { layout: "editorial", works: 12, schools: 3 }],
  ["ledger", "letter", "one", { paragraphs: 2 }],
  ["ledger", "letter", "two", { paragraphs: 8 }],
  ["ledger", "letter", "many", { paragraphs: 19 }],
] satisfies [string, "cv" | "letter", string, FixtureOptions][];

const content = (parts: string[]) =>
  parts.map((part) => normalizeContent(part.replaceAll("\uF0B7", "•")));
const markers = (parts: string[]) =>
  normalizeContent(parts.join(" ")).match(/QA[A-Z]+\d{3}/g) ?? [];
const tags = (xml: string) =>
  Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();

for (const [template, part, length, options] of configurations) {
  test(`native pagination ${template} ${part} ${length}`, async ({ page }, info) => {
    const dir = info.outputPath("writer");
    await mkdir(dir, { recursive: true });
    const fixture = paginationFixture(template, options);
    const storageKey = part === "cv" ? "lebenslauf:v1" : "anschreiben:v1";
    const saved = JSON.parse(fixture.storage[storageKey]);
    if (length.startsWith("sidebar-")) saved.design.sidebarPct = 0.3;
    if (length === "masonry") saved.design.font = "sans";
    if (length !== "masonry")
      saved.design.chromeContent = {
        headerTitleEnabled: true,
        headerTitle: "MATRIXKOPF TEST",
        footerTitleEnabled: true,
        footerTitle: "MATRIXFUSS TEST",
      };
    fixture.storage[storageKey] = JSON.stringify(saved);
    const chrome = structuredClone(DEFAULT_DOSSIER_CHROME_STATE);
    chrome.sync = false;
    chrome[part].headerMode = "compact";
    chrome[part].headerHeightMm = 18;
    chrome[part].footerMode = "compact";
    chrome[part].footerHeightMm = 12;
    fixture.storage[DOSSIER_CHROME_STORAGE_KEY] = JSON.stringify(chrome);

    await loadFixture(page, fixture, part);
    const inputHash = await galleryInputHash(page);
    const app = await auditDocument(
      page,
      fixture,
      part,
      `native-200-${template}-${part}-${length}`,
    );
    expect(app.findings).toEqual([]);
    expect(app.pdf?.pages.length).toBe(app.web.length);
    // The test deliberately preserves the same saved input across every renderer.
    let source: string;
    if (length === "masonry") {
      // Compare Modern/Masonry through its existing product entry point, not
      // the older standalone native candidate that does not own this layout.
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const entry = page.getByRole("menuitem", { name: "DOCX", exact: true });
      await expect(entry).toBeEnabled();
      const download = page.waitForEvent("download");
      await entry.click();
      source = join(dir, "modern-masonry-regular.docx");
      await (await download).saveAs(source);
    } else {
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      const records = await captureNativeGalleryMatrix(page, dir, length, template, [part]);
      expect(records).toHaveLength(1);
      expect(records[0].modelIssues).toEqual([]);
      source = join(dir, records[0].file);
    }
    expect(await galleryInputHash(page)).toBe(inputHash);
    const first = join(dir, "writer.pdf");
    const roundtrip = join(dir, "roundtrip.docx");
    const reopened = join(dir, "reopened.pdf");
    await writer(source, first, "pdf");
    await writer(source, roundtrip, "docx");
    await writer(roundtrip, reopened, "pdf");
    const pages = await readPages(first);
    const after = await readPages(reopened);
    expect(content(after)).toEqual(content(pages));
    expect(tags(await readDocxDocument(roundtrip))).toEqual(tags(await readDocxDocument(source)));
    expect(markers(after).sort()).toEqual([...fixture.markers[part]].sort());
    for (const sequence of fixture.sequences[part]) {
      const expected = new Set(sequence);
      expect(markers(after).filter((value) => expected.has(value))).toEqual(sequence);
    }
    const evidence = {
      template,
      part,
      length,
      web: app.web.length,
      pdf: app.pdf!.pages.length,
      writer: pages.length,
      reopened: after.length,
      inputHash,
      source: length === "masonry" ? "regular" : "native-candidate",
    };
    await writeFile(join(dir, "pagination.json"), JSON.stringify(evidence, null, 2));
    if (length === "one") {
      expect(app.web).toHaveLength(1);
      expect(after).toHaveLength(1);
    } else if (length === "two") {
      expect(app.web).toHaveLength(2);
      expect(after).toHaveLength(2);
    } else {
      expect(app.web.length).toBeGreaterThan(1);
      expect(after.length).toBeGreaterThan(1);
      if (length === "many") {
        expect(app.web.length).toBeGreaterThan(2);
        expect(after.length).toBeGreaterThan(2);
      }
    }
    for (const text of content(after)) {
      if (length !== "masonry") {
        expect(text).toContain("MATRIXKOPFTEST");
        expect(text).toContain("MATRIXFUSSTEST");
      }
      expect(text).toMatch(/QA[A-Z]+\d{3}/);
    }
  });
}
