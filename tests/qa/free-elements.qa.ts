import { createCanvas } from "@napi-rs/canvas";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { importNativeDossier } from "../e2e/support/native-docx-fixture";

const base = "http://127.0.0.1:4173";
const letterKey = "anschreiben:v1";
const visual = (page: Page) => page.locator("main [data-letter-document-pages]");
const toolbar = (page: Page) => page.locator("[data-letter-element-tools]");
const saved = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}").design?.freeElements,
    letterKey,
  );

async function pdf(page: Page, select: () => Promise<void>) {
  const download = page.waitForEvent("download", { timeout: 60_000 });
  await select();
  const content = new Uint8Array(await readFile((await (await download).path())!));
  return getDocument({ data: content, disableFontFace: true });
}

async function expectImageAt(
  document: Awaited<ReturnType<typeof getDocument>["promise"]>,
  pageNo: number,
  xMm = 155,
  yMm = 210,
) {
  const page = await document.getPage(pageNo);
  const viewport = page.getViewport({ scale: 1 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas: canvas as never, viewport }).promise;
  const pixel = canvas
    .getContext("2d")
    .getImageData(
      Math.round((xMm / 210) * viewport.width),
      Math.round((yMm / 297) * viewport.height),
      1,
      1,
    ).data;
  expect(pixel[1]).toBeGreaterThan(155);
  expect(pixel[0]).toBeLessThan(85);
  expect(pixel[2]).toBeLessThan(120);
}

async function add(page: Page, kind: RegExp) {
  await page.getByRole("button", { name: "+ Element", exact: true }).click();
  await page.getByRole("button", { name: kind }).click();
}

