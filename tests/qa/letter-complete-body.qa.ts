import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { importNativeDossier, waitForNativeEditorSaved } from "../e2e/support/native-docx-fixture";
import { readDocxDocument, readPages, writer } from "./docx-writer";

const base = "http://127.0.0.1:4173";
const key = "anschreiben:v1";
const editor = (page: Page) => page.getByRole("textbox", { name: "Brieftext", exact: true });
const stored = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const open = (page: Page) => page.goto(base + "/anschreiben", { waitUntil: "networkidle" });

async function paste(page: Page, plain: string, html?: string) {
  await editor(page).click();
  await page.keyboard.press("Control+a");
  await editor(page).evaluate(
    (target, values) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", values.plain);
      if (values.html) clipboardData.setData("text/html", values.html);
      target.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }),
      );
    },
    { plain, html },
  );
}

async function partDownload(page: Page, kind: "PDF" | "DOCX", path: string) {
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const menu = page.locator("[data-editor-download-menu]");
  const button = menu.getByRole("menuitem", { name: kind, exact: true });
  await expect(button).toBeEnabled({ timeout: 20_000 });
  const pending = page.waitForEvent("download", { timeout: 60_000 });
  await button.click();
  await (await pending).saveAs(path);
}

function expectOrderedText(haystack: string, markers: string[]) {
  let prev = -1;
  for (const marker of markers) {
    expect(haystack.split(marker)).toHaveLength(2);
    const i = haystack.indexOf(marker);
    expect(i).toBeGreaterThan(prev);
    prev = i;
  }
}

test("new letters start with one blank editor; pre-existing local drafts stay split", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByText("Brieftext (inkl. Anrede und Gruss)", { exact: true })).toBeVisible();
  await expect(editor(page)).toBeEmpty();
  await expect(page.getByLabel("Grussformel", { exact: true })).toHaveCount(0);
  await page.evaluate(
    (k) =>
      localStorage.setItem(
        k,
        JSON.stringify({
          data: { anrede: "LOCALGREETING", text: "LOCALBODY", gruss: "LOCALCLOSING" },
        }),
      ),
    key,
  );
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByLabel("Grussformel", { exact: true })).toHaveValue("LOCALCLOSING");
  await expect(editor(page)).toHaveText("LOCALBODY");
  expect((await stored(page)).data.bodyMode).toBeUndefined();
});

test("complete body preserves authored paragraph gaps without empty table or caret text", async ({
  page,
}) => {
  await open(page);
  const body = editor(page);
  const setMarkup = (cellContents: string) =>
    body.evaluate((element, value) => {
      element.innerHTML =
        "<div>Erste Zeile</div><div><br></div><div>Zweite Zeile</div>" +
        `<table><tr><td>${value}</td><td><br></td></tr></table><div><br></div>`;
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    }, cellContents);
  await setMarkup("<br>");
  await expect
    .poll(async () => (await stored(page))?.data?.text)
    .toBe("Erste Zeile\n\nZweite Zeile");
  await expect.poll(async () => (await stored(page))?.data?.richTextHtml).toContain("<table");
  await setMarkup("Zelleninhalt");
  await expect
    .poll(async () => (await stored(page))?.data?.text)
    .toBe("Erste Zeile\n\nZweite Zeile\nZelleninhalt");
});

test("import merges a legacy rich letter in the editor, preserves layout and is idempotent on JSON reimport", async ({
  page,
}) => {
  const old = await importNativeDossier(page, (project) => {
    Object.assign(project.letter.data, {
      anrede: "MIGRATIONOPEN",
      gruss: "MIGRATIONCLOSE",
      unterschrift: "MIGRATIONNAME",
      text: "Fliesstext aus der alten Datei",
      richTextHtml:
        "<div><strong>MIGRATIONBOLD</strong> Fliesstext</div><div><br></div><div><em>MIGRATIONITALIC</em></div>",
    });
  });
  await open(page);
  await expect(editor(page).locator("strong")).toHaveText("MIGRATIONBOLD");
  await expect(editor(page).locator("em")).toHaveText("MIGRATIONITALIC");
  expectOrderedText(await editor(page).innerText(), [
    "MIGRATIONOPEN",
    "MIGRATIONBOLD",
    "MIGRATIONITALIC",
    "MIGRATIONCLOSE",
    "MIGRATIONNAME",
  ]);
  expect((await stored(page)).data).toMatchObject({
    ...old.letter.data,
    bodyMode: "imported-unified-v1",
  });
  const current = await stored(page);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
  await dialog.getByRole("radio", { name: "Projektdatei (JSON)" }).click();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Projekt speichern", exact: true }).click();
  const file = await (await pending).path();
  const exported = JSON.parse(await readFile(file!, "utf8"));
  page.once("dialog", (d) => void d.accept());
  const reloaded = page.waitForEvent("domcontentloaded");
  await page.locator('input[type="file"][accept*="json"]').setInputFiles(file!);
  await reloaded;
  await open(page);
  expect(exported.letter.data).toEqual(current.data);
  expect((await stored(page)).data).toEqual(current.data);
  await expect(editor(page).locator("strong")).toHaveText("MIGRATIONBOLD");
});

