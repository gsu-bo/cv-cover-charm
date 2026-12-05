import { test, expect } from "bun:test";
import { buildDossierDocModel } from "../../src/lib/docx-next/build-model";
import { renderDossierDocx } from "../../src/lib/docx-next/renderer";
import { walkBlocks, type Paragraph } from "../../src/lib/docx-next/model";
import { readZipEntries } from "../../src/lib/docx-next/zip";
import { authoredCoverFixture, AUTHORED_COVER_CASES } from "../fixtures/docx-next/cover-authored";
import { briefElementsFixture } from "../fixtures/docx-next/brief";
import { resolveLayout } from "../../src/components/cover/resolve";
import { graphicCandidateFixture } from "../fixtures/docx-next/graphic-candidate";
import captured from "../fixtures/docx-next/cover-text-metrics.json";
import type { CoverTextMetrics } from "../../src/components/cover/text-metrics";
import { validateDossierDocModel } from "../../src/lib/docx-next/validation";
import { coverHeaderRails } from "../../src/lib/docx-next/cover-header-rails";
import { coverTextMetricsKey } from "../../src/components/cover/text-metrics";
import { normalizedCoverLabels } from "../../src/components/cover/presentation";
import { authoredCoverMeasurementBlocks, resolveNativeCoverPositions } from "../../src/lib/docx-next/cover-authored";
import { paragraph } from "../../src/lib/docx-next/native-text";
const option = { coverComposition: "authored-frames" as const };
const find = (m: ReturnType<typeof buildDossierDocModel>, id: string) =>
  walkBlocks(m.cover.blocks).find((b) => b.id === id) as Paragraph;
