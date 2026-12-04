import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { importNativeDossier } from "../e2e/support/native-docx-fixture";
import { readDocxDocument, readPages, writer } from "./docx-writer";

const marker = "Frühe Grüsse aus Zürich – déjà vu & Öl";
const edited = "Späte Grüsse aus Zürich – déjà vu & Öl";
const tokens = Array.from(
  { length: 15 },
  (_, i) => `Prüfabschnitt ${String(i + 1).padStart(2, "0")}`,
);
const norm = (s: string) =>
  s.normalize("NFC").replaceAll("\uF0B7", "•").replace(/\s+/g, " ").trim();
const words = (value: string) => value.split(" ").sort();
const tags = (xml: string) =>
  Array.from(xml.matchAll(/<w:tag\b[^>]*\bw:val="([^"]+)"/g), ([, id]) => id).sort();
const photos = (source: string, reference: string) =>
  JSON.parse(
    execFileSync("python3", ["scripts/docx-next-stress-photos.py", source, reference], {
      encoding: "utf8",
    }),
  ) as { matches: number };

for (const name of ["optional-empty", "long-with-original-photo"] as const) {
  test(`Modern regular Dossier DOCX stress: ${name}`, async ({ page }, info) => {
    const long = name === "long-with-original-photo";
    const folder = info.outputPath("stress");
    await mkdir(folder, { recursive: true });
    const image = long
      ? await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 2400;
          canvas.height = 3200;
          const ctx = canvas.getContext("2d")!;
          const tint = ctx.createLinearGradient(0, 0, 2400, 3200);
          tint.addColorStop(0, "#123357");
          tint.addColorStop(1, "#ddb273");
          ctx.fillStyle = tint;
          ctx.fillRect(0, 0, 2400, 3200);
          for (let i = 0; i < 160; i++) {
            ctx.fillStyle = i % 2 ? "#db98488c" : "#2878438c";
            ctx.beginPath();
            ctx.arc((i * 7919) % 2400, (i * 2971) % 3200, 10 + (i % 210), 0, 2 * Math.PI);
            ctx.fill();
          }
          return canvas.toDataURL("image/jpeg", 0.95);
        })
      : "";
    const reference = join(folder, "reference.jpg");
    if (long) await writeFile(reference, Buffer.from(image.split(",")[1], "base64"));
    await importNativeDossier(page, (project) => {
      project.cv.data.person.foto = image;
      project.cover.data.foto = null;
      project.letter.data.empfaengerFirma = "";
      project.letter.data.text = long
        ? tokens
            .map(
              (token) =>
                token +
                ": " +
                "Sorgfältige Planung, zuverlässige Zusammenarbeit und verständliche Dokumentation. ".repeat(
                  9,
                ),
            )
            .join("\n\n") +
          "\n\n" +
          marker
        : marker;
      if (long)
        project.cv.portableState.photoStyle = {
          shape: "circle",
          zoom: 1.4,
          x: 32,
          y: 67,
          borderWidth: 0.4,
        };
    });
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
    await dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)", exact: true }).click();
    const button = dialog.getByRole("button", { name: "DOCX herunterladen", exact: true });
    await expect(button).toBeEnabled();
    const pending = page.waitForEvent("download", { timeout: 60_000 });
    await button.click();
    const source = join(folder, "source.docx");
    await (await pending).saveAs(source);
    const xml = await readDocxDocument(source);
    const sourceTags = tags(xml);
    expect(sourceTags).toContain("letter.recipient.name");
    expect(sourceTags).not.toContain("letter.recipient.company");
    if (long) expect(photos(source, reference).matches).toBe(1);
    const pdf = join(folder, "source.pdf");
    await writer(source, pdf, "pdf");
    const before = (await readPages(pdf)).map(norm);
    expect(before.join(" ")).toContain(marker);
    if (long) {
      expect(before).toHaveLength(8);
      const fullText = before.join(" ");
      for (const token of tokens) expect(fullText.split(token)).toHaveLength(2);
    } else expect(before).toHaveLength(3);
    const rounds = [];
    let input = source;
    const office = process.env.CV_QA_UNO_PROGRAM;
    const python = process.env.CV_QA_UNO_PYTHON;
    if (!office || !python)
      throw Error("Set CV_QA_UNO_PROGRAM and CV_QA_UNO_PYTHON for the Writer edit.");
    for (const cycle of [1, 2]) {
      const docx = join(folder, `saved-${cycle}.docx`);
      const nextPdf = join(folder, `reopened-${cycle}.pdf`);
      if (cycle === 1) {
        execFileSync(
          python,
          ["scripts/docx-next-stress-edit.py", office, input, docx, marker, edited],
          { timeout: 90_000 },
        );
      } else {
        await writer(input, docx, "docx");
      }
      await writer(docx, nextPdf, "pdf");
      expect(tags(await readDocxDocument(docx))).toEqual(sourceTags);
      if (long) expect(photos(docx, reference).matches).toBe(1);
      const pages = (await readPages(nextPdf)).map(norm);
      const expected = before.map((text) => text.replace(marker, edited));
      // Writer may enumerate repeating footers before rather than after body text.
      // Compare content per physical page; independently check the body markers below.
      expect(pages.map(words)).toEqual(expected.map(words));
      expect(pages.join(" ")).toContain(edited);
      if (long) {
        const actualTokens = Array.from(
          pages.join(" ").matchAll(/Prüfabschnitt \d{2}/g),
          ([token]) => token,
        );
        expect(actualTokens).toEqual(tokens);
      }
      rounds.push({
        cycle,
        pages: pages.length,
        fieldCount: sourceTags.length,
        preservedPhoto: long,
        edited: true,
      });
      input = docx;
    }
    const report = {
      name,
      pages: before.length,
      fields: sourceTags.length,
      photoBytes: long ? (await readFile(reference)).length : 0,
      rounds,
    };
    await writeFile(join(folder, "report.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report));
  });
}