test("letter: real editor, fixed page, JSON round-trip and two PDF entry points", async ({
  page,
}) => {
  await importNativeDossier(page, (project) => {
    project.letter.data.text = Array.from(
      { length: 6 },
      (_, index) =>
        `Absatz ${index + 1}. ` +
        "Ich freue mich über die Möglichkeit, selbstständig und sorgfältig mitzuarbeiten. ".repeat(
          10,
        ),
    ).join("\n\n");
  });
  await page.goto(base + "/anschreiben", { waitUntil: "networkidle" });
  await expect(visual(page).locator("[data-letter-page]")).toHaveCount(2);
  await expect(visual(page).locator("[data-letter-free-elements]")).toHaveCount(0);
  await add(page, /Textfeld/);
  await toolbar(page).getByRole("textbox", { name: "Eigenes Feld 1" }).fill("GESTALTUNGSFELD");
  await toolbar(page).getByRole("tab", { name: "Platzierung" }).click();
  await toolbar(page).getByLabel("Eigenes Feld 1: Seite").selectOption("2");
  await toolbar(page).getByLabel("X in mm").fill("31");
  await toolbar(page).getByLabel("Y in mm").fill("270");
  const element = visual(page).locator('[data-letter-page-index="1"] [data-block-id]');
  await expect(element).toHaveText("GESTALTUNGSFELD");
  await expect(element).toHaveAttribute("style", /left: 31mm/);
  await add(page, /^Trennlinie HR$/);
  await toolbar(page).getByRole("tab", { name: "Platzierung" }).click();
  await toolbar(page).getByLabel("Y in mm").fill("264");
  await expect.poll(async () => (await saved(page))?.items?.length).toBe(2);
  await add(page, /^Bild mehrfach$/);
  const tile = createCanvas(32, 32);
  const ink = tile.getContext("2d");
  ink.fillStyle = "#21c445";
  ink.fillRect(0, 0, 32, 32);
  await toolbar(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: "gruen.png",
      mimeType: "image/png",
      buffer: tile.toBuffer("image/png"),
    });
  await toolbar(page).getByRole("tab", { name: "Platzierung" }).click();
  await toolbar(page).getByLabel("X in mm").fill("145");
  await toolbar(page).getByLabel("Y in mm").fill("200");
  await expect
    .poll(async () => {
      const data = await saved(page);
      const image = data?.items?.at(-1);
      return image?.src && data.styles[image.id].x === 145 && data.styles[image.id].y === 200;
    })
    .toBe(true);
  const expected = await saved(page);
  await page.reload({ waitUntil: "networkidle" });
  await expect(visual(page).locator('[data-letter-page-index="1"] [data-block-id]')).toHaveCount(3);
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const menu = page.locator("[data-editor-download-menu]");
  await expect(menu.getByRole("menuitem", { name: "DOCX", exact: true })).toBeDisabled();
  const standalone = await pdf(page, () =>
    menu.getByRole("menuitem", { name: "PDF", exact: true }).click({ timeout: 30_000 }),
  );
  expect((await standalone.promise).numPages).toBe(2);
  await expectImageAt(await standalone.promise, 2);
  await standalone.destroy();

  await page.goto(base, { waitUntil: "networkidle" });
  const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
  const open = () => page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  await open();
  await dialog.getByRole("radio", { name: "Projektdatei (JSON)" }).click();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Projekt speichern", exact: true }).click();
  const file = (await (await pending).path())!;
  expect(JSON.parse(await readFile(file, "utf8")).letter.design.freeElements).toEqual(expected);
  await page.keyboard.press("Escape");
  page.once("dialog", (d) => void d.accept());
  const reloaded = page.waitForEvent("domcontentloaded");
  await page.locator('input[type="file"][accept*="json"]').setInputFiles(file);
  await reloaded;
  await open();
  await dialog.getByRole("radio", { name: /Fertiges Dossier \(PDF\)/ }).click();
  const dossier = await pdf(page, () =>
    dialog
      .getByRole("button", { name: "PDF herunterladen", exact: true })
      .click({ timeout: 30_000 }),
  );
  expect((await dossier.promise).numPages).toBeGreaterThanOrEqual(4);
  await expectImageAt(await dossier.promise, 3);
  await dossier.destroy();

  await page.goto(base + "/anschreiben", { waitUntil: "networkidle" });
  expect(await saved(page)).toEqual(expected);
  const body = page.getByRole("textbox", { name: "Brieftext", exact: true });
  await body.fill("Ein kurzer Brief ohne Folgeseite.");
  await expect(
    toolbar(page).getByText("Diese Elemente sind gespeichert, aber ihre Seite fehlt:"),
  ).toBeVisible();
  await expect(
    toolbar(page).getByRole("button", { name: /Eigenes Feld 1 .* auswählen/ }),
  ).toBeVisible();
  await toolbar(page)
    .getByRole("button", { name: /Eigenes Feld 1 .* auswählen/ })
    .click();
  await toolbar(page).getByRole("tab", { name: "Platzierung" }).click();
  await toolbar(page).getByLabel("Eigenes Feld 1: Seite").selectOption("1");
  await expect(visual(page).getByText("GESTALTUNGSFELD")).toBeVisible();
});

test("CV: shared element menu stays available; overlay does not take over background", async ({
  page,
}) => {
  await importNativeDossier(page);
  await page.goto(base + "/lebenslauf", { waitUntil: "networkidle" });
  await add(page, /Textfeld/);
  await page.getByRole("textbox", { name: "Eigenes Feld 1" }).fill("CVGESTALTUNG");
  await add(page, /^Trennlinie HR$/);
  await page.getByRole("tab", { name: "Platzierung" }).click();
  await page.getByLabel(/Trennlinie.*: Seite/).selectOption("2");
  const cv = page.locator("main [data-cv-page]");
  await expect(cv.nth(0).getByText("CVGESTALTUNG")).toBeVisible();
  await expect(cv.nth(1).locator("[data-cv-elements] [data-block-id]")).toHaveCount(1);
  await expect(cv.nth(0).locator("[data-cv-elements]")).toHaveCSS("pointer-events", "none");
  await expect(cv.nth(0).locator("[data-cv-elements] [data-block-id]")).toHaveCSS(
    "pointer-events",
    "auto",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("lebenslauf:v1") ?? "{}").elements?.find(
            (item: { kind: string }) => item.kind === "shape",
          )?.page,
      ),
    )
    .toBe(2);
  await page.reload({ waitUntil: "networkidle" });
  await expect(cv.nth(0).getByText("CVGESTALTUNG")).toBeVisible();
  await expect(cv.nth(1).locator("[data-cv-elements] [data-block-id]")).toHaveCount(1);
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const menu = page.locator("[data-editor-download-menu]");
  const exported = await pdf(page, () =>
    menu.getByRole("menuitem", { name: "PDF", exact: true }).click(),
  );
  expect((await exported.promise).numPages).toBe(2);
  await exported.destroy();
});

