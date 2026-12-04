// Generate synthetic native Word font probes without a product export or font install.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { FontKey } from "../src/components/cover/types";
import { buildDossierDocModel } from "../src/lib/docx-next/build-model";
import { WORD_FONTS } from "../src/lib/docx-next/fonts";
import { walkBlocks } from "../src/lib/docx-next/model";
import { renderDossierDocx } from "../src/lib/docx-next/renderer";
import { readZipEntries } from "../src/lib/docx-next/zip";
import { briefFixture } from "../tests/fixtures/docx-next/brief";

const target = process.argv[2];
if (!target) throw Error("Specify a fresh output directory.");
const out = resolve(target);
await mkdir(out);
const wordText =
  "Käse, Öl und frühe Grüsse aus Biel: déjà vu, façade, rôle und Übermut. " +
  "Die Bewerberin beschreibt sorgfältig ihre Arbeit zwischen Werkstatt, Büro und Empfang. " +
  "Sie plant Termine, dokumentiert Ergebnisse und erklärt den nächsten Schritt.";
const text = Array.from({ length: 11 }, () => wordText).join(" ");
const samples = [
  { id: "REGULAR", bold: false, italic: false },
  { id: "BOLD", bold: true, italic: false },
  { id: "ITALIC", bold: false, italic: true },
  { id: "BOLDITALIC", bold: true, italic: true },
].map((sample) => ({
  ...sample,
  start: "CVCCSTART" + sample.id,
  end: "CVCCEND" + sample.id,
  text,
}));
const html = samples
  .map(({ start, end, bold, italic }) => {
    const content = [start, text, end].join(" ");
    const styled = italic ? `<em>${content}</em>` : content;
    return `<p>${bold ? `<strong>${styled}</strong>` : styled}</p>`;
  })
  .join("");

const cases = [];
for (const [font, { font: requested, fallback }] of Object.entries(WORD_FONTS)) {
  for (const mode of ["editor-choice", "known-fallback"] as const) {
    const input = briefFixture("no-photo");
    input.letter.design.font = font as FontKey;
    input.letter.data.richTextHtml = html;
    if (mode === "known-fallback") {
      input.settings.fontPolicy = {
        availableFonts: [...new Set(Object.values(WORD_FONTS).map((font) => font.fallback))],
      };
    }
    const model = buildDossierDocModel(input, { exportPart: "letter" });
    const selected = mode === "editor-choice" ? requested : fallback;
    const id = `${font}-${mode}`;
    for (const { start, end, bold, italic } of samples) {
      const paragraphs = walkBlocks(model.letter.blocks).filter(
        (block) =>
          block.kind === "paragraph" &&
          block.runs
            .map((run) => run.text)
            .join("")
            .startsWith(start + " "),
      );
      assert.equal(paragraphs.length, 1, `${id}/${start}: missing or repeated sample`);
      const paragraph = paragraphs[0];
      assert(paragraph.kind === "paragraph");
      const runs = paragraph.runs.filter((run) => run.text.trim());
      assert.equal(runs.map((run) => run.text).join(""), [start, text, end].join(" "));
      for (const run of runs) {
        assert.equal(run.style.font, selected, id);
        assert.equal(run.style.bold, bold, id);
        assert.equal(run.style.italic, italic, id);
      }
    }
    assert.equal(model.fonts.embedding, "disabled");
    const bytes = new Uint8Array(await (await renderDossierDocx(model)).arrayBuffer());
    const entries = readZipEntries(bytes);
    assert(!entries.some((entry) => entry.name.startsWith("word/fonts/")));
    const styles = new TextDecoder().decode(
      entries.find((entry) => entry.name === "word/fontTable.xml")?.bytes,
    );
    assert(styles.includes(`w:name="${selected}"`), id);
    if (mode === "editor-choice")
      assert(styles.includes(`w:name="${requested}"><w:altName w:val="${fallback}"/>`), id);
    await writeFile(join(out, `${id}.docx`), bytes);
    cases.push({
      id,
      mode,
      font,
      requested,
      fallback,
      selected,
      sourceSha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
}
await writeFile(join(out, "manifest.json"), JSON.stringify({ samples, cases }, null, 2) + "\n");