test("measured cover rejects later typography overrides instead of trusting incompatible font metrics", () => {
  const metrics = captured.cases.scaled as CoverTextMetrics;
  for (const id of ["cover.profession", "cover.photo.initials"]) {
    for (const patch of [
      { font: "Courier New" },
      { sizePt: 40 },
      { bold: false },
      { italic: true },
      { allCaps: true },
      { trackingPt: 3 },
    ]) {
      const input = authoredCoverFixture("scaled");
      input.settings.fieldStyles = { [id]: patch };
      expect(() => buildDossierDocModel(input, { ...option, coverTextMetrics: metrics })).toThrow(
        "exclude field typography overrides: " + id,
      );
    }
  }
  const input = authoredCoverFixture("scaled");
  input.settings.fieldStyles = { "cover.profession": { color: "123456", underline: true } };
  const model = buildDossierDocModel(input, { ...option, coverTextMetrics: metrics });
  expect(find(model, "cover.profession").runs[0].style).toMatchObject({
    color: "123456",
    underline: true,
    font: "Arial",
  });
});
test("font-metric model construction does not read browser state or a clock", () => {
  const result = Bun.spawnSync({
    cmd: [
      process.execPath,
      "-e",
      `
    import { authoredCoverFixture } from "./tests/fixtures/docx-next/cover-authored.ts";
    import captured from "./tests/fixtures/docx-next/cover-text-metrics.json";
    const input=authoredCoverFixture("scaled");
    const fail=()=>{throw Error("ambient state read during measured cover build")};
    for(const key of ["window","document","localStorage","fetch","Blob"])Object.defineProperty(globalThis,key,{configurable:true,get:fail});
    Date.now=fail;Math.random=fail;
    const { buildDossierDocModel }=await import("./src/lib/docx-next/build-model.ts");
    const options={coverComposition:"authored-frames",coverTextMetrics:captured.cases.scaled};
    const model=JSON.stringify(buildDossierDocModel(input,options));
    if(model!==JSON.stringify(buildDossierDocModel(structuredClone(input),structuredClone(options))))throw Error("Nondeterministic measured model");
  `,
    ],
    cwd: process.cwd(),
  });
  expect(new TextDecoder().decode(result.stderr)).toBe("");
  expect(result.exitCode).toBe(0);
});
test("captured font metrics remove the reproduced 115% name displacement without browser access", () => {
  const input = authoredCoverFixture("scaled"),
    metrics = captured.cases.scaled as CoverTextMetrics;
  const before = JSON.stringify({ input, metrics });
  const model = buildDossierDocModel(input, { ...option, coverTextMetrics: metrics });
  const previous = buildDossierDocModel(input, option);
  const frame = model.cover.blocks.find((b) => b.id === "cover.fullName.frame");
  const old = previous.cover.blocks.find((b) => b.id === "cover.fullName.frame");
  if (frame?.kind !== "paragraph-frame" || old?.kind !== "paragraph-frame")
    throw Error("Missing name frame");
  expect(frame.yMm).toBeCloseTo(152.33525, 5);
  expect(old.yMm - frame.yMm).toBeCloseTo(15.33525, 5);
  expect(find(model, "cover.profession").minimumLineHeightPt).toBeCloseTo(52.164, 5);
  expect(model.letter).toEqual(previous.letter);
  expect(model.cv).toEqual(previous.cv);
  expect(JSON.stringify({ input, metrics })).toBe(before);
  expect(
    buildDossierDocModel(JSON.parse(JSON.stringify(input)), {
      ...option,
      coverTextMetrics: JSON.parse(JSON.stringify(metrics)),
    }),
  ).toEqual(model);
});
test("font packets reject stale authored data, missing measurements, invalid metrics and wrong composition", () => {
  const input = authoredCoverFixture("scaled"),
    metrics = captured.cases.scaled as CoverTextMetrics;
  expect(() => buildDossierDocModel(input, { coverTextMetrics: metrics })).toThrow(
    "require authored frame",
  );
  for (const change of [
    (s: typeof input) => (s.cover.fontScale = 1),
    (s: typeof input) => (s.cover.blocks.find((b) => b.id === "beruf")!.lines = ["Changed title"]),
    (s: typeof input) => (s.cover.blocks.find((b) => b.id === "name")!.style.w = 70),
  ]) {
    const stale = structuredClone(input);
    change(stale);
    expect(() => buildDossierDocModel(stale, { ...option, coverTextMetrics: metrics })).toThrow(
      "stale",
    );
  }
  for (const patch of [
    { sizePt: NaN },
    { sizePt: 0 },
    { sizePt: 100 },
    { lines: 0 },
    { lines: 1.5 },
    { lines: 99 },
  ]) {
    const invalid = structuredClone(metrics);
    Object.assign(invalid.blocks.beruf, patch);
    expect(() => buildDossierDocModel(input, { ...option, coverTextMetrics: invalid })).toThrow();
  }
  const missing = structuredClone(metrics);
  delete missing.blocks.beruf;
  expect(() => buildDossierDocModel(input, { ...option, coverTextMetrics: missing })).toThrow(
    "measurement",
  );
});
test("minimum leading remains growing native paragraph spacing and does not change the legacy auto rule", () => {
  const base = buildDossierDocModel(authoredCoverFixture(), option),
    p = find(base, "cover.profession");
  expect(paragraph(p)).toContain('w:line="302" w:lineRule="auto"');
  expect(paragraph({ ...p, minimumLineHeightPt: 45.36 })).toContain(
    'w:line="907" w:lineRule="atLeast"',
  );
  expect(paragraph({ ...p, minimumLineHeightPt: 45.36 })).not.toContain('w:lineRule="exact"');
  for (const value of [0, -1, NaN, Infinity]) {
    const invalid = structuredClone(base);
    find(invalid, "cover.profession").minimumLineHeightPt = value;
    expect(() => validateDossierDocModel(invalid)).toThrow("invalid paragraph geometry");
  }
});
test("authored page uses shared visible labels and typography without altering authored text", () => {
  const input = authoredCoverFixture(),
    before = structuredClone(input),
    m = buildDossierDocModel(input, option);
  expect(input).toEqual(before);
  expect(find(m, "cover.beilagenTitel")).toMatchObject({
    runs: [{ text: "Beilagen", style: { allCaps: true, trackingPt: 0, bold: true } }],
    lineHeight: 1.12,
  });
  expect(find(m, "cover.lehrbeginn").runs[0].style.bold).toBe(false);
  expect(find(m, "cover.fullName").runs[0].style.trackingPt).toBe(-0.2475);
  expect(find(m, "cover.photo.initials").runs[0].text).toBe("LM");
  expect(m.letter).toEqual(buildDossierDocModel(input).letter);
  expect(m.cv).toEqual(buildDossierDocModel(input).cv);
});
test("Web layout reserves the real frame height for uploaded image elements", () => {
  const input = briefElementsFixture("empty-disabled");
  const picture = input.cover.blocks.find((block) => block.id === "missing-image")!;
  const follower = input.cover.blocks.find((block) => block.id === "kicker")!;
  Object.assign(picture.style, { x: 5, y: 10, w: 24, ratio: 1.5 });
  Object.assign(follower.style, {
    follows: "missing-image",
    above: null,
    anchorBottom: false,
    gap: 3,
  });
  const source = structuredClone(input.cover.blocks);
  const layout = resolveLayout([picture, follower], input.cover.fontScale);
  expect(layout["missing-image"].height).toBe(36);
  expect(layout.kicker.y).toBe(49);
  expect(input.cover.blocks).toEqual(source);
});