test("single-page mobile preview: drag, resize, recover blank text and remove it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/anschreiben", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Formular", exact: true }).click();
  await expect(visual(page).locator("[data-letter-page]")).toHaveCount(1);
  await add(page, /Textfeld/);
  const element = visual(page).locator("[data-letter-free-elements] [data-block-id]");
  await element.scrollIntoViewIfNeeded();
  const position = await element.boundingBox();
  if (!position) throw new Error("The free text element is outside the viewport");
  await page.mouse.move(position.x + 20, position.y + position.height / 2);
  await page.mouse.down();
  await page.mouse.move(position.x + 40, position.y + position.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(element).not.toHaveAttribute("style", /left: 55mm/);
  const handle = element.locator('[data-element-resize-handle="e"]');
  const edge = await handle.boundingBox();
  if (!edge) throw new Error("The free text resize handle is unavailable");
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 12, edge.y + edge.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(element).not.toHaveAttribute("style", /width: 90mm/);
  await toolbar(page).getByRole("textbox", { name: "Eigenes Feld 1" }).fill("");
  await toolbar(page).getByRole("button", { name: "Auswahl aufheben" }).click();
  await element.getByText("Leeres Textfeld").click();
  await toolbar(page).getByRole("button", { name: "Entfernen" }).click();
  await expect(element).toHaveCount(0);
});