test("legacy typography, spacing and anchored photo keep their previous mode", async ({ page }) => {
  const old = await importNativeDossier(page, (project) => {
    Object.assign(project.letter.data, {
      grussAbstandMm: 12,
      images: [
        {
          id: "legacy-image",
          side: "right",
          xMm: 120,
          topMm: 0,
          widthMm: 12,
          gapMm: 2,
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQImWNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==",
        },
      ],
    });
    Object.assign(project.letter.design, { salutationFontSizePt: 14 });
  });
  await open(page);
  await expect(page.getByText(/Dieser importierte Brief bleibt/)).toBeVisible();
  await expect(page.getByLabel("Abstand vor Gruss")).toHaveValue("12");
  expect((await stored(page)).data).toMatchObject({
    ...old.letter.data,
    bodyMode: "legacy-import-v1",
  });
});

for (const size of ["short", "long"] as const) {
  test(`one paste ${size}: real PDF, standalone DOCX and dossier DOCX`, async ({ page }, info) => {
    await importNativeDossier(page);
    await open(page);
    const markers = [
      "PASTEOPEN Guten Tag",
      "PASTEPROSE",
      "PASTEEND Freundliche Grüsse",
      "PASTENAME Lea Beispiel",
    ];
    const paragraphs =
      size === "short"
        ? ["Ich interessiere mich für die Ausbildung und arbeite gerne im Team."]
        : Array.from(
            { length: 8 },
            (_, i) =>
              `Abschnitt ${i + 1}: ` +
              "Bei diesem synthetischen Prüftext geht es um Planung, Dokumentation und Zusammenarbeit. ".repeat(
                5,
              ),
          );
    const whole = [
      markers[0],
      "",
      markers[1] + " " + paragraphs[0],
      ...paragraphs.slice(1).flatMap((p) => ["", p]),
      "",
      markers[2],
      markers[3],
    ].join("\n");
    await paste(
      page,
      whole,
      size === "short"
        ? '<html><body><p style="font-family:Calibri;font-size:33pt"><b>unwanted source HTML</b></p></body></html>'
        : undefined,
    );
    await expect
      .poll(async () => (await stored(page)).data)
      .toMatchObject({
        bodyMode: "unified-v1",
        anrede: "",
        gruss: "",
        unterschrift: "",
        text: whole,
        richTextHtml: "",
      });
    await expect(editor(page)).not.toContainText("unwanted source HTML");
    const dir = info.outputPath("files");
    await mkdir(dir, { recursive: true });
    const pdf = join(dir, "letter.pdf");
    await partDownload(page, "PDF", pdf);
    const pdfPages = await readPages(pdf);
    expect(pdfPages).toHaveLength(size === "short" ? 1 : 2);
    expectOrderedText(pdfPages.join(" "), markers);
    const letter = join(dir, "letter.docx");
    await waitForNativeEditorSaved(page);
    await partDownload(page, "DOCX", letter);

    await page.goto(base, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    await dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)", exact: true }).click();
    const downloadButton = dialog.getByRole("button", { name: "DOCX herunterladen", exact: true });
    await expect(downloadButton).toBeEnabled();
    const download = page.waitForEvent("download");
    await downloadButton.click();
    const full = join(dir, "dossier.docx");
    await (await download).saveAs(full);

    if (size === "long") {
      await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
      const pdfDialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
      await pdfDialog.getByRole("radio", { name: "Fertiges Dossier (PDF)", exact: true }).click();
      const pdfButton = pdfDialog.getByRole("button", { name: "PDF herunterladen", exact: true });
      await expect(pdfButton).toBeEnabled({ timeout: 20_000 });
      const downloading = page.waitForEvent("download", { timeout: 60_000 });
      await pdfButton.click();
      const fullPdf = join(dir, "dossier.pdf");
      await (await downloading).saveAs(fullPdf);
      const fullPages = await readPages(fullPdf);
      expect(fullPages).toHaveLength(4);
      expectOrderedText(fullPages.join(" "), markers);
    }
    for (const docx of [letter, full]) {
      const xml = await readDocxDocument(docx);
      expectOrderedText(xml, markers);
      expect(xml).not.toContain('w:tag w:val="letter.salutation"');
      expect(xml).not.toContain('w:tag w:val="letter.closing"');
      expect(xml).not.toContain('w:tag w:val="letter.signature"');
      if (process.env.CV_QA_LO_KIT) {
        const first = docx.replace(".docx", "-writer.pdf");
        const saved = docx.replace(".docx", "-saved.docx");
        const reopened = docx.replace(".docx", "-reopened.pdf");
        await writer(docx, first, "pdf");
        await writer(docx, saved, "docx");
        await writer(saved, reopened, "pdf");
        const pages = await readPages(first);
        const after = await readPages(reopened);
        expect(pages).toHaveLength(pdfPages.length + (docx === full ? 2 : 0));
        expect(after).toHaveLength(pages.length);
        expectOrderedText(after.join(" "), markers);
        const identifiers = (value: string) =>
          Array.from(value.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();
        expect(identifiers(await readDocxDocument(saved))).toEqual(identifiers(xml));
      }
    }
  });
}
