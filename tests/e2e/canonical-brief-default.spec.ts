import { expect, test, type Page } from "@playwright/test";

const BASE_URL = "http://127.0.0.1:4173";

async function openFresh(page: Page, path: string) {
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
  const download = page.getByRole("button", { name: "Download", exact: true });
  await expect(download).toHaveAttribute("data-editor-ready", "true", { timeout: 15_000 });
}

test.describe("Canonical Brief dossier fallback", () => {
  test("fresh title page resolves to Brief", async ({ page }) => {
    await openFresh(page, "/titelblatt");

    const cover = page.locator('[data-dossier-document="cover"]').first();
    await expect(cover).toHaveAttribute("data-cover-template", "brief");
  });

  test("fresh motivation letter is Brief with compact shared chrome", async ({ page }) => {
    await openFresh(page, "/anschreiben");

    const letter = page.getByLabel("Vorschau Motivationsschreiben");
    await expect(letter).toHaveAttribute("data-letter-template", "brief");
    await expect(letter).toHaveAttribute("data-letter-requested-header-mode", "compact");
    await expect(letter).toHaveAttribute("data-letter-requested-footer-mode", "compact");
    await expect(letter).toHaveAttribute("data-letter-header-mode", "compact");
    await expect(letter).toHaveAttribute("data-letter-footer-mode", "compact");

    const chrome = letter.locator('[data-dossier-chrome="letter"]');
    await expect(chrome).toHaveAttribute("data-dossier-header-mode", "compact");
    await expect(chrome).toHaveAttribute("data-dossier-footer-mode", "compact");
    await expect(letter.locator('[data-letter-section="sender"]')).toHaveCount(1);
    await expect(letter.locator("[data-letter-integrated-contact]")).toHaveCount(0);
    await expect(letter.locator("[data-dossier-compact-header]")).toHaveCount(1);
    await expect(letter.locator("[data-letter-footer]")).toHaveCount(1);
  });

  test("fresh CV is Brief + Standard/full-width with compact shared chrome", async ({ page }) => {
    await openFresh(page, "/lebenslauf");

    const cv = page.locator("main [data-dossier-document='cv']").first();
    await expect(cv).toHaveAttribute("data-cv-template", "brief");
    await expect(cv).toHaveAttribute("data-cv-layout", "classic");

    const firstPage = cv.locator('[data-cv-page="0"]');
    await expect(firstPage).toBeVisible();
    await expect(firstPage.locator('[data-dossier-chrome="cv"]')).toHaveAttribute(
      "data-dossier-header-mode",
      "compact",
    );
    await expect(firstPage.locator('[data-dossier-chrome="cv"]')).toHaveAttribute(
      "data-dossier-footer-mode",
      "compact",
    );
    await expect(firstPage.locator("[data-cv-sidebar]")).toHaveCount(0);
    await expect(firstPage.locator("[data-dossier-compact-header]")).toHaveCount(1);
    await expect(firstPage.locator("[data-dossier-footer]")).toHaveCount(1);
  });
});

test("Brief example documents download individually and together without changing Cabin", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFresh(page, "/titelblatt");
  for (const [route, label] of [
    ["/titelblatt", "Titelblatt"],
    ["/lebenslauf", "Lebenslauf"],
    ["/anschreiben", "Motivationsschreiben"],
  ] as const) {
    await page.goto(`${BASE_URL}${route}`);
    const download = page.getByRole("button", { name: "Download", exact: true });
    await expect(download).toHaveAttribute("data-editor-ready", "true");
    await page.getByRole("button", { name: "Menü", exact: true }).click();
    await page.getByRole("button", { name: "Beispieldaten übernehmen", exact: true }).click();
    await page.getByRole("button", { name: "Ja", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Automatisch gespeichert" }),
    ).toBeVisible();
    await download.click();
    const docx = page.getByRole("menuitem", { name: "DOCX", exact: true });
    await expect(docx).toBeEnabled();
    const saved = page.waitForEvent("download", { timeout: 20_000 });
    await docx.click();
    await checkBriefFile(
      await saved.catch(async (cause) => {
        const hint = await page
          .locator("[data-editor-download-menu] [role=alert]")
          .textContent({ timeout: 1000 })
          .catch(() => "");
        throw new Error(`${label}: ${hint || cause}`);
      }),
      label,
      1,
    );
  }
  await page.goto(BASE_URL);
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const word = page.getByRole("radio", { name: /Bearbeitbares Dossier \(DOCX\)/ });
  await expect(word).toBeEnabled();
  await word.click();
  const saved = page.waitForEvent("download", { timeout: 20_000 });
  await page.getByRole("button", { name: "DOCX herunterladen", exact: true }).click();
  await checkBriefFile(await saved, "Dossier", 3);

  // Exercise a genuine multiline continuation, without changing the saved font.
  await page.evaluate(() => {
    const key = "anschreiben:v1";
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.data.bodyMode = "unified-v1";
    saved.data.importedBody = undefined;
    saved.data.richTextHtml = "";
    saved.data.text =
      Array.from(
        { length: 11 },
        (_, i) =>
          `Absatz ${i + 1}. In meinem Praktikum konnte ich viele verschiedene Aufgaben übernehmen. Ich habe dabei gelernt, im Team zu arbeiten, Fragen zu stellen und meine Ergebnisse sorgfältig zu prüfen. Besonders spannend fand ich, wie aus einer ersten Idee Schritt für Schritt eine Lösung entsteht.`,
      ).join("\n\n") + "\n\nFreundliche Grüsse\nLea Müller";
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.goto(`${BASE_URL}/anschreiben`);
  const download = page.getByRole("button", { name: "Download", exact: true });
  await expect(download).toHaveAttribute("data-editor-ready", "true");
  await download.click();
  const longFile = page.waitForEvent("download", { timeout: 20_000 });
  await page.getByRole("menuitem", { name: "DOCX", exact: true }).click();
  await checkBriefFile(await longFile, "Motivationsschreiben-lang", 1);
});

async function checkBriefFile(
  download: import("@playwright/test").Download,
  label: string,
  parts: number,
) {
  const { readFile, mkdir } = await import("node:fs/promises");
  const { readZipEntries } = await import("../../src/lib/docx-next/zip");
  const file = await download.path();
  expect(file).not.toBeNull();
  const xml = new TextDecoder().decode(
    readZipEntries(await readFile(file!)).find((entry) => entry.name === "word/document.xml")
      ?.bytes,
  );
  expect(xml, label).toContain('w:ascii="Trebuchet MS"');
  expect((xml.match(/<w:sectPr>/g) ?? []).length, label).toBe(parts);
  const dir = process.env.BRIEF_TREBUCHET_ARTIFACTS;
  if (dir) {
    await mkdir(dir, { recursive: true });
    await download.saveAs(`${dir}/${label}.docx`);
  }
}