test("authored shape anchor geometry agrees with the Web and preserves user positions", () => {
  const input = authoredCoverFixture();
  const shapes = briefElementsFixture("shapes").cover.blocks;
  const rect = structuredClone(shapes.find((block) => block.id === "art-rect")!);
  const circle = structuredClone(shapes.find((block) => block.id === "art-circle")!);
  circle.style = {
    ...circle.style,
    y: 180,
    follows: "art-rect",
    above: null,
    anchorBottom: false,
    gap: 3,
  };
  input.cover.blocks.push(rect, circle);
  input.cover.customFieldIds = ["art-rect", "art-circle"];
  const saved = structuredClone(input);
  const webY = resolveLayout(input.cover.blocks, input.cover.fontScale)["art-circle"].y;
  expect(webY).toBe(29);
  const model = buildDossierDocModel(input, option);
  expect(model.cover.blocks.find((block) => block.id === "cover.art-circle")).toMatchObject({
    kind: "decorative-shape",
    xMm: 5,
    yMm: webY,
    opacity: 1,
    fill: {
      color: "FF0000",
      endColor: "0000FF",
      angleDeg: 90,
      startPct: 20,
      endPct: 80,
    },
  });
  expect(input).toEqual(saved);
  const moved = structuredClone(input);
  Object.assign(moved.cover.blocks.find((block) => block.id === "art-circle")!.style, {
    follows: null,
    above: null,
    anchorBottom: false,
    y: 71,
  });
  expect(
    buildDossierDocModel(moved, option).cover.blocks.find(
      (block) => block.id === "cover.art-circle",
    ),
  ).toMatchObject({ yMm: 71 });
  const neighbors = buildDossierDocModel(authoredCoverFixture(), option);
  expect(model.letter).toEqual(neighbors.letter);
  expect(model.cv).toEqual(neighbors.cv);
});
test("authored native frames accept gradient capsules and non-square rounded photo crops", () => {
  const input = authoredCoverFixture("photo-portrait");
  const savedPhoto = input.cover.blocks.find((block) => block.id === "foto")!;
  Object.assign(savedPhoto.style, { radius: 999, ratio: 1.5 });
  const gradientCircle = structuredClone(
    briefElementsFixture("shapes").cover.blocks.find((block) => block.id === "art-circle")!,
  );
  // Keep the decorative gradient away from translucent text: that overlap is still rejected.
  Object.assign(gradientCircle.style, { x: 5, y: 180, w: 40, ratio: 0.75 });
  input.cover.blocks.push(gradientCircle);
  const immutableInput = structuredClone(input);
  const model = buildDossierDocModel(input, option);
  expect(model.cover.blocks.find((block) => block.id === "cover.art-circle")).toMatchObject({
    kind: "decorative-shape",
    shape: "circle",
    xMm: 5,
    yMm: 180,
    widthMm: 40,
    heightMm: 30,
    fill: { color: "FF0000", endColor: "0000FF" },
  });
  expect(model.cover.blocks.find((block) => block.id === "cover.photo")).toMatchObject({
    kind: "image",
    xMm: 125,
    widthMm: 40,
    maxHeightMm: 60,
    frame: { radiusMm: 999, heightRatio: 1.5, zoom: 1.3, xPct: 30, yPct: 65 },
  });
  expect(input).toEqual(immutableInput);
  const baseline = buildDossierDocModel(authoredCoverFixture("photo-portrait"), option);
  expect(model.letter).toEqual(baseline.letter);
  expect(model.cv).toEqual(baseline.cv);
});

