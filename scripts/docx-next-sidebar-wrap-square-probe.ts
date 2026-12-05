/** Diagnostic only: isolate Word's Square wrapping without modifying photo shape or position. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildDossierDocModel } from "../src/lib/docx-next/build-model";
import { renderDossierDocx } from "../src/lib/docx-next/renderer";
import { readZipEntries, writeZipEntries } from "../src/lib/docx-next/zip";
import { sidebarFixture } from "../tests/fixtures/docx-next/sidebar";

const [png, out] = process.argv.slice(2);
if (!png || !out)
  throw Error("Supply a browser-normalized sidebar probe PNG and a fresh directory.");
const image = await readFile(png);
assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
const widthPx = image.readUInt32BE(16);
const heightPx = image.readUInt32BE(20);
assert.deepEqual([widthPx, heightPx], [120, 180], "Use the original synthetic Sidebar fixture");
await mkdir(out);
await writeFile(join(out, "original.png"), image);

for (const name of ["photo-right", "photo-free-mirrored-side"] as const) {
  const input = sidebarFixture(name, "synthetic-sidebar-probe");
  const model = buildDossierDocModel(input, {
    cvSidebarComposition: "shared-body-stories",
    cvPhotoComposition: "ordinary-picture",
  });
  const options = {
    allowUnacceptedModelIssues: true,
    cvPhotoCropFallback: true as const,
    normalizeImage: async (source: string) => {
      assert.equal(source, input.cv.data.person.foto);
      return {
        bytes: image,
        widthPx,
        heightPx,
        extension: "png" as const,
        contentType: "image/png",
      };
    },
  };
  const control = new Uint8Array(await (await renderDossierDocx(model, options)).arrayBuffer());
  await writeFile(join(out, name + "-front.docx"), control);

  // Toggling the model's wrapMode directly can also change relative anchor
  // origins. Patch only the generated portrait anchor in this control pair.
  const entries = readZipEntries(control);
  const main = entries.find((entry) => entry.name === "word/document.xml");
  assert(main);
  const xml = new TextDecoder().decode(main.bytes);
  const anchors = [...xml.matchAll(/<wp:anchor\b[^>]*>[\s\S]*?<\/wp:anchor>/g)].filter((match) =>
    /<wp:docPr\b[^>]*\bname="cv.person.photo"/.test(match[0]),
  );
  assert.equal(anchors.length, 1);
  const anchor = anchors[0][0];
  assert.match(anchor, /behindDoc="0"/);
  assert.match(anchor, /<pic:pic>/);
  assert.match(anchor, /<wp:wrapNone\/>/);
  assert.match(anchor, /allowOverlap="1"/);
  const wrapped = anchor
    .replace("<wp:wrapNone/>", '<wp:wrapSquare wrapText="bothSides"/>')
    .replace('allowOverlap="1"', 'allowOverlap="0"');
  main.bytes = new TextEncoder().encode(xml.replace(anchor, () => wrapped));
  await writeFile(join(out, name + "-square-wrap.docx"), writeZipEntries(entries));
}