for (const target of ["lebenslauf", "anschreiben"] as const) {
  test(`cover element import into ${target}: select, cancel, independent edit, JSON and PDF`, async ({
    page,
  }) => {
    const trigger = page.getByRole("button", {
      name: "Freie Elemente vom Titelblatt",
      exact: true,
    });
    const picker = page.getByRole("dialog", { name: "Freie Elemente vom Titelblatt" });
    await page.goto(base + "/" + target, { waitUntil: "networkidle" });
    await trigger.click();
    await expect(
      picker.getByText("Auf dem Titelblatt sind noch keine freien Elemente gespeichert."),
    ).toBeVisible();
    await expect(picker.getByRole("button", { name: "Kopieren", exact: true })).toBeDisabled();
    await picker.getByRole("button", { name: "Abbrechen" }).click();
    await expect(picker).toBeHidden();

    const tile = createCanvas(32, 32);
    const ink = tile.getContext("2d");
    ink.fillStyle = "#21c445";
    ink.fillRect(0, 0, 32, 32);
    const image = tile.toDataURL("image/png");
    const fixtures = [
      { id: "custom-copy-1", kind: "text", label: "Randnotiz", text: "AUTHOREDNOTE" },
      { id: "custom-copy-2", kind: "image", label: "Grüne Kachel", text: "", src: image },
      { id: "custom-copy-3", kind: "shape", label: "Nicht ausgewählt", text: "", shape: "line" },
    ];
    await importNativeDossier(page, (project) => {
      Object.assign(project.cover, {
        customs: fixtures,
        layout: {
          ...project.cover.layout,
          "custom-copy-1": { x: 80, y: 230, w: 75 },
          "custom-copy-2": { x: 151, y: 211, w: 30, ratio: 1 },
        },
      });
    });
    await page.goto(base + "/" + target, { waitUntil: "networkidle" });
    const elements =
      target === "lebenslauf"
        ? page.locator("main [data-cv-elements] [data-block-id]")
        : visual(page).locator("[data-letter-free-elements] [data-block-id]");
    const coverBefore = await page.evaluate(() => localStorage.getItem("titelblatt:v3"));
    expect(coverBefore).toBeTruthy();
    await expect(elements).toHaveCount(0);
    await add(page, /Textfeld/);
    await expect(elements).toHaveCount(1);
    await trigger.click();
    await expect(picker.getByRole("checkbox")).toHaveCount(3);
    await picker.getByRole("checkbox", { name: "Randnotiz" }).check();
    await picker.getByRole("button", { name: "Abbrechen" }).click();
    await expect(elements).toHaveCount(1);
    await trigger.click();
    await expect(picker.getByRole("checkbox", { name: "Randnotiz" })).not.toBeChecked();
    await picker.getByRole("checkbox", { name: "Randnotiz" }).check();
    await picker.getByRole("checkbox", { name: "Grüne Kachel" }).check();
    await picker.getByRole("button", { name: "2 kopieren" }).click();
    await expect(elements).toHaveCount(3);
    const copiedNote = elements.filter({ hasText: "AUTHOREDNOTE" });
    await expect(copiedNote).not.toHaveAttribute("data-block-id", "custom-copy-1");
    await expect(copiedNote).toHaveAttribute("style", /left: 20mm/);
    await page.getByRole("textbox", { name: "Randnotiz", exact: true }).fill("EDITEDCOPY");
    await expect(elements.filter({ hasText: "EDITEDCOPY" })).toHaveCount(1);
    await expect(elements.filter({ hasText: "Neuer Text" })).toHaveCount(1);
    await expect
      .poll(async () =>
        page.evaluate((target) => {
          const draft = JSON.parse(localStorage.getItem(target + ":v1") ?? "{}");
          return (
            target === "lebenslauf" ? draft.elements : draft.design?.freeElements?.items
          )?.some((entry: { text: string }) => entry.text === "EDITEDCOPY");
        }, target),
      )
      .toBe(true);
    await page.reload({ waitUntil: "networkidle" });
    await expect(elements.filter({ hasText: "EDITEDCOPY" })).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem("titelblatt:v3"))).toBe(coverBefore);

    await page.getByRole("button", { name: "Download", exact: true }).click();
    const menu = page.locator("[data-editor-download-menu]");
    if (target === "anschreiben") {
      await expect(menu.getByRole("menuitem", { name: "DOCX", exact: true })).toBeDisabled();
    }
    const standalone = await pdf(page, () =>
      menu.getByRole("menuitem", { name: "PDF", exact: true }).click(),
    );
    await expectImageAt(await standalone.promise, 1, 39, 49);
    await standalone.destroy();

    await page.goto(base, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    await dialog.getByRole("radio", { name: "Projektdatei (JSON)" }).click();
    const downloaded = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Projekt speichern", exact: true }).click();
    const file = (await (await downloaded).path())!;
    const parsed = JSON.parse(await readFile(file, "utf8"));
    expect(parsed.cover.customs).toEqual(fixtures);
    const destination =
      target === "lebenslauf" ? parsed.cv.elements : parsed.letter.design.freeElements.items;
    expect(destination.map((item: { label: string }) => item.label)).toEqual([
      "Eigenes Feld 1",
      "Randnotiz",
      "Grüne Kachel",
    ]);
    await page.keyboard.press("Escape");
    page.once("dialog", (d) => void d.accept());
    const reloaded = page.waitForEvent("domcontentloaded");
    await page.locator('input[type="file"][accept*="json"]').setInputFiles(file);
    await reloaded;
    await page.goto(base + "/" + target, { waitUntil: "networkidle" });
    await expect(elements.filter({ hasText: "EDITEDCOPY" })).toHaveCount(1);
    await expect(elements.locator("img")).toHaveCount(1);
  });
}
