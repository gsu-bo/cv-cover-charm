// Reproduce the friendly-font policy and actual PDF fonts across Writer saves (#193).
// Usage: CV_QA_LO_KIT=/path/to/lo-kit bun scripts/docx-next-cabin-roundtrip.ts /fresh/output
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildDossierDocModel } from "../src/lib/docx-next/build-model";
import { renderDossierDocx } from "../src/lib/docx-next/renderer";
import { readZipEntries } from "../src/lib/docx-next/zip";
import { briefFixture } from "../tests/fixtures/docx-next/brief";
import { readPages, writer } from "../tests/qa/docx-writer";

const engine = process.env.CV_QA_LO_KIT;
const target = process.argv[2];
if (!engine || !target) throw Error("Specify CV_QA_LO_KIT and a fresh output directory.");
const out = resolve(target);
await mkdir(out);
const version = JSON.parse(
  execFileSync(engine, ["--version", pathToFileURL(join(out, "profile")).href], {
    encoding: "utf8",
    timeout: 30_000,
  }),
);
const marker = "Käse, Öl, frühe Grüsse – déjà vu.";
const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
const cases = [
  { id: "editor-choice", fonts: undefined, selected: "Trebuchet MS" },
  { id: "supplied-both", fonts: ["Trebuchet MS", "Liberation Sans"], selected: "Trebuchet MS" },
  { id: "supplied-liberation", fonts: ["Liberation Sans"], selected: "Liberation Sans" },
] as const;
const results = [];

for (const item of cases) {
  const input = briefFixture("no-photo");
  input.cv.design.font = "freundlich";
  input.cv.data.person.untertitel = marker;
  if (item.fonts) input.settings.fontPolicy = { availableFonts: item.fonts };
  const model = buildDossierDocModel(input, { exportPart: "cv" });
  assert.equal(model.fonts.availability, item.fonts ? "supplied" : "target-application");
  const selection = model.fonts.selections.find((entry) => entry.requested === "Trebuchet MS");
  assert.deepEqual(selection, {
    requested: "Trebuchet MS",
    selected: item.selected,
    fallback: "Liberation Sans",
    reason: item.selected === "Trebuchet MS" ? "requested" : "unavailable",
  });
  const bytes = new Uint8Array(await (await renderDossierDocx(model)).arrayBuffer());
  const entries = new Map(readZipEntries(bytes).map((entry) => [entry.name, entry.bytes]));
  const xml = (part: string) => new TextDecoder().decode(entries.get("word/" + part));
  assert.match(xml("document.xml"), new RegExp(`w:ascii="${item.selected}"`));
  assert(![...entries.keys()].some((name) => name.startsWith("word/fonts/")));
  assert.doesNotMatch(xml("fontTable.xml"), /w:embed/);
  if (item.selected === "Trebuchet MS")
    assert.match(xml("fontTable.xml"), /w:name="Trebuchet MS"><w:altName w:val="Liberation Sans"/);
  else assert.doesNotMatch(xml("document.xml"), /w:ascii="Trebuchet MS"/);

  const dir = join(out, item.id);
  await mkdir(dir);
  let docx = join(dir, "source.docx");
  await writeFile(docx, bytes);
  const phases = [];
  let reference: string[] | undefined;
  for (const phase of ["source", "save-1", "save-2"]) {
    if (phase !== "source") {
      const next = join(dir, phase + ".docx");
      await writer(docx, next, "docx");
      docx = next;
    }
    const pdf = join(dir, phase + ".pdf");
    await writer(docx, pdf, "pdf");
    const pages = (await readPages(pdf)).map(normalize);
    assert(
      pages.some((page) => page.includes(marker)),
      `${item.id}/${phase}: missing sample text`,
    );
    if (reference) assert.deepEqual(pages, reference, `${item.id}/${phase}: page text changed`);
    reference ??= pages;
    const fonts = execFileSync("pdffonts", [pdf], { encoding: "utf8", timeout: 30_000 })
      .trim()
      .split("\n")
      .slice(2)
      .map((line) =>
        line
          .trim()
          .split(/\s+/)[0]
          .replace(/^[A-Z]{6}\+/, ""),
      )
      .sort();
    assert(fonts.length > 0, `${item.id}/${phase}: no fonts found in rendered PDF`);
    if (item.selected === "Liberation Sans")
      assert(fonts.some((font) => /^LiberationSans/i.test(font)));
    if (phases.length) assert.deepEqual(fonts, phases[0].pdfFonts);
    phases.push({ phase, pages: pages.length, pdfFonts: fonts });
  }
  results.push({ id: item.id, selection, phases });
}
const report = { version, windowsWord: "not tested", results };
await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report));