test("explicit saved element styles and manual coordinates win over role defaults", () => {
  const m = buildDossierDocModel(authoredCoverFixture("moved"), option);
  expect(m.cover.blocks.find((b) => b.id === "cover.ortDatum.frame")).toMatchObject({
    xMm: 105,
    yMm: 28,
    widthMm: 85,
  });
  expect(find(m, "cover.ortDatum")).toMatchObject({
    runs: [{ style: { bold: true, allCaps: false, trackingPt: 0.23 } }],
    lineHeight: 1.5,
  });
  expect(find(m, "cover.fullName")).toBeUndefined();
});
test("photo uses saved native page geometry and original source without cover width cap", () => {
  const m = buildDossierDocModel(authoredCoverFixture("photo-portrait"), option);
  expect(m.cover.blocks.find((b) => b.id === "cover.photo")).toMatchObject({
    kind: "image",
    placement: "free",
    coordinateOrigin: "page",
    xMm: 125,
    yMm: 45,
    widthMm: 40,
    maxHeightMm: 60,
    source: "synthetic-photo",
    frame: { heightRatio: 1.5, zoom: 1.3, xPct: 30, yPct: 65 },
  });
  expect(m.cover.blocks.find((b) => b.id === "cover.photo.mat")).toBeDefined();
  expect(find(m, "cover.photo.initials")).toBeUndefined();
});
test("native package stays opt-in, JSON-stable and preserves adjacent models", async () => {
  const input = authoredCoverFixture(),
    m = buildDossierDocModel(input, option);
  await expect(renderDossierDocx(m)).rejects.toThrow("paragraph frame pagination is unaccepted");
  // Placeholder paint is separately normalized by a deterministic nonsemantic fixture adapter.
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  const opts = {
    allowUnacceptedModelIssues: true,
    rasterizeDecoration: async () => ({
      bytes: png,
      widthPx: 1,
      heightPx: 1,
      extension: "png" as const,
      contentType: "image/png" as const,
    }),
  };
  const pack = async (model: typeof m) =>
    new Uint8Array(await (await renderDossierDocx(model, opts)).arrayBuffer());
  const bytes = await pack(m);
  expect(bytes).toEqual(await pack(JSON.parse(JSON.stringify(m))));
  const xml = new TextDecoder().decode(
    readZipEntries(bytes).find((e) => e.name === "word/document.xml")!.bytes,
  );
  expect(xml).toContain("<w:framePr");
  expect(xml).not.toContain("<w:txbxContent");
  expect(xml).toContain("Lea Müller");
  expect(xml).toContain('w:hRule="auto"');
});
test("bounded Brief cases build; clipping, collisions and undeclared templates fail explicitly", () => {
  for (const name of AUTHORED_COVER_CASES)
    expect(() => buildDossierDocModel(authoredCoverFixture(name), option)).not.toThrow();
  const bad = authoredCoverFixture();
  bad.cover.blocks.find((b) => b.id === "beilagen")!.lines = Array.from(
    { length: 80 },
    (_, i) => "Unterlage " + i,
  );
  expect(() => buildDossierDocModel(bad, option)).toThrow("A4 bounds");
  const overlap = authoredCoverFixture();
  Object.assign(overlap.cover.blocks.find((b) => b.id === "ortDatum")!.style, {
    x: 20,
    y: 140,
    w: 100,
  });
  expect(() => buildDossierDocModel(overlap, option)).toThrow("overlaps");
  const retired = authoredCoverFixture();
  retired.cover.template = "frame" as typeof retired.cover.template;
  expect(() => buildDossierDocModel(retired, option)).toThrow(/not declared|unknown template|unsupported template|has not passed migration gates/i);
});

test("Seriös legacy header gutters preserve the two text edges and require verified advance", () => {
  const input = graphicCandidateFixture("serioes", "normal");
  const left = input.cover.blocks.find((block) => block.id === "eyebrow")!;
  const right = input.cover.blocks.find((block) => block.id === "ortDatum")!;
  right.lines = ["Hubersdorf, 01.12.2026"];
  input.cover.blocks = [left, right];
  const before = structuredClone(input.cover.blocks);
  const rails = coverHeaderRails("serioes", input.cover.blocks);
  expect(rails).toHaveLength(2);
  expect(rails[0].x).toBe(left.style.x);
  expect(rails[1].x + rails[1].width).toBe(right.style.x + right.style.w);
  expect(rails[1].x - (rails[0].x + rails[0].width)).toBe(2);
  const build = (coverTextMetrics?: CoverTextMetrics) =>
    buildDossierDocModel(input, { ...option, exportPart: "cover", coverTextMetrics });
  expect(() => build()).toThrow(/Kopfzeilentext passt nicht/);
  const metrics: CoverTextMetrics = {
    version: 1,
    profile: "unit-serif-free",
    sourceKey: coverTextMetricsKey(
      normalizedCoverLabels(input.cover.blocks, input.cover.data.labelKontakt),
      input.cover.fontScale,
    ),
    blocks: Object.fromEntries(
      input.cover.blocks.map((block) => [
        block.id,
        { sizePt: block.style.size, lines: 1, headerRailAdvanceMm: 40 },
      ]),
    ),
  };
  const model = build(metrics);
  expect(
    model.cover.blocks.map(
      (block) => block.kind === "paragraph-frame" && [block.xMm, block.widthMm],
    ),
  ).toEqual(rails.map((rail) => [rail.x, rail.width]));
  expect(find(model, "cover.eyebrow").runs[0].style).toMatchObject({ bold: true, allCaps: true });
  expect(input.cover.blocks).toEqual(before);
  metrics.blocks.ortDatum.headerRailAdvanceMm = rails[1].width;
  expect(() => build(metrics)).toThrow(/Kopfzeilentext passt nicht.*ortDatum/);
});

test("Human cover only flattens editable text opacity against a proven uniform circle fill", () => {
  const input = graphicCandidateFixture("human", "normal");
  const text = input.cover.blocks.find((block) => block.id === "kontakt")!;
  const circle = input.cover.blocks.find((block) => block.id === "decor-organic-bottom")!;
  text.lines = ["Beilagen"];
  Object.assign(text.style, {
    font: "sans",
    x: 130,
    y: 260,
    w: 60,
    anchorBottom: false,
    align: "right",
    opacity: 0.5,
  });
  Object.assign(circle.style, {
    x: 132,
    y: 222,
    w: 120,
    ratio: 1,
    fill: "secondary",
    opacity: 0.6,
    strokeWidth: 0,
  });
  input.cover.blocks = [circle, text];
  const metrics: CoverTextMetrics = {
    version: 1,
    profile: "unit-sans",
    sourceKey: coverTextMetricsKey(input.cover.blocks, input.cover.fontScale),
    blocks: {
      kontakt: { sizePt: text.style.size, lines: 1, unwrappedInkWidthMm: 20 },
    },
  };
  const build = (coverTextMetrics?: CoverTextMetrics) =>
    buildDossierDocModel(input, { ...option, exportPart: "cover", coverTextMetrics });
  expect(() => build()).toThrow(/translucent cover text over artwork/);
  // Half opacity of dark ink over the already-composited warm circle.
  expect(find(build(metrics), "cover.kontakt").runs[0].style.color).toBe("96867C");
  metrics.blocks.kontakt.unwrappedInkWidthMm = 55;
  expect(() => build(metrics)).toThrow(/translucent cover text over artwork/);
});

test("Warm keeps editable pale text over two proven uniform paint layers, never a partial circle", () => {
  const input = graphicCandidateFixture("freundlich", "normal");
  const top = input.cover.blocks.find((block) => block.id === "decor-top-field")!;
  const circle = input.cover.blocks.find((block) => block.id === "decor-large-circle")!;
  const date = input.cover.blocks.find((block) => block.id === "ortDatum")!;
  date.lines = ["Solothurn, 04.12.2026"];
  Object.assign(date.style, { font: "sans", x: 104, y: 14, w: 90, opacity: 0.9 });
  input.cover.blocks = [top, circle, date];
  const metrics: CoverTextMetrics = {
    version: 1,
    profile: "unit-sans",
    sourceKey: coverTextMetricsKey(input.cover.blocks, input.cover.fontScale),
    blocks: { ortDatum: { sizePt: date.style.size, lines: 1, unwrappedInkWidthMm: 46 } },
  };
  const build = () =>
    buildDossierDocModel(input, { ...option, exportPart: "cover", coverTextMetrics: metrics });
  expect(find(build(), "cover.ortDatum").runs[0].style.color).toBe("F5DDAE");
  Object.assign(circle.style, { x: 165, w: 40, y: 10 });
  metrics.sourceKey = coverTextMetricsKey(input.cover.blocks, input.cover.fontScale);
  expect(() => build()).toThrow(/translucent cover text over artwork/);
});


test("a solid authored side rail never composites text straddling its edge", () => {
  const input = graphicCandidateFixture("forestFlow", "normal");
  const contact = input.cover.blocks.find((block) => block.id === "kontakt")!;
  contact.lines = ["Beispiel"];
  Object.assign(contact.style, {
    font: "sans",
    x: 7,
    y: 203,
    w: 38,
    align: "center",
    anchorBottom: false,
  });
  input.cover.blocks = [contact];
  const build = () => {
    const measured = authoredCoverMeasurementBlocks(input.cover.blocks, input.cover);
    const coverTextMetrics: CoverTextMetrics = {
      version: 1,
      profile: "unit-sans",
      sourceKey: coverTextMetricsKey(measured, input.cover.fontScale),
      blocks: { kontakt: { sizePt: measured[0].style.size * input.cover.fontScale, lines: 1 } },
    };
    return buildDossierDocModel(input, { ...option, exportPart: "cover", coverTextMetrics });
  };
  expect(find(build(), "cover.kontakt").runs[0].style.color).toBe("D7E0DD");
  contact.style.x = 31;
  expect(build).toThrow(/translucent text intersects an artwork boundary: cover.kontakt/);
});

test("preview anchor flow uses unrounded heights without expanding editable native boxes", () => {
  const [name, profession] = authoredCoverFixture("scaled").cover.blocks
    .filter(({ id }) => id === "name" || id === "beruf")
    .sort((a, b) => a.id === "name" ? -1 : b.id === "name" ? 1 : 0);
  const parent = { ...name, style: { ...name.style, y: 42, anchorBottom: false, follows: null, above: null } };
  const child = { ...profession, style: { ...profession.style, y: 90, follows: "name", gap: 4 } };
  const blocks = [parent, child];
  const native = new Map([["name", { size: 24, height: 9 }], ["beruf", { size: 15, height: 6 }]]);
  const packet = { sourceKey: coverTextMetricsKey(blocks, 1), heightsMm: { name: 12.5, beruf: 7 } };
  expect(resolveNativeCoverPositions(blocks, 1, native, packet).beruf).toEqual({ y: 58.5, size: 15, height: 6 });
  const moved = [parent, { ...child, style: { ...child.style, follows: null, above: null } }];
  expect(() => resolveNativeCoverPositions(moved, 1, native, packet)).toThrow("stale cover anchor flow");
  expect(resolveNativeCoverPositions(moved, 1, native, {
    ...packet, sourceKey: coverTextMetricsKey(moved, 1),
  }).beruf.y).toBe(90);
  expect(() => resolveNativeCoverPositions(blocks, 1, native, {
    ...packet, heightsMm: { name: Number.NaN, beruf: 7 },
  })).toThrow("invalid cover anchor height");
});
